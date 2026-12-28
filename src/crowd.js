// Turns exact chances into whole people. The picture always uses the smallest
// round crowd in which every group comes out as a whole number of people, the
// way a stress test reports the smallest input that fails. When no crowd up to
// 2,000 is exact, it rounds and says "about".

import { F, ZERO } from './fraction.js';

const SIZES = [20, 30, 40, 50, 60, 80, 90, 100, 120, 150, 160, 180, 200, 240, 250, 300, 320, 360, 400, 450, 480, 500, 540, 600, 640, 700, 720, 750, 800, 900, 960, 1000, 1500, 2000];
const FEWEST_KEPT = 10;

export function crowd(result) {
  const groups = [...result.groups].map(([key, share]) => {
    const [marked, kept, yes] = key.split(' ');
    return { marked: marked === 'marked', kept: kept === 'kept', yes: yes === 'yes', share };
  });
  const whole = (size) => groups.every((g) => g.share.times(F(size)).isWhole);
  const keptIn = (size) => result.kept.times(F(size)).toNumber();
  let size = SIZES.find((n) => whole(n) && (keptIn(n) >= FEWEST_KEPT || result.kept.equals(F(1))));
  const exact = size !== undefined;
  if (!exact) {
    size = [100, 200, 500, 1000].find((n) => {
      const g = roundOff(groups, n), kept = sum(g, (x) => x.kept), yes = sum(g, (x) => x.kept && x.yes);
      const nobodyMissing = g.every((x) => x.count > 0 || !(x.marked || x.kept));
      return kept >= FEWEST_KEPT && nobodyMissing && Math.abs(yes / kept - result.answer.toNumber()) < 0.015;
    }) ?? 1000;
  }
  const counted = roundOff(groups, size);
  return {
    size, exact, groups: counted,
    marked: sum(counted, (g) => g.marked),
    kept: sum(counted, (g) => g.kept),
    yes: sum(counted, (g) => g.kept && g.yes),
  };
}

const sum = (groups, test) => groups.reduce((n, g) => n + (test(g) ? g.count : 0), 0);

// Largest-remainder rounding, so the groups always add up to the crowd.
function roundOff(groups, size) {
  const rows = groups.map((g) => {
    const exact = g.share.times(F(size));
    const count = Number(exact.n / exact.d);
    return { ...g, count, rest: exact.minus(F(count)) };
  });
  let left = size - rows.reduce((n, r) => n + r.count, 0);
  for (const r of [...rows].sort((a, b) => b.rest.compare(a.rest))) if (left-- > 0) r.count++;
  return rows.filter((r) => r.count > 0 || r.share.gt(ZERO));
}

// A percentage a person can read: 50%, 8.3%, 0.9%, 99.6%.
export function percent(x) {
  const v = x.toNumber() * 100;
  if (v === 0 || v === 100) return `${v}%`;
  const text = v < 0.05 ? '<0.1' : v > 99.95 ? '>99.9' : v < 9.95 || v > 98.95 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v));
  return `${text === '100' ? '>99.9' : text}%`;
}
// "1 in 10" when it is one, otherwise a percentage.
export function share(x) {
  if (x.n === 1n && x.d > 1n) return `1 in ${x.d.toLocaleString('en')}`;
  if (x.d === 10n && x.n > 1n) return `${x.n} in 10`;
  return percent(x);
}
