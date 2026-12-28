import { useMemo } from 'react';
import { Canvas, Group, Path, Points, Skia, useFont, type SkFont, type SkPoint } from '@shopify/react-native-skia';
import { handwriting } from './fonts';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { wrapGoal } from './lines';
import { size, space } from './theme';

type Clock = SharedValue<number>;
export function useInkFont(goal:string,_loaded:boolean) {
  const font=useFont(handwriting,size.display);
  if (!goal || !font || font.getGlyphIDs(goal,Array.from(goal).length).includes(0)) return null;
  return font;
}
type Line = {x:number, y:number, width:number, start:number, duration:number};

function compose(goal:string, base:SkFont, width:number, height:number, scale:number, duration:number) {
  const font = Skia.Font(base.getTypeface() ?? undefined, size.display * scale);
  const measure = (s:string) => font.measureText(s).width;
  let em = size.display * scale;
  let rows: string[];
  do {
    font.setSize(em);
    rows = wrapGoal(goal, width - 2 * space.xxl, measure);
    if (rows.length * em * 1.28 < height - 64 || em <= 14) break;
    em -= 2;
  } while (true);
  const total = rows.reduce((n,s)=>n+measure(s),0);
  let start = 0;
  const grains: SkPoint[][] = Array.from({length:24},()=>[]);
  const lines = rows.map((s,i) => {
    const bounds = font.measureText(s);
    const x = (width - bounds.width)/2;
    const y = height/2 + (i-(rows.length-1)/2)*em*1.28 + em*.24;
    const path = Skia.Path.MakeFromText(s,x-bounds.x,y,font);
    const line = {x,y,width:bounds.width,start,duration:duration*bounds.width/total,path};
    start += line.duration;
    // Sample the actual ink once. Each cloud drifts independently on the UI thread.
    if (path) {
      const box = path.getBounds();
      for (let a=0;a<box.width;a+=1.6) {
        for (let b=0;b<box.height;b+=1.6) {
          const px=box.x+a+Math.random(), py=box.y+b+Math.random();
          if (path.contains(px,py)) grains[Math.floor(Math.random()*grains.length)].push({x:px,y:py});
        }
      }
    }
    return line;
  });
  return {lines,grains,em};
}

function Stroke({line,clock,em}:{line:Line & {path:ReturnType<typeof Skia.Path.MakeFromText>},clock:Clock,em:number}) {
  const {x,y,width,start,duration,path}=line;
  const progress=useDerivedValue(()=>Math.min(1,Math.max(0,(clock.value-start)/duration)));
  const clip=useDerivedValue(()=>({x:x-2,y:y-em*1.2,width:(width+4)*progress.value,height:em*2}));
  const pen=useDerivedValue(()=>[
    {translateX:x+width*progress.value},
    {translateY:y-em*(.16+.09*Math.sin(clock.value*.047))},
    {rotate:.64+.035*Math.sin(clock.value*.023)}
  ]);
  const visible=useDerivedValue(()=>progress.value>0 && progress.value<1 ? 1 : 0);
  if (!path) return null;
  return <>
    <Group clip={clip}><Path path={path} /></Group>
    <Group transform={pen} opacity={visible}>
      <Path path="M0 0 L-3 -8 L3 -8 Z M-3 -10 L-3 -34 Q0 -39 3 -34 L3 -10 Z" />
    </Group>
  </>;
}

function Dust({points,index,time}:{points:SkPoint[],index:number,time:Clock}) {
  const drift = useDerivedValue(()=>{
    const t=Math.max(0,(time.value-index*8)/(1200-index*8));
    return [
      {translateX:Math.sin(index*19)*35*t+Math.sin(t*5+index)*8*t},
      {translateY:-(42+index*3.5)*t*t-22*t}
    ];
  });
  const opacity=useDerivedValue(()=>Math.min(1,Math.max(0,time.value/160),Math.max(0,(1200-time.value)/(500+index*20))));
  return <Group transform={drift} opacity={opacity}>
    <Points points={points} mode="points" strokeWidth={1.2+index%4*.24} strokeCap="round" />
  </Group>;
}

export function Ink({goal,font,width,height,scale,duration,clock,color}:{
  goal:string,font:SkFont,width:number,height:number,scale:number,duration:number,clock:Clock,color:string
}) {
  const {lines,grains,em}=useMemo(()=>compose(goal,font,width,height,scale,duration),[goal,font,width,height,scale,duration]);
  const time=useDerivedValue(()=>clock.value-duration-700);
  const solid=useDerivedValue(()=>Math.max(0,Math.min(1,1-time.value/230)));
  return <Canvas style={{width,height}}>
    <Group color={color}>
      <Group opacity={solid}>
        {lines.map((line,i)=><Stroke key={i} line={line} em={em} clock={clock} />)}
      </Group>
      {grains.map((points,i)=><Dust key={i} points={points} index={i} time={time} />)}
    </Group>
  </Canvas>;
}

