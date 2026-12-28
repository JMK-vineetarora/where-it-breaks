import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSentence } from '../src/reader.js';
import { readAgain } from '../src/rewrite.js';
import { everyOffer } from '../src/offers.js';
import { SHELF, makeRule } from '../src/stories.js';
import { sentences as collected, recorded, score } from '../reference/score.mjs';

const { sentences } = JSON.parse(readFileSync(new URL('../data/sentences.json', import.meta.url)));

export function summary(reading) {
  const f = reading?.found;
  if (!f) return '?';
  const typed = Object.entries(f.typed ?? {}).map(([k, v]) => `${k}=${v}`).join(' ');
  const frame = Object.entries(f.frame ?? {}).map(([k, [a, b]]) => ` {${k} ${a}..${b}}`).join('');
  return `${f.story}${f.reading ? `/${f.reading}` : ''}${f.edit ? ` with ${f.edit}` : ''}: ${f.claim}${typed ? ` [${typed}]` : ''}${frame}${f.when ? ` when ${f.when}` : ''}`;
}

for (const [text, expected] of sentences) {
  test(`reads: ${text}`, () => {
    const reading = readSentence(text);
    assert.equal(summary(reading), expected);
    if (reading?.found) makeRule(text, reading.found);
  });
}

test('every rule on the shelf is understood', () => {
  for (const text of SHELF) assert.ok(readSentence(text)?.found, text);
});

test('a rewrite can lean on the story already on the table', () => {
  assert.equal(summary(readSentence('It depends on how common the disease is.', 'test')), 'test: changes with prev');
  assert.equal(summary(readSentence('only when half of them have it', 'test')), '?');
  assert.equal(readSentence('It depends on how common the disease is.'), null);
});

const { rewrites } = JSON.parse(readFileSync(new URL('../data/rewrites.json', import.meta.url)));
for (const [topic, text, expected] of rewrites) {
  test(`reads again, about ${topic}: ${text}`, () => {
    const first = everyOffer.rules[topic][0], reading = readAgain(text, makeRule(first, readSentence(first).found));
    assert.equal(summary(reading), expected);
    if (reading?.found) makeRule(text, reading.found);
  });
}

test('the score on the collected sentences can be repeated', () => {
  const tally = { right: 0, declined: 0, wrong: 0 };
  for (const s of collected) { const verdict = score(s); tally[verdict]++; assert.equal(verdict, s.verdict, s.text); }
  assert.deepEqual(tally, { right: recorded.right, declined: recorded.declined, wrong: recorded.wrong });
});

test('the reader in use misreads none of them', () => {
  for (const s of collected) assert.notEqual(score(s, readSentence), 'wrong', s.text);
});
