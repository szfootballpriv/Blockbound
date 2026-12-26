/** What a shulker and its shots know of themselves (see shulker.ts). */
/** What a shut lid adds to its armor. */
export const SHUT_ARMOR = 20;
export const LIFTS = 200;

export interface Shell { face: number; peek: number; /** Ticks to the next shot; and for how long it looks out yet. */ wait: number; look: number }
export interface Bullet { owner: number; target: string; dir: number; steps: number; dx: number; dy: number; dz: number }
export const newShell = (): Shell => ({ face: 0, peek: 0, wait: 0, look: 0 });
