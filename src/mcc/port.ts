import type { Ask, MccView, RecordsAnswer, StatsAnswer } from './view';

/** The way to the minigames, whether they run on this device or on a server elsewhere. */
export interface MccPort {
  readonly online: boolean;
  view: MccView | null;
  /** Say something to one's side (on a server elsewhere the chat sees to it). */
  said?(text: string): void;
  /** Why not, or null when it is done. */
  ask(a: Ask): Promise<string | null>;
  stats(who?: string): Promise<StatsAnswer>;
  records(game: string, map: string): Promise<RecordsAnswer>;
}
