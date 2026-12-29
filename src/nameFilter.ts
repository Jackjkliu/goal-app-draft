import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
// Flagged spellings that are also real names.
const realNames = ['dick', 'dyke', 'fuk', 'bich'];
const letter = /[\p{L}\p{M}]/u;

// Catches common English swear words and slurs. A match inside a longer word
// doesn't count, so names such as Cummings and Shital are left alone.
export function isOffensive(name: string) {
  if (/fuck|bitch/i.test(name)) return true;
  return matcher.getAllMatches(name).some(({ startIndex, endIndex }) => {
    const found = name.slice(startIndex, endIndex + 1).toLowerCase();
    const wholeWord = !letter.test(name[startIndex - 1] ?? '') && !letter.test(name[endIndex + 1] ?? '');
    return wholeWord && !realNames.includes(found);
  });
}
