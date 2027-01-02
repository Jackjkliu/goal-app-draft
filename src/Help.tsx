import { useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon } from './Artwork';
import { space as s, usePalette } from './theme';
import { Label, Page, Pressable, fadeIn, ui } from './ui';

// Keep these true to the rules in weeks.ts, days.ts, rules.ts and groupGoalRules.ts.
const topics: { title: string; items: [question: string, ...answer: string[]][] }[] = [
  {
    title: 'Streaks',
    items: [
      [
        'How do I keep my weekly streak?',
        'Check in on at least one weekly goal every week. Weeks start on Monday and end on Sunday night.',
        'You don’t have to meet your target. Checking in and saying “not yet” still counts.',
      ],
      [
        'When would I lose it?',
        'Only when a whole week ends without a check-in. Until Sunday night, your streak is safe and still shows.',
        'After a missed week, your next check-in starts a new streak at 1. A missed week can’t be filled in later.',
      ],
      [
        'Can I pick a day to check in?',
        'Yes. Add or edit a weekly goal and choose a check-in day. A reminder waits behind the bell from that day until you check in, and you can still check in on any day. Without one, the reminder comes on Friday.',
      ],
      [
        'What happens if a goal goes a week without a check-in?',
        'After more than 7 days, the goal asks if you want to pick it back up. If you check in early one week, it waits until your next check-in day has passed. You don’t lose points or the goal.',
        'If “Let pals know if I fall behind” is on, pals you share the goal with see “Could use a nudge”. You choose this for each goal, and it goes away when you check in.',
      ],
      [
        'What’s the difference between public and private?',
        'Check-ins on goals that a pal or group can see count toward your public streak. Check-ins on goals set to “Only me” count toward your private one.',
      ],
      [
        'Why did my streak change by itself?',
        'You probably changed who can see a goal. Its past weeks move to the other streak along with it, so nothing is lost.',
      ],
      [
        'How does the daily streak work?',
        'Each daily goal has its own streak, which counts days in a row. You have until midnight to tick today.',
        'Forgot yesterday? Open the goal and you can still tick it. Badges you’ve earned stay, even if a streak ends.',
        'If you have several daily goals, swipe up or down on the daily streak to see each one.',
      ],
      [
        'What happens if I delete a goal?',
        'Weeks you’ve already checked in still count toward your weekly streak, and your goals reached stay too. You’ll need another weekly goal to keep the streak going.',
        'Deleting a daily goal also deletes its daily streak and badges.',
      ],
    ],
  },
  {
    title: 'Goals',
    items: [
      [
        'How do I organize my goals?',
        'On Me, tap Sort to order them by tag, or to put dailies, weeklies or group goals first. This phone remembers your choice.',
        'Tap the pin on a goal to keep it at the top in every order. To give one a tag, open it and tap the pencil. For a group goal, the tag is on its page. Only you can see your tags and pins.',
      ],
      [
        'Can I change a goal from weekly to daily?',
        'Yes, and back again. Open the goal, tap the pencil and choose Weekly or Daily. Your check-ins, days and badges are all kept.',
        'The two streaks stay separate. Check-ins count toward your weekly streak, and days count toward that goal’s daily streak. Days between switches still count as missed.',
        'If you picked the goal for a group, you’ll need to pick another one there. Points you’ve earned stay. A goal the whole group shares can’t be switched.',
      ],
      [
        'What counts as a goal reached?',
        'Every weekly check-in where you say you met your target. Reaching the same goal three weeks in a row counts as 3 times. Daily goals and group goals aren’t included.',
      ],
      [
        'What do my pals see?',
        'Only the goals you share with them, with your check-ins from the week you shared it onward. They can also see when one could use a nudge, if you turned that on for it. Goals set to “Only me” don’t show up for anyone else in the app.',
      ],
    ],
  },
  {
    title: 'Groups',
    items: [
      [
        'How do I earn points?',
        'Pick one of your goals for the group, then check in: 10 points. If the group confirms you met your target, that’s 20 more. Winning the weekly vote adds 5.',
        'The leaderboard starts over every Monday. Tap “All time” to see everyone’s total.',
      ],
      [
        'How does the group confirm a target?',
        'Members tap “Upvote” or “Needs more proof” on your check-in. It’s confirmed once two people have answered and at least half of them upvoted. In a group of two, one upvote is enough.',
      ],
      [
        'Who can vote?',
        'Groups of three or more vote for the week’s best check-in. You can’t vote for yourself. The winner gets their points when the week ends.',
      ],
      [
        'How does a group goal’s streak work?',
        'It grows when everyone in the group does the goal that day or week. If one person misses, it starts over.',
      ],
      [
        'What does “Everyone has a daily goal” do?',
        'It’s an optional setting for each group. When it’s on, every member picks one daily goal of their own, and the group sees its name and which days they did it that week.',
        'It doesn’t earn points, and the group doesn’t see your notes.',
      ],
    ],
  },
  {
    title: 'Your account',
    items: [
      [
        'What if I get a new phone?',
        'Make a recovery code in Settings and keep it somewhere safe. It opens your account on any phone. Without one, clearing your browser or losing this phone means losing your account.',
      ],
      [
        'How many nudges can I send?',
        'Up to 5 a day to each friend, and replies count too. You’ll see how many you have left while you write one.',
      ],
      [
        'Can I mute a friend’s goal?',
        'Yes. Open the goal and turn on “Mute this goal”. You won’t get updates about it, and it moves to the bottom of Goals. You can still open it, and your friend isn’t told.',
        'Muting one goal doesn’t mute the person. They can still nudge you, and their other goals still show up as usual.',
      ],
      [
        'Will my phone get notifications?',
        'Not yet. Nudges and news wait behind the bell inside the app.',
      ],
    ],
  },
];

export function Help({ back }: { back: () => void }) {
  const c = usePalette();
  const [open, setOpen] = useState<string>();
  return (
    <Page title="How it works" back={back}>
      {topics.map(({ title, items }) => (
        <View key={title} style={ui.tight}>
          <Label kind="heading">{title}</Label>
          {items.map(([question, ...answer]) => {
            const shown = open === question;
            return (
              <View key={question} style={[ui.panel, { backgroundColor: c.surface, paddingVertical: s.sm, gap: s.xs }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={question}
                  aria-expanded={shown}
                  onPress={() => setOpen(shown ? undefined : question)}
                  style={[ui.row, { minHeight: 44 }]}
                >
                  <View style={ui.fill}>
                    <Label>{question}</Label>
                  </View>
                  <View style={{ transform: [{ rotate: shown ? '-90deg' : '90deg' }] }}>
                    <Icon name="right" color={c.muted} n={18} />
                  </View>
                </Pressable>
                {shown && (
                  <Animated.View entering={fadeIn()} style={{ gap: s.sm, paddingBottom: s.sm }}>
                    {answer.map((text) => (
                      <Label key={text} color={c.muted}>
                        {text}
                      </Label>
                    ))}
                  </Animated.View>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </Page>
  );
}
