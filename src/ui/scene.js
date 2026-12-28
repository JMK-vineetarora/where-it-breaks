// One case, opened up: the crowd, a caption that keeps pace with it, and a bar
// that sets the count against what the rule said.

import { run, printExpr } from '../language.js';
import { crowd, percent } from '../crowd.js';
import { writer, claimAt } from '../words.js';
import { isPairClaim, saysAt } from '../claims.js';
import { h, wait } from './dom.js';
import { Picture } from './picture.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// "1 of the 11 is", "9 of the 18 are".
const ONE_OF = { are: 'is', 'aren’t': 'isn’t', have: 'has', use: 'uses', win: 'wins', get: 'gets', 'don’t': 'doesn’t' };
const agree = (n, phrase) => (n === 1 ? phrase.replace(/^\S+/, (verb) => ONE_OF[verb] ?? verb) : phrase);

// "9 of the 18 have the disease." or "Switching wins in 20 of the 30 games."
export function outcome(rule, c) {
  const { run: r, ask } = rule;
  const about = c.exact ? '' : 'about ';
  return cap(r.who
    ? `${about}${c.yes.toLocaleString('en')} of the ${c.kept.toLocaleString('en')} ${agree(c.yes, ask.yes)}.`
    : `${ask.yes} ${r.prep ?? 'in'} ${about}${c.yes.toLocaleString('en')} of the ${c.kept.toLocaleString('en')} ${r.many}.`);
}
export const exactly = (answer) => (answer.d < 5000n ? `Exactly ${answer}, counting every way it can go.` : 'Worked out exactly, from every way it can go.');

export class Scene {
  // `plain` leaves the rule out of it, for a question asked before there is one.
  constructor(rule, values, { story = rule.story, small = false, plain = false } = {}) {
    this.plain = plain;
    this.rule = rule;
    this.values = values;
    this.marks = Boolean(rule.mark) && story.steps.some((s) => s.name === rule.mark);
    this.result = run(story, values, this.marks ? rule.mark : null);
    this.crowd = crowd(this.result);
    this.keep = story.steps.findLast((s) => s.kind === 'keep') ?? null;
    this.words = writer(rule, values);
    this.picture = new Picture({ figures: Boolean(rule.run.who) && !rule.run.things });
    this.caption = h('p', { class: 'caption', 'aria-live': 'polite' });
    this.measure = h('div', { class: 'measure' });
    this.el = h('div', { class: 'scene' }, this.picture.el, this.caption, this.measure);
    this.small = small;
  }

  say(text) { this.caption.textContent = text; }

  open(title = '') {
    const { crowd: c, rule } = this;
    this.picture.load(c, { marks: this.marks, keeps: Boolean(this.keep) });
    const many = rule.run.many;
    if (this.marks) {
      this.picture.jump('mark');
      this.say(`${c.exact ? '' : 'About '}${c.marked.toLocaleString('en')} of these ${c.size.toLocaleString('en')} ${many} ${this.words.yes(rule.mark)}.`);
    } else {
      const all = `${c.size.toLocaleString('en')} ${many}`;
      this.say(all === title ? '' : `${all}.`);
    }
  }

  // Plays the story's steps in order. Each caption is the step it shows.
  async play({ guess = null } = {}) {
    const { crowd: c, rule, picture } = this;
    if (this.keep) {
      const flag = this.keep.cond.op === 'name' ? this.words.yes(this.keep.cond.name) : this.keep.cond.op === 'not' ? this.words.no(this.keep.cond.a.name) : null;
      const what = this.words.condition(this.keep.cond);
      const n = c.kept.toLocaleString('en');
      this.say(rule.run.who
        ? `${n} ${flag ?? what.replace(/^(?:who|that|they) /, '')}.`
        : `${cap(what)} in ${c.kept === c.size ? `all ${n}` : `${n} of ${c.size.toLocaleString('en')}`} ${rule.run.many}.`);
      await picture.play('test');
      await wait(650);
      if (c.kept < c.size) {
        this.say(`Keep only those ${n}.`);
        await picture.play('keep');
        await wait(350);
      } else await picture.play('keep');
    }
    if (!this.marks) await picture.play('ask');
    await picture.play('gather');
    this.finish({ guess });
  }

  finish({ guess = null } = {}) {
    this.picture.running?.();
    if (this.picture.seats) this.picture.jump('gather'); else this.picture.phase = 'gather';
    this.say(outcome(this.rule, this.crowd));
    this.showBar(guess);
  }

  showBar(guess) {
    const { crowd: c, rule, plain } = this;
    const no = c.kept - c.yes, share = c.yes / c.kept;
    // The bar wears the same fill as the figures it counts.
    const yesDark = !this.marks || c.groups.some((g) => g.kept && g.yes && g.marked);
    const line = plain || isPairClaim(rule.claim) ? null : saysAt(rule.claim, this.values).toNumber();
    const part = (n, text, dark, of, from) => {
      const count = n.toLocaleString('en');
      const says = of > 0.3 ? (rule.run.who || !text ? `${count} ${agree(n, text)}` : `${cap(text)}: ${count}`) : of > 0.06 ? count : '';
      const place = `${of > 0.3 ? '' : ' tight'}${line > from && line - from < of / 2 ? ' right' : ''}`;
      return h('div', { class: `${dark ? 'dark' : ''}${place}`, style: { 'flex-grow': String(n), 'flex-basis': '0' }, 'data-count': count }, says && h('span', {}, says));
    };
    const marks = [];
    if (plain && guess !== null) marks.push(h('div', { class: `mark${guess > 55 ? ' flip' : ''}`, style: { left: `${guess}%` } }, h('span', {}, `your answer: ${guess}%`)));
    if (!plain && !isPairClaim(rule.claim)) {
      const at = saysAt(rule.claim, this.values).toNumber();
      marks.push(h('div', { class: `mark${at > 0.55 ? ' flip' : ''}`, style: { left: `${at * 100}%` } }, h('span', {}, `your rule: ${claimAt(rule, this.values)}`)));
      if (guess !== null && Math.abs(guess / 100 - at) > 0.03) marks.push(h('div', { class: `mark mine${guess > 55 ? ' flip' : ''}`, style: { left: `${guess}%` } }, h('span', {}, `your guess: ${guess}%`)));
    }
    this.measure.replaceChildren(h('div', { class: 'bar' }, c.yes ? part(c.yes, this.small ? '' : rule.ask.yes, yesDark, share, 0) : '', no ? part(no, this.small ? '' : rule.ask.no, !yesDark, 1 - share, share) : ''), ...marks);
    this.measure.classList.add('on');
    // Words that don't fit give way to the number alone.
    for (const box of this.measure.querySelectorAll('.bar > div')) if (box.firstChild && box.scrollWidth > box.clientWidth) box.firstChild.textContent = box.dataset.count;
  }

  get answer() { return this.result.answer; }
  get percent() { return percent(this.result.answer); }
  key() { return printExpr(this.rule.story.ask); }
}
