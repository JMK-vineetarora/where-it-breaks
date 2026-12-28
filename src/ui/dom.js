// A tiny element builder. Text always goes in as text, never as markup, so a
// sentence somebody typed can't become part of the page's code.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export const fill = (el, ...children) => { el.replaceChildren(...children.flat(Infinity).filter(Boolean)); return el; };
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));

// How strongly a broken cell is coloured, and the ink that reads on it.
export function gapStyle(gap) {
  const t = Math.min(1, gap.toNumber() / 0.7);
  return { '--gap': `${Math.round(t * 100)}%`, '--cell-ink': t > 0.6 ? 'var(--break-hi-ink)' : 'var(--break-lo-ink)' };
}
