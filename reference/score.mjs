// Repeats the scoring of the first reader on the 40 collected sentences.
//
//     node reference/score.mjs
//
// A reading is right if it is one of the claims the label allows and every
// number it took from the sentence is the right number for the right thing.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readSentence } from './first-reader.js';

export const { sentences, ...recorded } = JSON.parse(readFileSync(new URL('../data/held-out.json', import.meta.url)));

export function score({ text, meant, numbers = {} }, read = readSentence) {
  const found = read(text)?.found;
  if (!found) return meant.includes('refuse') ? 'right' : 'declined';
  const took = Object.entries(found.typed ?? {}).every(([name, value]) => numbers[name] === value);
  return took && meant.includes(`${found.story}: ${found.claim}`) ? 'right' : 'wrong';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tally = { right: 0, declined: 0, wrong: 0 };
  for (const s of sentences) {
    const verdict = score(s);
    tally[verdict]++;
    console.log(verdict.padEnd(9), s.text);
  }
  console.log(`\n${tally.right} read correctly, ${tally.declined} declined, ${tally.wrong} misread`);
}
