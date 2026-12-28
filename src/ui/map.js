// The map of a rule. Every cell is one case the rule speaks about; the frame
// around them is what the learner claims. Dragging an edge of the frame claims
// less, and the verdict follows as it moves.

import { percent } from '../crowd.js';
import { tick, caseInWords, claimAt } from '../words.js';
import { isPairClaim } from '../claims.js';
import { h, fill, wait, calm, gapStyle } from './dom.js';

const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

export class RuleMap {
  constructor({ onPick, onFrame }) {
    this.onPick = onPick;
    this.onFrame = onFrame;
    this.el = h('div', { class: 'map' });
    // Rules about a single case never draw a map, but the rest of the page may
    // still ask this one to stand down.
    this.buttons = [];
    this.frame = h('div', { hidden: true });
  }

  draw(rule, result) {
    this.rule = rule;
    this.result = result;
    const { grid } = result;
    const { x, y } = grid;
    this.filled = false;
    this.buttons = grid.cells.map((c, k) => h('button', {
      class: 'cell', type: 'button', disabled: true, tabIndex: k ? -1 : 0, 'aria-label': `${caseInWords(rule, c.values).join(', ')}. Not run yet.`,
      onclick: () => this.onPick(c), onkeydown: (e) => this.walk(e, c),
    }, h('i')));
    this.frame = h('div', { class: 'frame' });
    this.cells = h('div', { class: 'cells' }, this.buttons, this.frame);
    const head = (axis) => axis && rule.params[axis.name];
    const label = (v) => {
      const [, small, big] = /^(.* in) (.+)$/.exec(tick(head(x), v)) ?? [null, '', tick(head(x), v)];
      return h('span', {}, small, h('b', {}, big));
    };
    this.count = h('p', { class: 'count' });
    this.legend = h('div', { class: 'key' });
    fill(this.el,
      h('div', { class: `plot${x && !y ? ' tall' : ''}`, style: { '--cols': grid.columns, '--rows': grid.rows } },
        x && h('div', { class: 'x' }, head(x).label),
        x && h('div', { class: 'cols', 'aria-hidden': 'true' }, x.steps.map(label)),
        y && h('div', { class: 'y' }, lower(head(y).label)),
        h('div', { class: 'rows', 'aria-hidden': 'true' }, y ? y.steps.map((v) => h('span', {}, tick(head(y), v))) : h('span')),
        this.cells),
      this.legend, this.count);
    this.moving = false;
    this.refresh(result);
    this.el.classList.remove('filled', 'moving');
  }

  refresh(result) {
    this.result = result;
    const { grid, frame } = result;
    grid.cells.forEach((c, k) => {
      const b = this.buttons[k];
      b.classList.toggle('out', !c.inside);
      b.classList.toggle('empty', !c.world);
      if (this.filled) this.paint(c, b);
    });
    // A rule with its own condition ("rarer than the test's mistakes") isn't a
    // rectangle, so it is shown by fading what it leaves out.
    this.frame.hidden = Boolean(this.rule.when) || grid.cells.length < 2;
    for (const [k, v] of Object.entries({ '--l': frame.i[0], '--t': frame.j[0], '--w': frame.i[1] - frame.i[0] + 1, '--h': frame.j[1] - frame.j[0] + 1 })) this.frame.style.setProperty(k, v);
    if (this.moving) this.labelEdges();
  }

  paint(c, b) {
    if (!c.world) return;
    const { rule } = this;
    b.classList.toggle('holds', c.verdict.holds);
    b.classList.toggle('breaks', !c.verdict.holds);
    const number = percent(c.world).replace('%', '').replace('>99.9', '≈100').replace('<0.1', '≈0');
    if (this.result.grid.y) b.firstChild.textContent = number;
    else {
      const line = this.lineAt(c);
      fill(b.firstChild, h('b', {}, number), line !== null && h('u', { style: { '--r': `${line * 100}%` } }));
      const v = Math.max(1.5, c.world.toNumber() * 100);
      b.style.setProperty('--v', `${v}%`);
      // Lift the number clear of the rule's line when the two would touch.
      if (line !== null && line * 100 > v - 1 && line * 100 < v + 11) b.style.setProperty('--n', `${line * 100}%`);
      b.classList.toggle('high', c.world.toNumber() > 0.86);
    }
    if (!c.verdict.holds) for (const [k, v] of Object.entries(gapStyle(c.verdict.gap))) b.style.setProperty(k, v);
    const says = isPairClaim(rule.claim) ? '' : ` Your rule says ${claimAt(rule, c.values)}.`;
    b.setAttribute('aria-label', `${caseInWords(rule, c.values).join(', ')}.${says} The answer is ${number}%. ${c.verdict.holds ? 'Holds' : 'Breaks'}.`);
    b.disabled = false;
  }

  // Where the rule's own number sits, if it names one. "The same everywhere"
  // is measured against one case, so its line is that case's answer.
  lineAt(c) {
    const { claim } = this.rule;
    if (!isPairClaim(claim)) return c.verdict.says.toNumber();
    return claim.kind === 'same' ? this.result.grid.cells.find((o) => o.verdict?.anchor && o.j === c.j)?.world.toNumber() ?? null : null;
  }

