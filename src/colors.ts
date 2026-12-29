export const goals = {
  moss: '#A3BC7F',
  sky: '#8CC8E8',
  butter: '#EBD583',
  rose: '#E6A9BC',
  clay: '#D08F78',
  lilac: '#B9A9E0',
};
// The two ink colors for writing on a card.
export const goalText = '#1D1A16';
const paleText = '#FFFDF8';
// One of the colors above, or any other as #rrggbb.
export type GoalColor = keyof typeof goals | `#${string}`;
export const isGoalColor = (color: string): color is GoalColor =>
  Object.hasOwn(goals, color) || /^#[0-9a-f]{6}$/i.test(color);
// The color comes from someone's phone, so anything unexpected becomes moss.
export const cardColor = (color: string): string =>
  !isGoalColor(color) ? goals.moss : color.startsWith('#') ? color : goals[color as keyof typeof goals];
function brightness(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const part = parseInt(hex.slice(i, i + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// How far apart two colors look, from 1 (the same) to 21 (black on white).
export function contrast(one: string, two: string) {
  const [low, high] = [brightness(one), brightness(two)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}
export const inkOn = (card: string) =>
  contrast(goalText, card) >= contrast(paleText, card) ? goalText : paleText;

const names = Object.keys(goals) as (keyof typeof goals)[];
// The color behind someone's first letter until they add a picture.
export function faceColor(name: string) {
  return names[[...name].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % names.length];
}
// The color a new card starts with. It takes turns, but skips the owner's letter color,
// so their letter doesn't disappear into the card.
export function firstColor(name: string, made: number) {
  const free = names.filter((color) => color !== faceColor(name));
  return free[made % free.length];
}
