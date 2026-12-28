import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUDITED, auditNearest } from '../src/checks.js';

const seeded = (s) => () => ((s = (s * 48271) % 2147483647) / 2147483647);

let audited = 0;
for (const [k, text] of AUDITED.entries()) {
  test(`the nearest break is the nearest: ${text}`, () => {
    const { checked, misses } = auditNearest(text, 60, seeded(1000 + k));
    audited += checked;
    assert.deepEqual(misses, []);
  });
}
test('the audit covered hundreds of claims', () => assert.ok(audited > 900, String(audited)));
