/** The lengths of clip to choose from, in seconds; 0 records nothing. */
export const CLIP_LENGTHS = [0, 16, 30, 60, 180, 300] as const;
export const clipName = (s: number): string => (s === 0 ? 'OFF' : s < 60 ? `${s} Seconds` : s === 60 ? '1 Minute' : `${s / 60} Minutes`);
