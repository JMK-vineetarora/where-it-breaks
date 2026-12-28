import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkClassic } from '../src/checks.js';

const { problems, sources } = JSON.parse(readFileSync(new URL('../data/classics.json', import.meta.url)));
for (const p of problems) {
  test(`classic: ${p.name}`, () => {
    assert.ok(sources[p.source]?.url, 'has a source');
    const { answer, passes } = checkClassic(p);
    assert.ok(passes, `got ${answer} (${answer.toNumber().toFixed(5)}), published ${p.published}`);
  });
}
