import type { Audience, Reaction } from './rules';
import type { GoalColor } from './theme';

export type Art = 'trail' | 'hills' | 'lake';
export type PhotoBytes = { bytes: ArrayBuffer; type: string };
export type PhotoSource = { uri: string; file?: PhotoBytes; crop?: import('./crop').Crop };
export type Picture = PhotoSource | { art: Art };
export type ProfileDetails = { username: string; avatar?: Picture; cover?: Picture };
export type Notice = { name: string; message: string; when: string; unread: boolean };
export type Entry = {
  week: number;
  text: string;
  met: boolean;
  next: string;
  image?: Picture;
};
export type Goal = Audience & {
  id: string;
  title: string;
  target: string;
  color: GoalColor;
  finish?: string;
  // False when the photo isn't darkened behind the text.
  fade?: boolean;
  // Set for a goal that's ticked off every day.
  daily?: { done: boolean; run: number };
  // Set for a goal a whole group does together.
  group?: { daily: boolean; done: boolean; status: string };
  image?: Picture;
  // Your own way of organizing it, which nobody else sees.
  tag?: string;
  pinned?: boolean;
  entries: Entry[];
  updated?: number;
};
export function newGoal(title: string, id: string): Goal {
  return { id, title, target: '', color: 'moss', pals: [], groups: [], entries: [] };
}
const friends = ['Mira Vale', 'Ellis Moon', 'Sage Bell', 'Ari Moss', 'Kit Lake', 'Leni Finch'];
const neighbor = 'Rowan Reed';
export type Group = {
  id: string;
  name: string;
  members: string[];
  prize: string;
  // Fixed sample totals and segments in member order. Independent of current sharing.
  scores: [number, number, number, number][];
  ballots: Record<string, string>;
};
export type Post = {
  owner: string;
  week: number;
  title: string;
  text: string;
  met: boolean;
  image?: Picture;
  responses: Record<string, Reaction>;
};
const groups: Group[] = [
  {
    id: 'pair',
    name: 'Sunday Club',
    members: ['me', friends[0]],
    prize: 'First pick of our next Sunday brunch spot.',
    scores: [
      [70, 30, 40, 0],
      [50, 30, 20, 0],
    ],
    ballots: {},
  },
  {
    id: 'six',
    name: 'Small Steps',
    members: ['me', friends[1], friends[2], neighbor, friends[4], friends[5]],
    prize: 'The winner picks our next group hike and names the trail playlist.',
    scores: [
      [75, 30, 40, 5],
      [95, 30, 60, 5],
      [90, 30, 60, 0],
      [45, 20, 20, 5],
      [50, 30, 20, 0],
      [30, 30, 0, 0],
    ],
    ballots: { [friends[1]]: friends[2], [friends[2]]: friends[1], [friends[4]]: neighbor },
  },
];
const history = [3, 2, 1].map((weeksAgo) => ({
  weeksAgo,
  checkedIn: ['me', ...friends].filter((name) => weeksAgo !== 2 || name !== friends[3]),
}));
const updates = [
  [
    'Grow a balcony garden',
    'Repotted all six herbs. The basil finally has room to grow.',
    'Started basil and mint.',
    'Built the planter.',
    'Picked a sunny corner.',
  ],
  [
    'Hike ten local trails',
    'Finished the ridge loop before breakfast. That makes six trails!',
    'Walked the river path.',
    'Tried the old quarry trail.',
    'Hiked the north ridge.',
  ],
  [
    'Make a ceramic dinner set',
    'Glazed four bowls in sage green. They’re ready for the kiln.',
    'Trimmed the bases.',
    'Threw four bowls.',
    'Tested three glazes.',
  ],
  [
    'Swim a mile',
    'Swam 24 lengths without stopping for the first time.',
    'Worked on my breathing.',
    '',
    'Swam 16 lengths.',
  ],
  [
    'Learn conversational French',
    'Made it to two of my three conversation classes.',
    'Introduced myself in French.',
    'Found a conversation partner.',
    'Practiced greetings.',
  ],
  [
    'Bake a sourdough loaf every week',
    '',
    'Baked a rye loaf.',
    'Tried a slower rise.',
    'Shared my first loaf.',
  ],
];
function samplePosts(group: Group): Post[] {
  return group.members.slice(1).flatMap((owner) => {
    const i = owner === neighbor ? 3 : friends.indexOf(owner);
    const [title, ...weeks] = updates[i];
    return weeks.flatMap((text, week) => {
      if (!text) return [];
      const responses: Record<string, Reaction> = {};
      if (group.id === 'six' && week === 0) {
        responses[friends[i === 1 ? 2 : 1]] = 'upvote';
        if (i === 2) responses[neighbor] = 'upvote';
      }
      return [
        {
          owner,
          title,
          text,
          week,
          met: i !== 4 || week !== 0,
          responses,
          image: i === 1 && week === 0 ? { art: 'hills' as const } : undefined,
        },
      ];
    });
  });
}

