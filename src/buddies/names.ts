/** How many companions may come along. */
export const MOST_BUDDIES = 3;
export const NAME_LENGTH = 16;
export const USUAL_NAMES = ['Max', 'Leo', 'Zoe'];
/** A name somebody can be called by: plain, short, and nobody else's. */
export function tidyName(name: string, others: readonly string[] = [], fallback = USUAL_NAMES[0]): string {
  const n = name.replace(/[^\p{L}\p{N}_ -]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH).trim() || fallback, low = others.map((o) => o.toLowerCase());
  for (let k = 1; ; k++) { const t = k === 1 ? n : `${n.slice(0, NAME_LENGTH - 2)} ${k}`; if (!low.includes(t.toLowerCase())) return t; }
}
/** What the menu does with them. */
export interface BotActions { hardcore: boolean; names(): string[]; add(name: string): void; remove(name: string): void; rename(from: string, to: string): string | null }
