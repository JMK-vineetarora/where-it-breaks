import { h } from './dom.js';

// One control for every "how likely?" in the app. Without a starting value it
// stays blank until it is touched, so nobody is nudged towards 50%.
export function dial({ id, label, start = null, flag = null, onChange = () => {} }) {
  const out = h('output', { for: id }, start === null ? '?' : `${start}%`);
  const input = h('input', { type: 'range', id, min: '0', max: '100', step: '1', 'aria-label': label });
  input.value = start ?? 50;
  input.style.setProperty('--at', `${input.value}%`);
  const el = h('div', { class: 'dial' },
    h('div', { class: 'track' }, input, flag && h('span', { class: 'flag', style: { left: `calc(${flag.at}% + ${14 - flag.at * 0.28}px)` } }, flag.text)), out);
  let touched = start !== null;
  const touch = () => {
    touched = true;
    out.textContent = `${input.value}%`;
    input.style.setProperty('--at', `${input.value}%`);
    onChange(Number(input.value));
  };
  input.addEventListener('input', touch);
  input.addEventListener('pointerup', touch);
  return { el, input, get value() { return touched ? Number(input.value) : null; } };
}
