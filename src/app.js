// The flow: a question, the rule behind the answer, its story, the nearest case
// that breaks it, a hundred people, the whole map, and a better rule.

import { F } from './fraction.js';
import { printStory, StoryError } from './language.js';
import { isPairClaim, claimNames } from './claims.js';
import { layOut, examine, solve, tryEdits, tryOnce } from './search.js';
import { percent } from './crowd.js';
import { SHELF, makeRule, withProgram, ownRule, frameFrom } from './stories.js';
import { DETECTORS } from './detectors.js';
import { readSentence } from './reader.js';
import { readAgain } from './rewrite.js';
import { rulesLike, shapesFor } from './offers.js';
import { storyInWords, claimInWords, claimAt, caseInWords, claimedWhen, writer, tick } from './words.js';
import { h, fill, calm, gapStyle } from './ui/dom.js';
import { dial } from './ui/dial.js';
import { Scene, outcome, exactly } from './ui/scene.js';
import { Picture } from './ui/picture.js';
import { RuleMap, thumbnail } from './ui/map.js';

const $ = (id) => document.getElementById(id);
// Shown inside another page, this one has no address of its own to link to.
const FRAMED = window.top !== window.self;
const bench = $('bench'), claimEl = $('claim'), storyEl = $('story'), turnEl = $('turn'), world = $('world'), mapHost = $('map'), crowdHost = $('crowd');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const sentence = (items) => cap(items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`);
const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

const now = { rule: null, grid: null, result: null, ticked: false, versions: [], opened: null };
const map = new RuleMap({ onPick: (c) => peek(c), onFrame: (frame) => claimLess(frame) });
mapHost.append(map.el);

// ---------------------------------------------------------------- small helpers

// Only the last thing somebody started gets to finish. Anything older stops at
// its next pause, so pressing ahead never writes one rule's result over another's.
let latest = 0;
const started = () => { const mine = ++latest; return () => mine === latest; };

// Resolves once what was just drawn is on the screen, so that a rule with a
// thousand tries in it says it's running before it starts.
const painted = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));

const go = (text, onclick, props = {}) => h('button', { class: 'go', type: 'button', onclick, ...props }, text);
const plain = (text, onclick) => h('button', { class: 'plain', type: 'button', onclick }, text);
const p = (cls, ...text) => h('p', { class: cls }, ...text);

// Shows the next thing to do, and moves focus to it so that keyboard and
// screen-reader users land in the same place as everyone else.
let begun = false;
function turn(...children) {
  turnEl.classList.remove('chosen');
  fill(turnEl, ...children);
  turnEl.querySelectorAll('textarea').forEach(grow);
  const first = [...turnEl.querySelectorAll('h1, h2, p')].find((el) => el.offsetHeight);
  if (first) { first.tabIndex = -1; if (begun) first.focus({ preventScroll: true }); }
  begun = true;
  requestAnimationFrame(settle);
}

// What the bench is for just now. Only a narrow screen lays the three out
// differently: a question to answer, a story to read, or a picture to watch.
function step(name, again = false) {
  const stage = crowdHost.querySelector('.stage'), tall = stage?.offsetHeight;
  const asked = bench.dataset.step === 'ask' && name === 'watch';
  bench.dataset.step = name;
  bench.classList.toggle('again', again);
  bench.classList.toggle('asked', asked);
  if (asked && tall && narrow()) stage.style.height = `${tall}px`; // people don't change size as they're counted
}

// Puts what matters in view. On a narrow screen that's the picture, or just past
// the top of it when that's enough to show the next button too. On a short wide
// one, a step with less to say can leave the picture half scrolled away.
function settle() {
  const behavior = calm() ? 'auto' : 'smooth';
  if (narrow()) {
    if (bench.dataset.step !== 'watch') return;
    const top = world.getBoundingClientRect().top + scrollY - 12;
    const button = [...turnEl.querySelectorAll('.go')].findLast((b) => b.offsetHeight);
    const enough = button ? button.getBoundingClientRect().bottom + scrollY + 14 - innerHeight : 0;
    const to = Math.round(enough > top && enough < top + 110 ? enough : top);
    if (Math.abs(to - scrollY) > 1) scrollTo({ top: to, behavior });
    return;
  }
  const height = bench.offsetHeight, most = height <= innerHeight + 1 ? 0 : Math.max(0, height - world.offsetHeight);
  if (scrollY > most && scrollY < world.offsetHeight) scrollTo({ top: most, behavior });
}
const narrow = () => matchMedia('(max-width: 860px)').matches;
const slide = (el, block = 'start') => el.scrollIntoView({ block, behavior: calm() ? 'auto' : 'smooth' });
const toRule = () => slide(narrow() ? claimEl : bench);
function lookAtWorld() {
  if (narrow()) slide(world);
}
const lookAt = (el) => slide(el, 'nearest');

// For browsers that don't grow a box with its text by themselves.
function grow(box) {
  if (CSS.supports('field-sizing', 'content') || !box.offsetHeight) return;
  box.style.height = 'auto';
  box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
}
document.addEventListener('input', (e) => { if (e.target.matches('textarea')) grow(e.target); });

// Opens a case out of its cell on the map, and folds it back in.
let cases = 0;
function openCase(title, scenes, from = null) {
  clearCase();
  now.opened = from;
  mapHost.inert = true; // what's behind an open case can't be reached until it's closed
  crowdHost.hidden = false;
  crowdHost.classList.toggle('two', scenes.length > 1);
  world.classList.add('opened');
  fill(crowdHost, h('p', { class: 'case' }, title), scenes.map((s) => s.el));
  scenes.forEach((s) => s.open(title));
  const box = from && map.boxOf(from, crowdHost);
  if (box && !calm() && !narrow()) {
    crowdHost.animate([{ clipPath: `inset(${box.top}px ${box.right}px ${box.bottom}px ${box.left}px)` }, { clipPath: 'inset(0px 0px 0px 0px)' }], { duration: 520, easing: 'cubic-bezier(.3,.7,.2,1)' });
  }
}
async function closeCase() {
  if (crowdHost.hidden) return;
  const mine = cases;
  world.classList.remove('opened');
  const box = now.opened && map.boxOf(now.opened, crowdHost);
  if (box && !calm() && !narrow()) {
    const folding = crowdHost.animate([{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: `inset(${Math.max(0, box.top)}px ${Math.max(0, box.right)}px ${Math.max(0, box.bottom)}px ${Math.max(0, box.left)}px)` }], { duration: 420, easing: 'cubic-bezier(.5,0,.7,.3)' });
    await folding.finished.catch(() => {}); // cut short when another case is opened
  }
  if (mine === cases) clearCase();
}
function clearCase() {
  cases++;
  crowdHost.getAnimations().forEach((a) => a.cancel());
  crowdHost.hidden = true;
  mapHost.inert = false;
  world.classList.remove('opened');
  fill(crowdHost);
}

// ---------------------------------------------------------------- the opening question

const WARD = { prev: F('1/2'), right: F('90%') };
const OPENING = SHELF[0];

const ask = (text, small = false) => { claimEl.hidden = false; storyEl.hidden = true; fill(claimEl, h('h1', { class: small ? 'quiet' : 'big' }, text)); };
const WARD_QUESTION = 'Half the people on a ward have a disease. A test for it is right 90% of the time, whether you have it or not. One of them tests positive.';

function question() {
  ask(WARD_QUESTION);
  const rule = makeRule(OPENING, readSentence(OPENING).found);
  const ward = new Scene(rule, WARD, { plain: true });
  step('ask');
  openCase('The ward', [ward]);
  const answer = go('That’s my answer', () => answered(d.value, ward), { disabled: true });
  const d = dial({ id: 'answer', label: 'How likely is it that they have the disease?', onChange: () => { answer.disabled = false; } });
  turn(
    p('lead', 'How likely is it that they have the disease?'),
    d.el,
    h('div', { class: 'row' }, answer, plain('Skip this and test my own rule', () => { slide($('own')); $('own-text').focus({ preventScroll: true }); })));
}

async function answered(guess, ward) {
  const current = started();
  turnEl.querySelectorAll('button, input').forEach((b) => { b.disabled = true; });
  step('watch');
  lookAtWorld();
  await ward.play({ guess });
  if (!current()) return;
  ask(WARD_QUESTION, true);
  const right = Math.abs(guess - 90) <= 5;
  const box = h('textarea', { id: 'first-rule', rows: '2', maxlength: '300', 'aria-label': 'Your rule' });
  box.value = OPENING;
  turn(
    h('h2', { class: 'big' }, right ? h('span', { class: 'right' }, 'Right. ') : 'It’s 90%. ', `9 of the 10 people who test positive have the disease.${right ? ' A quiz would stop here.' : ''}`),
    p('', 'But that’s one ward. What rule gets you to 90%, for any test and any disease? Here’s a common one. Change it if yours is different.'),
    box,
    go('Test this rule', () => submit(box, turnEl)));
}

// ---------------------------------------------------------------- from a sentence to a rule

// Reads what was typed. If it can't, it says what's missing and offers a way on:
// whole rules to somebody starting out, half a rule to somebody rewriting one.
function submit(box, host, { rewrite = false } = {}) {
  const text = box.value.trim().replace(/\s+/g, ' ');
  if (!text) { box.focus(); return; }
  host.querySelector('.unread')?.remove();
  const again = rewrite && now.rule?.storyId;
  const reading = again ? readAgain(text, now.rule) : readSentence(text);
  if (reading?.found) { begin(makeRule(text, reading.found), { rewrite }); return; }
  const why = text.includes('…') ? 'Fill in the gap first.'
    : reading?.denied ? 'That says what it doesn’t mean. What does it mean?'
      : reading?.left ? `I followed the rest, but not what “${reading.left}” is doing there. Can you put it another way?`
        : reading?.why ?? (reading?.about || again ? 'I can’t tell what that claims. A rule I can test commits to something: a number, “probably”, “it doesn’t matter how…”, or “the more…, the less…”.'
          : 'I can’t turn that into a story. I can read rules about tests and detectors, repeated tries, coin flips, streaks, plans with several steps, shared birthdays, small samples, two children, and doors with a prize behind one.');
  const own = plain('Write its story yourself', () => {
    const story = ownStory(text);
    own.replaceWith(story);
    story.querySelector('textarea').focus({ preventScroll: true });
    lookAt(story);
  });
  const offers = again ? shapesFor(now.rule.storyId) : rulesLike(reading?.about);
  const note = h('div', { class: 'unread' }, p('', why),
    offers.length > 0 && h('div', {}, p('small quiet', again ? 'Or finish one of these:' : 'These I can test:'),
      h('ul', { class: 'beliefs' }, offers.map((offer) => h('li', {}, h('button', { type: 'button', onclick: () => {
        box.value = offer;
        grow(box);
        if (!again) { host.requestSubmit ? host.requestSubmit() : submit(box, host, { rewrite }); return; }
        note.remove();
        box.focus();
        box.setSelectionRange(offer.indexOf('…'), offer.indexOf('…') + 1);
      } }, offer))))),
    own);
  // Under the button, so that fixing the sentence and trying again stay together.
  const button = host.querySelector('button.go');
  (button?.closest('.row') ?? button ?? box).after(note);
  lookAt(note);
}

// For a rule nobody here can read: four kinds of step, and what the rule says
// the answer is. The same engine, search and picture do the rest.
function ownStory(text) {
  const box = h('textarea', { class: 'code', rows: '5', spellcheck: 'false', 'aria-label': 'Your story as a program' });
  box.value = 'pick rain chance p\npick umbrella chance 90% if rain else 20%\nkeep umbrella\nask rain';
  const claim = h('input', { class: 'code', spellcheck: 'false', 'aria-label': 'What your rule says the answer is' });
  claim.value = 'equals 90%';
  const problem = p('wrong small');
  problem.hidden = true;
  return h('div', { class: 'own' },
    p('small', 'Four kinds of step: pick, count, keep, ask. A name no step sets, like p here, is a number the search can change. Swap this story for yours.'),
    box, p('small', 'Then what your rule says the answer is: “equals”, “more than”, “less than”, “at least” or “at most” and a number, or “rises with p”, “falls with p”, “same for every p”.'), claim,
    problem, go('Use this story', () => {
      try { begin(tryOnce(ownRule(text, box.value, claim.value))); } catch (e) {
        if (!(e instanceof StoryError)) throw e;
        problem.textContent = e.message;
        problem.hidden = false;
      }
    }));
}

// Puts a rule on the bench. A rewrite of the same story skips straight to the
// search, because the learner has already read and ticked it.
function begin(rule, { rewrite = false, ticked = false } = {}) {
  const arriving = !begun;
  started();
  const same = rewrite && now.rule && printStory(now.rule.story) === printStory(rule.story);
  Object.assign(now, { rule, grid: layOut(rule), result: null, ticked: same || ticked || !rule.story.steps.some((s) => s.kind === 'keep') });
  if (!same && !rewrite) { now.versions = []; drawTrail(); }
  now.frame = frameFrom(rule, now.grid);
  drawClaim();
  drawProgram();
  if (same) { drawStory('done'); setUpWorld(); search(); return; }
  tellStory();
  if (!arriving && (narrow() || claimEl.getBoundingClientRect().top < 0)) toRule();
}

function drawClaim() {
  claimEl.hidden = false;
  const { text } = now.rule;
  fill(claimEl, h('h1', { class: `says${text.length > 95 ? ' long' : ''}` }, text));
}

const typedValues = (rule) => Object.fromEntries(Object.entries(rule.params).filter(([, q]) => q.typed != null).map(([n, q]) => [n, q.typed]));

// ---------------------------------------------------------------- the story, and the tick

function drawStory(mode, known = typedValues(now.rule)) {
  storyEl.hidden = false;
  storyEl.classList.toggle('compact', mode === 'done');
  const lines = storyInWords(now.rule, known);
  fill(storyEl, h('ol', { class: 'steps' }, lines.map((l) => {
    // Lines this app didn't ship with are shown next to the code that will run.
    const code = now.rule.by !== 'built-in' && mode !== 'done' && h('code', {}, l.code);
    if (!l.keep) return h('li', {}, l.text, code);
    const tick = h('input', { type: 'checkbox', checked: now.ticked, onchange: () => {
      now.ticked = tick.checked;
      $('find')?.toggleAttribute('disabled', !ready());
      if (ready() && $('find')) lookAt($('find'));
    } });
    return h('li', { class: 'keep' }, h('label', {}, tick, h('span', {}, l.text)), code);
  })));
}
const ready = () => now.ticked && !now.rule.unsure;

function tellStory() {
  const { rule } = now;
  step('read');
  drawStory('new');
  setUpWorld();
  const open = [...new Set(storyInWords(rule, typedValues(rule)).flatMap((l) => l.open))].filter((n) => rule.params[n].whatever && !claimNames(rule.claim).includes(n));
  const one = now.grid.cells.length > 1 && now.grid.cells.filter((c) => c.inside).length === 1;
  const find = go('Find where it breaks', () => search(), { id: 'find', disabled: !ready() });
  turn(
    rule.unsure && whichStory(rule),
    p('', h('b', {}, `Your rule’s answer: ${one ? claimInWords(rule, typedValues(rule)).replace(/, every time$/, '') : claimInWords(rule, typedValues(rule))}.`), rule.notes.length > 0 && ` ${rule.notes.join(' ')}`),
    open.length > 0 && !claimedWhen(rule, now.grid, now.frame) && p('', `You didn’t say ${unsaid(rule, open)}, so your rule claims it doesn’t matter.`),
    rule.readings.length > 1 && !rule.unsure && whichStory(rule),
    h('div', { class: 'row' }, find, !now.ticked && p('quiet small', 'Read the yellow line and tick it. It’s the step that changes answers.')),
    plain('That’s not what I meant', () => { turn(h('h2', { class: 'lead' }, 'Change the story'), storyEditor(), plain('Back', tellStory)); lookAt(turnEl); }));
}
// "You didn't say how many questions there are", from the label "Number of questions".
const unsaid = (rule, open) => open.map((n) => {
  const { label } = rule.params[n];
  if (rule.by === 'you') return `what ${label} is`;
  return /^How\b/.test(label) ? lower(label) : /^Number of /.test(label) ? `how many ${label.slice(10)} there are` : `the ${lower(label)}`;
}).join(' or ');
const lower = (s) => (/^I\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

// One sentence can mean two stories. When they'd give different answers the
// learner chooses; the app never picks quietly.
function whichStory(rule) {
  const chosen = rule.readings.find((r) => r.id === rule.readingId);
  const line = !rule.unsure && p('small', `${rule.taken ?? 'I took it to mean'}: ${lower(chosen.label)}. `, plain('Change that', () => { line.replaceWith(picker); picker.querySelector('input').focus(); }));
  const picker = readingPicker(rule);
  return line || picker;
}
function readingPicker(rule) {
  return h('fieldset', {}, h('legend', {}, rule.question ?? 'Which story do you mean?'),
    rule.unsure && p('small quiet', 'These give different answers, so I need to know which one you mean.'),
    rule.readings.map((r) => h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'reading', checked: !rule.unsure && r.id === rule.readingId, onchange: () => {
        const next = rule.choose ? rule.choose(r.id) : makeRule(rule.text, { ...rule.found, reading: r.id, unsure: false });
        Object.assign(now, { rule: next, grid: layOut(next) });
        now.frame = frameFrom(next, now.grid);
        drawProgram();
        tellStory();
      } }), h('span', {}, r.label))));
}

function setUpWorld() {
  clearCase();
  if (now.grid.cells.length > 1) {
    const cells = now.grid.cells;
    const preview = { grid: now.grid, frame: now.frame };
    for (const c of cells) { c.inside = c.i >= now.frame.i[0] && c.i <= now.frame.i[1] && c.j >= now.frame.j[0] && c.j <= now.frame.j[1]; c.world ??= undefined; }
    map.draw(now.rule, { ...preview });
    map.buttons.forEach((b) => b.classList.remove('empty'));
    const n = cells.filter((c) => c.inside).length;
    map.count.textContent = n === 1 ? 'Your rule makes a claim about this one case.' : `Your rule makes a claim about each of these ${n} cases.`;
  } else {
    const scene = new Scene(now.rule, now.grid.cells[0].values);
    openCase(cap(count(scene.crowd.size, now.rule.run.one, now.rule.run.many)), [scene]);
  }
}

// ---------------------------------------------------------------- the search

async function search() {
  const { rule, grid } = now;
  const current = started();
  step('watch');
  turn(p('lead', grid.cells.length > 1 ? `Running the story in all ${grid.cells.length} cases…` : 'Running the story…'));
  lookAtWorld();
  await painted();
  if (!current()) return;
  if (grid.cells.length > 1) await map.sweep((c) => solve(rule, c));
  if (!current()) return;
  now.result = examine(rule, now.frame, grid);
  record();
  if (now.result.inside) found(now.result.inside); else holds();
}

function found(b) {
  if (now.grid.cells.length > 1) { map.refresh(now.result); map.point(b.cells); }
  if (b.cells.length === 2) comparePair(b); else predict(b.cells[0]);
}

const kept = () => now.rule.story.steps.findLast((s) => s.kind === 'keep');

function predict(cell) {
  const { rule, grid } = now;
  const single = grid.cells.length === 1;
  const scene = new Scene(rule, cell.values);
  const where = sentence(caseInWords(rule, cell.values));
  openCase(where || cap(count(scene.crowd.size, rule.run.one, rule.run.many)), [scene], single ? null : cell);
  drawStory('done', cell.values);
  const says = claimAt(rule, cell.values);
  const at = Math.round(cell.verdict.says.toNumber() * 100);
  const w = writer(rule, cell.values);
  const d = dial({ id: 'guess', label: cap(rule.ask.question), start: at, flag: { at, text: 'your rule' } });
  const show = go(kept() ? 'Run it and count' : 'Count them', () => reveal(scene, cell, d.value));
  turn(
    !single && p('lead', 'Found one that breaks it.', h('span', { class: 'where' }, ` ${where}.`)),
    p('', `Picture ${count(scene.crowd.size, rule.run.one, rule.run.many)}. ${kept() ? `${w.step(kept()).text} ` : ''}${cap(rule.ask.question)} Your rule says ${says}. Do you still?`),
    d.el, show);
}

async function reveal(scene, cell, guess) {
  const current = started();
  turnEl.querySelectorAll('button, input').forEach((b) => { b.disabled = true; });
  lookAtWorld();
  await scene.play({ guess });
  if (!current()) return;
  const { rule, grid } = now;
  const moved = Math.abs(guess - Math.round(cell.verdict.says.toNumber() * 100)) > 4;
  const closer = moved && Math.abs(guess / 100 - cell.world.toNumber()) < cell.verdict.gap.toNumber();
  turn(
    p('lead', outcome(rule, scene.crowd), ' ', h('span', { class: 'wrong' }, `That’s ${percent(cell.world)}, not ${claimAt(rule, cell.values)}.`)),
    closer && p('', `You said ${guess}%, so you didn’t trust your own rule here. Good instinct.`),
    p('quiet small', exactly(cell.world)),
    grid.cells.length > 1 ? go(now.result.claimed === 1 ? 'Show me the cases around it' : 'Is that one odd case? Show me all of them', () => everyCase(cell)) : go(neighbours(rule, cell.values).length ? 'What would make it right?' : 'What now?', () => { oneChange(cell.values); respond(); }));
}

// A claim that two cases are alike is tested by running both.
function comparePair(b) {
  const { rule } = now;
  const scenes = b.cells.map((c) => new Scene(rule, c.values, { small: true }));
  openCase(sentence(b.cells.map((c) => caseInWords(rule, c.values).join(', '))), scenes, b.cells[0]);
  const claims = { same: 'should give the same answer', rises: 'should not give the same answer: the second should be higher', falls: 'should not give the same answer: the second should be lower', changes: 'should give different answers' }[rule.claim.kind];
  const only = caseDifference(rule, b.cells);
  turn(p('lead', `Found two that break it. ${only}`), p('', `By your rule, these ${claims}.`), go('Run both and count', async () => {
    const current = started();
    turnEl.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    lookAtWorld();
    await Promise.all(scenes.map((s) => s.play()));
    if (!current()) return;
    const [a, c] = scenes;
    const same = a.answer.equals(c.answer);
    turn(p('lead', same ? `It’s ${a.percent} both times. ` : `It’s ${a.percent} in the first and ${c.percent} in the second. `, h('span', { class: 'wrong' }, same ? 'It doesn’t move at all.' : rule.claim.kind === 'same' ? 'Not the same.' : 'It goes the other way.')),
      p('quiet small', same ? exactly(a.answer) : 'Both worked out exactly, from every way it can go.'),
      now.grid.cells.length > 2 ? go('Show me every case', () => everyCase(b.cells[0])) : go('What now?', respond));
  }));
}
// "1 in 2 people have the disease, against 1 in 10."
const caseDifference = (rule, cells) => {
  const [a, b] = cells.map((c) => c.values);
  const name = Object.keys(a).find((n) => !a[n].equals(b[n]));
  return `${cap(caseInWords(rule, { [name]: a[name] })[0])}, against ${tick(rule.params[name], b[name])}.`;
};

// ---------------------------------------------------------------- every case

async function everyCase(from) {
  const current = started();
  const { rule, result } = now;
  drawStory('done');
  turn(p('lead', 'Every case, one by one…'));
  await closeCase();
  if (!current()) return;
  map.refresh(result);
  map.count.textContent = '';
  await map.colour(from);
  if (!current()) return;
  map.count.textContent = `Press any case to see its ${rule.run.many}.`;
  whatNow(from);
}

function whatNow(from) {
  const { rule, result, grid } = now;
  const broken = result.claimed - result.holding;
  const some = result.holding > 0;
  const anchor = grid.cells.find((c) => c.verdict?.anchor);
  const pair = some && !isPairClaim(rule.claim) && pairToCompare(from);
  turn(
    p('lead', anchor ? `Measured ${caseInWords(rule, anchor.values).join(', ')}, it’s ${percent(anchor.world)}. ${broken === 1 ? 'One' : broken} of the other ${result.claimed - 1} cases ${broken === 1 ? 'gives' : 'give'} a different answer.`
      : some ? `Your rule holds in ${result.holding} of the ${result.claimed} cases it covers, and breaks in ${broken}.` : result.claimed === 1 ? 'It breaks in the one case it covers.' : `It breaks in all ${result.claimed}.`),
    pair && p('', 'It isn’t a silly rule: there are cases where it’s right. What do the blue ones have in common?'),
    pair && plain('Put a blue one next to a red one', () => sideBySide(pair, from)),
    choices());
}

// Two cases that differ in one number, one where the rule holds and one where
// it breaks, for anyone who can't see what the blue ones share.
function pairToCompare(from) {
  const cells = now.grid.cells.filter((c) => c.world && c.inside);
  const one = (a, b) => (a.i === b.i) !== (a.j === b.j);
  const best = (breaks) => cells.filter((c) => c.verdict.holds)
    .flatMap((a) => breaks.filter((b) => !b.verdict.holds && one(a, b)).map((b) => [a, b]))
    .sort((x, y) => x[0].moved + x[1].moved - y[0].moved - y[1].moved || x[0].rank + x[1].rank - y[0].rank - y[1].rank)[0];
  return (from && best([from])) ?? best(cells) ?? null;
}
async function sideBySide(pair, from) {
  const current = started();
  const { rule } = now;
  const scenes = pair.map((c) => new Scene(rule, c.values, { small: true }));
  openCase(caseDifference(rule, pair), scenes, pair[1]);
  Picture.sameScale(scenes.map((s) => s.picture));
  turn(p('lead', caseDifference(rule, pair)));
  lookAtWorld();
  await Promise.all(scenes.map((s) => s.play()));
  if (!current()) return;
  turn(p('lead where', `${scenes.map((s) => outcome(rule, s.crowd)).join(' ')}`), p('', 'What stayed the same, and what changed?'),
    go('Back to the map', async () => {
      const back = started();
      await closeCase();
      if (back()) whatNow(from);
    }));
}

// Looking into any cell, at any time after the map is filled in.
function peek(cell) {
  const { rule } = now;
  const scene = new Scene(rule, cell.values);
  openCase(`${sentence(caseInWords(rule, cell.values))}.`, [scene], cell);
  const back = h('button', { class: 'go', type: 'button', onclick: async () => { await closeCase(); map.buttons[now.grid.cells.indexOf(cell)]?.focus({ preventScroll: true }); } }, 'Back to the map');
  crowdHost.append(h('div', {}, back));
  lookAtWorld();
  scene.picture.fit();
  scene.play();
  back.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- three honest answers to a counterexample

const canNarrow = () => now.grid.cells.length > 1 && !now.rule.when && now.result?.claimed !== 1;

function respond() { turn(choices()); }

function choices() {
  const body = h('div', { class: 'move' });
  const options = [
    canNarrow() && ['Claim less', () => { map.letMove(true); return narrowing(); }, true],
    ['Change the rule', () => rewriting()],
    ['The story’s wrong', () => storyEditor()],
  ].filter(Boolean);
  const buttons = options.map(([name, open, onMap]) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: async (e) => {
    const current = started();
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
    if (now.grid.cells.length > 1) await closeCase();
    if (!current()) return;
    map.letMove(false);
    fill(body, open());
    turnEl.classList.add('chosen');
    const box = body.querySelector('textarea');
    if (box) { grow(box); box.focus({ preventScroll: true }); }
    if (onMap && narrow()) settle(); else lookAt(body);
  } }, name));
  return h('div', { class: 'move' }, h('h2', { class: 'lead' }, 'What do you want to do about it?'), h('div', { class: 'moves' }, buttons), body);
}

function narrowing() {
  now.status = h('div', { class: 'move' });
  now.hint = p('', 'Pull in the edges of the frame until it only covers cases you still believe.');
  tellFrame();
  return [now.hint, now.status];
}
function claimLess(frame) {
  now.frame = frame;
  now.result = examine(now.rule, frame, now.grid);
  map.refresh(now.result);
  tellFrame();
}
function tellFrame() {
  const { result } = now;
  const broken = result.claimed - result.holding;
  map.point(result.outside && !broken ? result.outside.cells.filter((c) => !c.inside) : [], 'next');
  now.hint.hidden = false;
  if (broken) { fill(now.status, p('', h('b', {}, result.claimed === 1 ? 'The one case you still claim breaks.' : `You still claim ${count(result.claimed, 'case')}. ${broken === 1 ? 'One of them breaks' : `${broken} of them break`}.`))); return; }
  const whole = result.claimed === result.everywhere;
  now.hint.hidden = narrow() && !whole; // done with, and the button needs its place
  fill(now.status, p('', h('b', {}, whole ? 'It holds in every case.' : result.claimed === 1 ? 'The one case you still claim holds.' : `All ${result.claimed} cases you still claim hold.`)), !whole && go('That’s my rule now', () => { record(); holds({ narrowed: true }); }));
}

function rewriting() {
  const box = h('textarea', { rows: '2', maxlength: '300', 'aria-label': 'Your new rule' });
  box.value = now.rule.text;
  const host = h('div', { class: 'move' }, box, h('div', { class: 'row' }, go('Test this rule', () => submit(box, host, { rewrite: true }))));
  return host;
}

function storyEditor() {
  const box = h('textarea', { class: 'code', rows: String(now.rule.story.steps.length + 1), spellcheck: 'false', 'aria-label': 'The story as a program' });
  box.value = printStory(now.rule.story);
  const problem = p('wrong small');
  problem.hidden = true;
  return h('div', { class: 'move' },
    p('', 'This is the whole program behind your story: pick, count, keep, ask. Change a line and the English and the answers change with it.'),
    box, problem, go('Use this story', () => {
      try {
        begin(tryOnce(withProgram(now.rule, box.value)));
      } catch (e) {
        if (!(e instanceof StoryError)) throw e;
        problem.textContent = e.message;
        problem.hidden = false;
      }
    }));
}

// ---------------------------------------------------------------- when nothing breaks it

async function holds({ narrowed = false } = {}) {
  const current = started();
  const { rule, result, grid } = now;
  const single = grid.cells.length === 1;
  map.letMove(false);
  if (single) {
    const scene = new Scene(rule, grid.cells[0].values);
    openCase(cap(count(scene.crowd.size, rule.run.one, rule.run.many)), [scene]);
    await scene.play();
    if (!current()) return;
  } else {
    await closeCase();
    if (!current()) return;
    if (!map.filled) { map.refresh(result); await map.colour(); }
    if (!current()) return;
    map.count.textContent = `Press any case to see its ${rule.run.many}.`;
  }
  const out = result.outside;
  if (out) map.point(out.cells.filter((c) => !c.inside), 'next');
  const all = result.claimed === result.everywhere;
  const how = result.exact ? ' Not just roughly: exactly.' : '';
  const say = single ? `It holds. ${outcome(rule, new Scene(rule, grid.cells[0].values).crowd)}`
    : result.claimed === 1 ? `It’s right, for one case.${how}`
      : `It holds in ${all ? 'all' : 'the'} ${result.claimed} cases ${all ? 'here' : 'you claim'}.${how}`;
  const thin = { changes: 'Nothing can break it, because it doesn’t say which way or by how much. Can you say more?', rises: 'It gives a direction. Can you make it give a number?', falls: 'It gives a direction. Can you make it give a number?' }[rule.claim.kind];
  const best = grid.cells.filter((c) => c.inside).sort((a, b) => a.moved - b.moved || a.rank - b.rank)[0];
  turn(
    p('lead', say),
    result.claimed === 1 && !single && p('', 'But an answer is one case, and a rule covers them all. What’s the rule behind it?'),
    thin && p('', thin),
    out && nextDoor(out),
    !out && all && !single && !thin && p('', 'I have nothing left on this map to break it with.'),
    changesFrom(rule, best.values, !out && !rule.counts),
    h('div', { class: 'row' },
      hasLast(rule) && now.versions.length > 1 && (all ? go : plain)('One last question', lastQuestion),
      (single || !all || thin) && (all && !thin ? plain : go)(narrowed || out ? 'Change the rule' : 'Try to say more', () => { turn(h('h2', { class: 'lead' }, 'Your next version'), rewriting()); turnEl.querySelector('textarea').focus({ preventScroll: true }); }),
      plain('Pick another rule', () => slide($('own')))));
}

// The nearest case that was left out. This is the point of the whole thing: a
// rule can be made safe by claiming less, and this shows what that cost.
function nextDoor(out) {
  const { rule } = now;
  const c = out.cells.find((x) => !x.inside) ?? out.cells[0];
  const line = isPairClaim(rule.claim)
    ? `The nearest case you left out: ${caseInWords(rule, c.values).join(', ')}. There it’s ${percent(c.world)}.`
    : `The nearest case you left out: ${caseInWords(rule, c.values).join(', and ')}. There it’s ${percent(c.world)}, and your rule would say ${claimAt(rule, c.values)}.`;
  return h('div', { class: 'move' }, p('', line), h('div', { class: 'row' }, plain('Look at that case', () => peek(c))));
}

// Stories one change away: where the rule breaks, or where it would be right.
function neighbours(rule, values) {
  const edits = tryEdits(rule, values).filter((e) => rule.edits[e.id] !== null).map((e) => ({ ...e, label: rule.edits[e.id] ?? describeEdit(rule, e) }));
  const others = rule.readings.filter((r) => r.id !== rule.readingId).map((r) => ({ label: r.label, found: { reading: r.id, unsure: false } }));
  if (rule.found?.edit) others.push({ label: rule.label, found: { edit: undefined } }); // and the story it was changed from
  const readings = now.grid.cells.length > 1 || rule.choose ? [] : others.map(({ label, found }) => {
    const other = makeRule(rule.text, { ...rule.found, ...found });
    const [cell] = examine(other).grid.cells;
    return { label, world: cell.world, verdict: cell.verdict, story: other.story, rule: other };
  });
  return [...readings, ...edits];
}
function describeEdit(rule, e) {
  const w = writer(rule);
  if (e.kind === 'drop') return `${cap(w.noun(e.step))} can be the same as ${w.noun(e.about)}`;
  if (e.kind === 'lowest') return `${cap(w.noun(e.step))} is always the lowest one allowed`;
  return `The same thing happens twice, separately: ${w.yes(e.step)}`;
}
function changesFrom(rule, values, wanted = true) {
  const list = wanted ? neighbours(rule, values) : [];
  if (!list.length) return null;
  return h('div', {}, h('h3', { class: 'lead' }, 'Change one thing in the story'),
    h('div', { class: 'changes' }, list.map((e) => h('div', { class: 'change' },
      h('span', { class: `chip ${e.verdict.holds ? 'holds' : 'breaks'}`, style: e.verdict.holds ? {} : gapStyle(e.verdict.gap) }, percent(e.world)),
      h('span', {}, `${e.label}. `, h('b', {}, e.verdict.holds ? 'Your rule is right here.' : 'Your rule breaks here.')),
      plain('Look', () => lookInto(e, values))))));
}
function oneChange(values) {
  const list = changesFrom(now.rule, values);
  if (list) setTimeout(() => turnEl.prepend(list), 0);
}
function lookInto(e, values) {
  const scene = new Scene(e.rule ?? now.rule, values, { story: e.story });
  openCase(`${e.label}.`, [scene], null);
  lookAtWorld();
  if (now.grid.cells.length > 1) crowdHost.append(h('div', {}, h('button', { class: 'go', type: 'button', onclick: closeCase }, 'Back to the map')));
  scene.picture.fit();
  scene.play();
}

// ---------------------------------------------------------------- one last question

// The same structure in a place it hasn't been seen. The first question was one
// the wrong rule gets right; this is one it gets badly wrong.
const LAST = {
  essay: {
    title: 'The school', prev: '1/20',
    text: 'A school’s AI detector is right 90% of the time, for students who used AI and for students who didn’t. 1 student in 20 used AI. One student gets flagged.',
    question: 'How likely is it that they used AI?', others: (n) => `The other ${n} wrote it themselves.`,
  },
  factory: {
    title: 'The factory', prev: '1/20',
    text: 'A factory’s alarm is right 90% of the time, for faulty parts and for good ones. 1 part in 20 is faulty. The alarm goes off.',
    question: 'How likely is it that the part is faulty?', others: (n) => `The other ${n} were good.`,
  },
};
const hasLast = (rule) => ['test', 'twice'].includes(rule.storyId) || rule.storyId in DETECTORS;

function lastQuestion() {
  const place = now.rule.storyId === 'essay' ? 'factory' : 'essay', last = LAST[place];
  const rule = makeRule('', { story: place, claim: 'equals right', typed: {} });
  const values = { prev: F(last.prev), right: F('90%') };
  const scene = new Scene(rule, values, { plain: true });
  map.letMove(false);
  step('ask', true);
  openCase(last.title, [scene]);
  ask(last.text);
  const button = go('That’s my answer', async () => {
    const current = started();
    const guess = d.value;
    turnEl.querySelectorAll('button, input').forEach((b) => { b.disabled = true; });
    step('watch');
    lookAtWorld();
    await scene.play({ guess });
    if (!current()) return;
    const real = scene.answer.toNumber() * 100;
    turn(
      h('h2', { class: 'big' }, `It’s ${scene.percent}. ${outcome(rule, scene.crowd)} ${last.others(scene.crowd.kept - scene.crowd.yes)}`),
      p('lead', Math.abs(guess - real) <= 10 ? `You said ${guess}%. Your new rule works somewhere you’ve never tried it.` : `You said ${guess}%.`),
      p('', ...yourRulesHere(values)),
      h('div', { class: 'row' }, go('Test another rule', () => slide($('own'))), now.versions.length > 0 && plain('See how my idea changed', () => slide($('trail')))));
  }, { disabled: true });
  const d = dial({ id: 'last', label: last.question, onChange: () => { button.disabled = false; } });
  turn(p('lead', last.question), d.el, button);
  toRule();
}

// What the learner's own first and latest rules would have said about it. Both
// are run on the new case, not looked up.
function yourRulesHere(values) {
  const first = now.versions[0]?.rule, latest = now.rule;
  const speaks = (rule) => rule && !isPairClaim(rule.claim) && claimNames(rule.claim).every((n) => n in values);
  const cell = now.grid.cells.find((c) => Object.entries(c.values).every(([n, v]) => values[n]?.equals(v)));
  const out = [];
  if (speaks(first) && first.storyId !== 'twice') out.push(`Your first rule would have said ${claimAt(first, values)}. `);
  if (latest === first || latest.storyId === 'twice' || !cell) return out;
  if (!cell.inside) out.push('Your latest rule doesn’t cover this case. That’s honest, and it leaves you without an answer.');
  else if (!speaks(latest)) out.push('Your latest rule gives a direction, not a number.');
  else out.push(cell.verdict.holds ? `Your latest says ${claimAt(latest, values)}, and it’s right.` : `Your latest says ${claimAt(latest, values)}, so there’s still something to find.`);
  return out;
}

// ---------------------------------------------------------------- the trail of versions

function record() {
  const { rule, result, grid } = now;
  const when = claimedWhen(rule, grid, now.frame);
  const b = result.inside ?? result.outside;
  const at = b && sentence(b.cells.map((c) => caseInWords(rule, c.values).join(', ')));
  const values = b?.cells.map((c) => percent(c.world)).join(' and ');
  const line = result.inside
    ? grid.cells.length === 1 ? `Broke: it’s ${values}, not ${claimAt(rule, grid.cells[0].values)}.`
      : result.claimed === 1 ? `Broke in the one case it covers: ${lower(at)} (${values}).`
        : `Broke in ${result.claimed - result.holding} of ${result.claimed} cases. Simplest one: ${lower(at)} (${values}).`
    : `Holds in ${result.claimed === 1 ? 'the one case it covers' : `all ${result.claimed} cases it covers`}.${result.outside ? ` Next door: ${lower(at)} (${values}).` : ''}`;
  now.versions.push({ rule, text: rule.text, when: when && `only when ${when}`, line, picture: thumbnail(result) });
  drawTrail();
}
function drawTrail() {
  const el = $('trail');
  el.hidden = now.versions.length === 0;
  if (el.hidden) return;
  const copy = plain('Copy it as text', async () => {
    const text = now.versions.map((v, i) => `${i + 1}. ${v.text}${v.when ? ` (${v.when})` : ''}\n   ${v.line}`).join('\n');
    copy.textContent = await put(text);
  });
  // Opens the page on this rule, ready to be tested. Handy for a class.
  const link = !FRAMED && plain('Copy a link to the first rule', async () => {
    link.textContent = await put(`${location.origin}${location.pathname}?rule=${encodeURIComponent(now.versions[0].text)}`);
  });
  fill(el, h('h2', {}, 'How your idea changed'),
    h('ol', {}, now.versions.map((v) => h('li', {}, v.picture, h('div', {}, h('p', { class: 'says' }, v.text), v.when && h('p', { class: 'small' }, h('b', {}, cap(v.when))), h('p', { class: 'small quiet' }, v.line))))),
    h('div', { class: 'row' }, copy, link));
}
const put = async (text) => { try { await navigator.clipboard.writeText(text); return 'Copied'; } catch { return 'Copying isn’t allowed here'; } };

function drawProgram() {
  $('program').textContent = printStory(now.rule?.story ?? makeRule(OPENING, readSentence(OPENING).found).story);
}

// ---------------------------------------------------------------- the shelf

function shelf() {
  const box = $('own-text');
  $('own-form').addEventListener('submit', (e) => { e.preventDefault(); start(box.value, box, $('own-form')); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('own-form').requestSubmit(); } });
  fill($('beliefs'), SHELF.map((text) => h('li', {}, h('button', { type: 'button', onclick: () => start(text, null, null) }, text))));
}
function start(text, box, host) {
  if (box) {
    const before = now.rule;
    submit(box, host);
    if (now.rule === before) return;
    box.value = '';
  } else begin(makeRule(text, readSentence(text).found));
  toRule();
}

drawProgram();
shelf();
$('class-link').hidden = FRAMED;
// ?rule=... opens the page on a rule somebody chose, instead of the question.
const sent = new URLSearchParams(location.search).get('rule')?.trim().slice(0, 300);
const reading = sent && readSentence(sent);
if (reading?.found) begin(makeRule(sent, reading.found));
else {
  question();
  if (sent) { $('own-text').value = sent; submit($('own-text'), $('own-form')); slide($('own')); }
}
