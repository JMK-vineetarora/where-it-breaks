// The "How it's checked" page. Classics and the audit of the search run here,
// in the reader's browser; the rest is read from the files the scripts write.

import { checkClassic, auditNearest, AUDITED } from './checks.js';
import { h, fill } from './ui/dom.js';

const $ = (id) => document.getElementById(id);
const json = async (path) => (await fetch(new URL(path, document.baseURI))).json();
const breathe = () => new Promise((r) => setTimeout(r, 0));
const n = (x) => x.toLocaleString('en');
const host = (url) => new URL(url).hostname.replace(/^www\.|^(?:en|us)\./, '');
const link = (url, text) => h('a', { href: url, target: '_blank', rel: 'noopener' }, text);

// Our answer, written the way the source writes its own so the two can be
// compared at a glance, with one more digit where the source rounded.
function like(p, x) {
  if (p.within === '4 decimals') return x.toNumber().toFixed(5);
  if (p.within !== 'exact') return `${(x.toNumber() * 100).toFixed(1)}%`;
  const over = /\/(\d+)$/.exec(p.published), times = over ? BigInt(over[1]) / x.d : 1n;
  return over && x.d * times === BigInt(over[1]) ? `${x.n * times}/${over[1]}` : String(x);
}

async function classics() {
  const { problems, sources } = await json('data/classics.json');
  const rows = problems.map((p) => {
    const mark = h('i', { class: 'tile' }), ours = h('b'), full = h('span');
    const row = h('li', {}, h('details', {},
      h('summary', {}, mark, h('span', {}, p.name), h('span', { class: 'num' }, p.published), ours),
      h('div', { class: 'inner' }, h('pre', { class: 'program' }, p.program.join('\n')), h('p', { class: 'small' }, full, 'Published in ', link(sources[p.source].url, sources[p.source].title), p.within === 'exact' ? '.' : ', where it’s rounded.'))));
    return { p, mark, ours, full, row };
  });
  fill($('classics'), h('li', { class: 'head' }, h('span'), h('span', {}, 'Problem'), h('span', { class: 'num' }, 'Published'), h('span', { class: 'num' }, 'Ours')), rows.map((r) => r.row));
  let agree = 0, spent = 0;
  for (const { p, mark, ours, full } of rows) {
    const start = performance.now();
    const { answer, passes } = checkClassic(p);
    spent += performance.now() - start;
    agree += passes;
    mark.classList.add(passes ? 'yes' : 'no');
    ours.textContent = like(p, answer);
    full.textContent = `Exactly ${answer.d < 10n ** 12n ? answer : `${answer.toNumber().toFixed(12)}…`}. `;
    if (!passes) mark.closest('li').classList.add('missed');
    await breathe();
  }
  $('classics-result').textContent = agree === problems.length ? `All ${agree} agree. That took ${n(Math.max(1, Math.round(spent)))} ms.` : `${agree} of ${problems.length} agree.`;
}

async function nearest() {
  const rows = AUDITED.map((text) => {
    const mark = h('i', { class: 'tile' }), done = h('span', { class: 'num' }, '');
    return { text, mark, done, row: h('li', { class: 'plain-row' }, mark, h('span', { class: 'says' }, text), done) };
  });
  fill($('nearest'), rows.map((r) => r.row));
  let checked = 0, misses = 0;
  for (const { text, mark, done } of rows) {
    await breathe();
    const r = auditNearest(text, 60);
    checked += r.checked;
    misses += r.misses.length;
    mark.classList.add(r.misses.length ? 'no' : 'yes');
    done.textContent = r.checked;
    $('nearest-result').textContent = `${n(checked)} claims checked so far…`;
  }
  $('nearest-result').textContent = `${n(checked)} claims checked. ${misses ? `${misses} wrong.` : 'The search was right every time.'}`;
}

async function engines() {
  const c = await json('data/crosscheck.json');
  $('engines-result').textContent = `${n(c.stories)} random stories. ${c.disagreements || 'No'} disagreements.`;
  $('engines-detail').textContent = `Same exact fraction in ${n(c.answered)}. In ${n(c['nothing kept'])} both found nothing left after the keep step, and both refused the other ${n(c.refused)} as not making sense. To run it again:`;
  $('engines-command').textContent = `python3 reference/crosscheck.py ${c.stories} ${c.seed}`;
}

// What went wrong in each one it misread.
const MISREAD = {
  'a positive result from such a test is nearly a guarantee': 'It read “a guarantee” and missed “nearly”.',
  'at 3% . You will have to do it a maximum of 33 times': 'It read “certain in 33 tries”. The rule is the chance times the number of tries.',
  'there’s a 50 percent chance that no two people share their birthdays': 'It took “two people” for the size of the room.',
};
async function reader() {
  const { sentences, right, declined, wrong } = await json('data/held-out.json');
  $('reader-result').textContent = `${right} read correctly, ${declined} declined, ${wrong} misread.`;
  const tiles = { right: 'yes', declined: 'none', wrong: 'no' };
  const of = (verdict) => sentences.filter((s) => s.verdict === verdict);
  fill($('reader-strip'), Object.keys(tiles).flatMap(of).map((s) => h('i', { class: `tile ${tiles[s.verdict]}` })));
  const list = (rows) => h('ul', { class: 'rows-list' }, rows.map((s) => h('li', { class: 'plain-row quote' }, h('i', { class: `tile ${tiles[s.verdict]}` }),
    h('span', {}, `“${s.text}”`, MISREAD[s.text] && h('small', {}, MISREAD[s.text]), s.verdict === 'right' && s.read === 'refuse' && h('small', {}, 'Turned down, rightly. There’s no rule in it to test.')), link(s.url, host(s.url)))));
  fill($('reader'),
    h('h3', {}, 'Misread'), list(of('wrong')),
    h('h3', {}, 'Declined, though there was a rule to read'), list(of('declined')),
    h('details', { class: 'more' }, h('summary', {}, h('h3', {}, `Read correctly (${right})`)), list(of('right'))));
}

const failed = (id) => (e) => { console.error(e); $(id).textContent = 'This check couldn’t load here. It runs from the code with npm test.'; };
engines().catch(failed('engines-result'));
reader().catch(failed('reader-result'));
classics().catch(failed('classics-result')).then(nearest).catch(failed('nearest-result'));
