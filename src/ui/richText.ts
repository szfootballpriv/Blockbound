import type { Rich, Run } from '../commands/rich';
import { esc } from './Menus';

const COLOUR = /^#[0-9a-fA-F]{6}$/;
function style(r: Run): string {
  const lines = [r.u ? 'underline' : '', r.x ? 'line-through' : ''].filter(Boolean).join(' ');
  // (Its shadow is a quarter as bright as the letters: vanilla.)
  const c = r.c && COLOUR.test(r.c) ? r.c : null, dark = c && `#${[1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) >> 2).toString(16).padStart(2, '0')).join('')}`;
  return `${c ? `color:${c};text-shadow:var(--px) var(--px) 0 ${dark};` : ''}${r.b ? 'font-weight:bold;' : ''}${r.i ? 'font-style:italic;' : ''}${lines ? `text-decoration:${lines};` : ''}`;
}
/** Text with colours as HTML. What can be clicked says so in `data-fill` and `data-run`. */
export const richHtml = (t: Rich): string => t.map((r) => {
  const s = style(r), more = `${s ? ` style="${s}"` : ''}${r.tip ? ` title="${esc(r.tip)}"` : ''}${r.fill !== undefined ? ` data-fill="${esc(r.fill)}"` : ''}${r.run !== undefined ? ` data-run="${esc(r.run)}"` : ''}${r.page !== undefined ? ` data-page="${r.page | 0}"` : ''}${r.k ? ' class="garbled"' : ''}`, text = esc(r.s).replace(/\n/g, '<br>');
  return more ? `<span${more}>${text}</span>` : text;
}).join('');
