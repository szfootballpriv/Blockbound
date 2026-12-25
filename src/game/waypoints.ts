/** A place somebody wants to find again. */
export interface Waypoint {
  /** Above 0: one's own. Below 0: one shared with everybody of the world. */
  id: number;
  name: string;
  x: number; y: number; z: number;
  dimension: string;
  /** Index into WAYPOINT_COLOURS. */
  colour: number;
  /** Not drawn in the world. */
  hidden?: boolean;
  /** Where its owner died last. There is one of these at most, and it moves. */
  death?: boolean;
  /** Who shared it, and whether this player may change it. */
  by?: string;
  mine?: boolean;
}
/** What is stored with a player: theirs, and which of the shared ones they do not want to see. */
export interface SavedWaypoints { list: Waypoint[]; off?: number[] }
/** One shared with everybody, as the world keeps it. */
export interface SharedWaypoint extends Waypoint { owner: string }

export const WAYPOINT_COLOURS: readonly (readonly [name: string, colour: string])[] = [
  ['Red', '#ff4b40'], ['Orange', '#ff9a2e'], ['Yellow', '#ffe14a'], ['Green', '#5ee04e'], ['Cyan', '#3fe0d8'], ['Blue', '#4f8dff'], ['Purple', '#b66bff'], ['Pink', '#ff7ac4'], ['White', '#f4f4f4'],
];
/** A player's own, and those all share. */
export const WAYPOINTS_MAX = 100, SHARED_MAX = 60, WAYPOINT_NAME_MAX = 32;

/** How far off, in few letters. */
export const farText = (d: number): string => (d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(d < 10_000 ? 1 : 0)} km`);