  // The search doing its work: each case is run as the sweep reaches it.
  async sweep(check) {
    const { buttons } = this, { cells } = this.result.grid, step = Math.max(1, Math.round(buttons.length / 45));
    for (let k = 0; k < buttons.length && this.buttons === buttons; k++) {
      check(cells[k]);
      buttons[k].classList.add('checked');
      if (k % step === 0) await wait(24);
    }
  }

  // Colours the cells in, starting from the case just looked at.
  async colour(from = null) {
    this.filled = true;
    this.el.classList.add('filled');
    const { grid } = this.result, { buttons } = this;
    const far = (c) => (from ? Math.hypot(c.i - from.i, c.j - from.j) : c.i + c.j);
    const order = grid.cells.map((c, k) => [far(c), c, buttons[k]]).sort((a, b) => a[0] - b[0]);
    fill(this.legend,
      h('span', {}, h('i'), 'your rule holds'), h('span', {}, h('i', { class: 'b' }), 'it breaks'),
      !grid.y && !['rises', 'falls', 'changes'].includes(this.rule.claim.kind) && h('span', {}, h('u'), 'what your rule says'),
      h('span', { class: 'quiet' }, 'numbers are the real answer, in %'));
    let last = 0;
    for (const [d, c, b] of order) {
      if (!calm() && d > last) { await wait((d - last) * 55); last = d; }
      if (this.buttons !== buttons) return; // another rule has been drawn since
      this.paint(c, b);
    }
  }

  point(cells, kind = 'found') {
    this.buttons.forEach((b) => b.classList.remove('found', 'next'));
    for (const c of cells) this.buttons[this.result.grid.cells.indexOf(c)]?.classList.add(kind);
  }

  boxOf(c, host) {
    const a = this.buttons[this.result.grid.cells.indexOf(c)]?.getBoundingClientRect(), b = host.getBoundingClientRect();
    return a?.width ? { top: a.top - b.top, left: a.left - b.left, right: b.right - a.right, bottom: b.bottom - a.bottom } : null;
  }

  walk(e, c) {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!move) return;
    const to = this.result.grid.cells.findIndex((o) => o.i === c.i + move[0] && o.j === c.j + move[1]);
    if (to < 0) return;
    e.preventDefault();
    this.buttons.forEach((b, k) => { b.tabIndex = k === to ? 0 : -1; });
    this.buttons[to].focus();
  }

  // ---------------------------------------------------------------- the frame

  letMove(on) {
    this.moving = on;
    this.el.classList.toggle('moving', on);
    fill(this.frame);
    if (!on || this.frame.hidden) return;
    const { grid } = this.result;
    this.edges = [];
    const edge = (side, axis, end) => {
      const el = h('button', { class: `edge ${side}`, type: 'button', role: 'slider', 'aria-label': `${side} edge of what you claim` });
      const move = (to) => {
        const f = structuredClone(this.result.frame), last = (axis === 'i' ? grid.columns : grid.rows) - 1;
        f[axis][end] = end ? Math.max(f[axis][0], Math.min(last, to)) : Math.min(f[axis][1], Math.max(0, to));
        if (f[axis][end] !== this.result.frame[axis][end]) this.onFrame(f);
      };
      el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); e.preventDefault(); el.focus({ preventScroll: true }); });
      el.addEventListener('pointermove', (e) => {
        if (!el.hasPointerCapture(e.pointerId)) return;
        const box = this.cells.getBoundingClientRect();
        const at = axis === 'i' ? ((e.clientX - box.left) / box.width) * grid.columns : ((e.clientY - box.top) / box.height) * grid.rows;
        move(Math.round(at) - end);
      });
      el.addEventListener('keydown', (e) => {
        const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
        if (by) { e.preventDefault(); move(this.result.frame[axis][end] + by); }
      });
      this.edges.push({ el, axis, end });
      return el;
    };
    fill(this.frame, grid.columns > 1 && [edge('left', 'i', 0), edge('right', 'i', 1)], grid.rows > 1 && [edge('top', 'j', 0), edge('bottom', 'j', 1)]);
    this.labelEdges();
  }
  labelEdges() {
    const { grid, frame } = this.result;
    for (const { el, axis, end } of this.edges ?? []) {
      const a = axis === 'i' ? grid.x : grid.y;
      el.setAttribute('aria-valuemin', 0);
      el.setAttribute('aria-valuemax', a.steps.length - 1);
      el.setAttribute('aria-valuenow', frame[axis][end]);
      el.setAttribute('aria-valuetext', `${this.rule.params[a.name].label}: ${tick(this.rule.params[a.name], a.steps[frame[axis][end]])}`);
    }
  }
}

// The little map kept next to each version of a rule.
export function thumbnail(result) {
  const { grid } = result;
  if (grid.cells.length < 2) return h('div', { class: 'mini', style: { '--cols': 1, width: '30px' } }, h('i', { class: result.holding ? '' : 'b' }));
  return h('div', { class: 'mini', style: { '--cols': grid.columns }, 'aria-hidden': 'true' },
    grid.cells.map((c) => h('i', { class: `${c.verdict?.holds ? '' : 'b'}${c.inside ? '' : ' o'}` })));
}
