// The crowd. Each figure is one run of the story, and the figures move through
// the story's own steps: mark, test, keep only, gather, count.

import { h, calm } from './dom.js';

const EASE = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i], t))).join(' ')})`;

// The same shuffle every time, so a case always looks the same.
function shuffled(n, seed = 7) {
  const order = Array.from({ length: n }, (_, i) => i);
  let s = seed;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export class Picture {
  constructor({ figures = true, name = 'runs' } = {}) {
    this.figures = figures;
    this.canvas = h('canvas', { 'aria-hidden': 'true' });
    this.probes = Object.fromEntries(['ink', 'world', 'paper', 'soft', 'yellow'].map((c) => [c, h('i', { hidden: true, style: { color: `var(--${c})` } })]));
    this.el = h('div', { class: 'stage' }, this.canvas, Object.values(this.probes));
    this.people = [];
    this.phase = 'crowd';
    this.sweep = null;
    this.seen = new ResizeObserver(() => this.fit());
    this.seen.observe(this.el);
    this.name = name;
    this.most = [76, 76]; // the largest a figure may be, in the crowd and once gathered
  }

  // Draws several crowds with figures of one size, so they can be compared.
  static sameScale(pictures) {
    const least = (of) => Math.min(...pictures.map((p) => p[of]?.size ?? 76));
    const most = [least('seats'), least('blocks')];
    for (const p of pictures) { p.most = most; p.fit(); }
  }

  load(crowd, { marks, keeps }) {
    Object.assign(this, { crowd, marks, keeps });
    const seats = shuffled(crowd.size);
    this.people = crowd.groups.flatMap((g) => Array.from({ length: g.count }, () => ({ marked: g.marked, kept: g.kept, yes: g.yes })));
    this.people.forEach((p, i) => { p.seat = seats[i]; });
    // Yes first, so the count reads from the left like the bar below it.
    let a = 0, b = 0;
    for (const p of this.people) if (p.kept) p.place = p.yes ? a++ : b++;
    this.phases = ['crowd', marks && 'mark', keeps && 'test', keeps && 'keep', !marks && 'ask', 'gather'].filter(Boolean);
    this.phase = 'crowd';
    this.fit();
  }

  fit() {
    const { width: W, height: H } = this.el.getBoundingClientRect();
    if (!W || !H || !this.people.length) return;
    const ratio = Math.min(devicePixelRatio || 1, 2.5);
    this.W = W; this.H = H;
    this.canvas.width = Math.round(W * ratio);
    this.canvas.height = Math.round(H * ratio);
    this.pen = this.canvas.getContext('2d');
    this.pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.seats = this.seating(this.people.length);
    this.blocks = this.gathering(this.crowd.yes, this.crowd.kept - this.crowd.yes);
    if (!this.running) this.jump(this.phase);
  }

  // The grid that fills the space best: big figures, full rows, and among equals
  // the one shaped most like the space it's in.
  seating(n) {
    const shape = this.W / this.H, [most] = this.most;
    let best = null;
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c);
      const size = Math.min(this.W / c, this.H / r, most) * (n % c ? 0.86 : 1);
      const score = size - Math.abs(Math.log(c / r / shape)) * 2;
      if (!best || score > best.score) best = { c, r, score };
    }
    const size = Math.min(this.W / best.c, this.H / best.r, most);
    const x0 = (this.W - best.c * size) / 2, y0 = (this.H - best.r * size) / 2;
    return { size, at: (i) => ({ x: x0 + ((i % best.c) + 0.5) * size, y: y0 + (Math.floor(i / best.c) + 0.5) * size }) };
  }

  gathering(yes, no) {
    const gap = yes && no ? 0.9 : 0;
    let best = null;
    for (let r = 1; r <= Math.max(yes, no, 1); r++) {
      const cy = Math.ceil(yes / r), cn = Math.ceil(no / r);
      const size = Math.min(this.H / r, this.W / (cy + cn + gap), this.most[1]);
      const ragged = (cy ? (cy - (yes % cy || cy)) / cy : 0) + (cn ? (cn - (no % cn || cn)) / cn : 0);
      const score = size - ragged * 6 - Math.abs(Math.log((cy + cn + gap) / r / (this.W / this.H))) * 2;
      if (!best || score > best.score) best = { r, cy, cn, size, score };
    }
    const { cy, cn, size } = best;
    const rows = Math.max(cy ? Math.ceil(yes / cy) : 0, cn ? Math.ceil(no / cn) : 0);
    const x0 = (this.W - (cy + cn + gap) * size) / 2, y0 = (this.H - rows * size) / 2;
    const at = (left, cols) => (i) => ({ x: left + ((i % cols) + 0.5) * size, y: y0 + (Math.floor(i / cols) + 0.5) * size });
    return { size, yes: at(x0, cy), no: at(x0 + (cy + gap) * size, cn) };
  }

  look(p, phase) {
    const step = this.phases.indexOf(phase);
    const past = (name) => this.phases.includes(name) && step >= this.phases.indexOf(name);
    const seat = this.seats.at(p.seat);
    const on = this.marks ? past('mark') && p.marked : past('ask') && p.kept && p.yes;
    const look = { ...seat, s: this.seats.size, a: 1, glow: past('test') && p.kept ? 1 : 0, on: on ? 1 : 0 };
    if (!p.kept && past('keep')) Object.assign(look, { a: past('gather') ? 0 : 0.13, s: look.s * 0.6 });
    if (p.kept && past('gather')) Object.assign(look, this.blocks[p.yes ? 'yes' : 'no'](p.place), { s: this.blocks.size });
    return look;
  }

  jump(phase) {
    this.phase = phase;
    for (const p of this.people) p.now = this.look(p, phase);
    this.draw();
  }

  play(phase) {
    this.phase = phase;
    if (calm() || !this.seats) { this.jump(phase); return Promise.resolve(); }
    const sweeps = phase === 'test' || phase === 'ask';
    const each = { mark: 350, test: 200, ask: 200, keep: 520, gather: 760, crowd: 300 }[phase];
    let end = 0;
    for (const p of this.people) {
      p.from = p.now ?? this.look(p, 'crowd');
      p.to = this.look(p, phase);
      p.wait = sweeps ? (p.from.x / this.W) * 1050 : phase === 'gather' ? (p.seat % 9) * 14 : 0;
      end = Math.max(end, p.wait + each);
    }
    this.running?.();
    return new Promise((resolve) => {
      let alive = true;
      this.running = () => { alive = false; this.running = null; };
      const start = performance.now();
      const frame = () => {
        if (!alive || !this.el.isConnected) return resolve();
        const t = performance.now() - start;
        for (const p of this.people) {
          const k = EASE(Math.min(1, Math.max(0, (t - p.wait) / each)));
          p.now = Object.fromEntries(Object.keys(p.to).map((key) => [key, mix(p.from[key], p.to[key], k)]));
        }
        this.sweep = sweeps && t < 1050 ? (t / 1050) * this.W : null;
        this.draw();
        if (t < end) return requestAnimationFrame(frame);
        this.running = null;
        this.sweep = null;
        this.jump(phase);
        resolve();
      };
      requestAnimationFrame(frame);
    });
  }

  draw() {
    const g = this.pen, ratio = this.canvas.width / this.W;
    if (!g || !this.el.isConnected) return;
    const colour = Object.fromEntries(Object.entries(this.probes).map(([k, el]) => {
      const c = getComputedStyle(el).color.match(/[\d.]+/g).slice(0, 3).map(Number);
      return [k, c];
    }));
    const black = [0, 0, 0], white = [255, 255, 255];
    g.clearRect(0, 0, this.W, this.H);
    for (const p of [...this.people].sort((a, b) => a.kept - b.kept)) {
      const { x, y, s, a, glow, on } = p.now;
      if (a < 0.01) continue;
      g.globalAlpha = a;
      if (glow > 0.01) {
        g.globalAlpha = a * glow;
        g.fillStyle = blend(colour.yellow, colour.yellow, 0);
        const r = s * 0.48;
        g.fillRect(x - r, y - r, 2 * r, 2 * r);
        g.globalAlpha = a;
      }
      // On yellow, figures are always black and white, in either theme.
      const dark = colour.ink.map((v, i) => mix(v, black[i], glow)), light = colour.world.map((v, i) => mix(v === undefined ? 0 : mix(v, colour.paper[i], 0.8), white[i], glow));
      const rim = colour.soft.map((v, i) => mix(v, black[i], glow * 0.7));
      g.fillStyle = blend(light, dark, on);
      g.strokeStyle = blend(rim, dark, on);
      g.lineWidth = s > 26 ? 1.6 : 1.1;
      g.beginPath();
      if (s < (ratio > 1.5 ? 13 : 17)) g.arc(x, y, s * 0.33, 0, 7);
      else if (this.figures) {
        g.arc(x, y - s * 0.21, s * 0.15, 0, 7);
        g.moveTo(x - s * 0.26, y + s * 0.38);
        g.lineTo(x - s * 0.26, y + s * 0.2);
        g.bezierCurveTo(x - s * 0.26, y - s * 0.05, x + s * 0.26, y - s * 0.05, x + s * 0.26, y + s * 0.2);
        g.lineTo(x + s * 0.26, y + s * 0.38);
        g.closePath();
      } else g.rect(x - s * 0.31, y - s * 0.31, s * 0.62, s * 0.62);
      g.fill();
      g.stroke();
    }
    g.globalAlpha = 1;
    if (this.sweep !== null) {
      g.fillStyle = blend(colour.ink, colour.ink, 0);
      g.fillRect(this.sweep - 1, 0, 2, this.H);
    }
  }
}