function journal(texts: string[], next: string[], art: Art[] = []): Entry[] {
  return texts.map((text, i) => ({
    week: i + 1,
    text,
    next: next[i],
    met: i !== 1,
    image: art[i] ? { art: art[i] } : undefined,
  }));
}

export function getDraftData(initial?: string) {
  const cards: Goal[] = [
    initial
      ? newGoal(initial, 'intro')
      : {
          ...newGoal('Walk a new trail every weekend', 'intro'),
          target: 'Walk the lakeside loop on Saturday',
        },
    {
      ...newGoal('Run my first half marathon', 'run'),
      color: 'sky',
      groups: ['six'],
      image: { art: 'trail' },
      target: 'Run 12 km on Sunday',
      entries: journal(
        [
          'Ran 10 km along the river. I kept a steady pace all the way home.',
          'Made it to 7 km before the rain started.',
          'Finished my first 5 km without stopping.',
        ],
        ['Run 12 km on Sunday', 'Run 10 km', 'Run 8 km'],
        ['lake', 'hills', 'trail'],
      ),
    },
    {
      ...newGoal(
        'Learn to play ten songs on the piano and perform a full set for my family at our next reunion without reading any sheet music',
        'piano',
      ),
      color: 'butter',
      groups: ['pair'],
      target: 'Practice for 20 minutes on four days',
      entries: journal(
        [
          'Played the first song from memory.',
          'Worked on the tricky middle section twice.',
          'Chose my first song and learned the opening.',
        ],
        ['Practice for 20 minutes on four days', 'Play from memory', 'Practice three times'],
      ),
    },
    {
      ...newGoal('Finish a sketchbook', 'art'),
      color: 'rose',
      pals: [friends[1]],
      target: 'Draw three landscapes',
      entries: journal(
        [
          'Tried a new palette at sunset.',
          'Only finished one study this week.',
          'Sketched the path behind my house.',
        ],
        ['Draw three landscapes', 'Study a sunset', 'Finish two studies'],
        ['hills', 'lake', 'trail'],
      ),
    },
    {
      ...newGoal('Read twelve novels in Spanish', 'read'),
      color: 'clay',
      pals: [friends[4]],
      target: 'Read chapters four and five',
      entries: journal(
        [
          'Finished chapter three.',
          'Read half a chapter on the train.',
          'Finished the opening chapter.',
        ],
        ['Read chapters four and five', 'Finish chapter three', 'Read two chapters'],
      ),
    },
    {
      ...newGoal('Write in my journal every night', 'write'),
      color: 'lilac',
      target: 'Write seven short entries',
      entries: journal(
        ['Wrote a little every evening.', 'Wrote on five nights.', 'Set aside ten minutes before bed.'],
        ['Write seven short entries', 'Write daily', 'Write every evening'],
      ),
    },
  ];
  return {
    friends,
    groups,
    goals: cards,
    history,
    pals: [friends[1], friends[4]],
    ...({ username: 'Alex Rivers' } as ProfileDetails),
    pending: [] as string[],
    notices: [
      { name: friends[1], message: 'sent you a nudge', when: 'Today', unread: true },
      { name: friends[2], message: 'accepted your friend request', when: 'Today', unread: true },
      { name: friends[4], message: 'checked in with Small Steps', when: 'Yesterday', unread: false },
    ] as Notice[],
    portraits: Object.fromEntries([...friends, 'me', neighbor].map((name, i) => [name, i])),
    direct: [
      {
        owner: friends[3],
        title: 'Build a little free library',
        text: 'Painted the doors and put up the first shelf.',
        met: true,
        week: 0,
        responses: {},
      },
      {
        owner: friends[1],
        title: 'Keep a field journal',
        text: 'Drew the birds I spotted near the lake.',
        met: true,
        week: 1,
        responses: {},
        image: { art: 'lake' },
      },
    ] as Post[],
    posts: Object.fromEntries(groups.map((g) => [g.id, samplePosts(g)])),
    invite: 'https://example.invalid/app/invite/sunday',
  };
}
export type Draft = ReturnType<typeof getDraftData>;
