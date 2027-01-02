/**
 * What each key and mouse button does, and the player's own choice of them
 * (vanilla Options > Controls > Key Binds). A key is named by where it is on
 * the keyboard (KeyboardEvent.code), a mouse button 'Mouse0' and up, and ''
 * is no key at all.
 */
export const BINDS = [
  { id: 'jump', name: 'Jump', group: 'Movement', key: 'Space' },
  { id: 'sneak', name: 'Sneak', group: 'Movement', key: 'ShiftLeft', also: 'ShiftRight' },
  { id: 'sprint', name: 'Sprint', group: 'Movement', key: 'ControlLeft', also: 'ControlRight' },
  { id: 'left', name: 'Strafe Left', group: 'Movement', key: 'KeyA' },
  { id: 'right', name: 'Strafe Right', group: 'Movement', key: 'KeyD' },
  { id: 'back', name: 'Walk Backwards', group: 'Movement', key: 'KeyS' },
  { id: 'forward', name: 'Walk Forwards', group: 'Movement', key: 'KeyW' },
  { id: 'flyDown', name: 'Fly Down', group: 'Movement', key: 'KeyC' },
  { id: 'attack', name: 'Attack/Destroy', group: 'Gameplay', key: 'Mouse0' },
  { id: 'pick', name: 'Pick Block', group: 'Gameplay', key: 'Mouse1' },
  { id: 'use', name: 'Use Item/Place Block', group: 'Gameplay', key: 'Mouse2' },
  { id: 'drop', name: 'Drop Selected Item', group: 'Inventory', key: 'KeyQ' },
  { id: 'hotbar1', name: 'Hotbar Slot 1', group: 'Inventory', key: 'Digit1' },
  { id: 'hotbar2', name: 'Hotbar Slot 2', group: 'Inventory', key: 'Digit2' },
  { id: 'hotbar3', name: 'Hotbar Slot 3', group: 'Inventory', key: 'Digit3' },
  { id: 'hotbar4', name: 'Hotbar Slot 4', group: 'Inventory', key: 'Digit4' },
  { id: 'hotbar5', name: 'Hotbar Slot 5', group: 'Inventory', key: 'Digit5' },
  { id: 'hotbar6', name: 'Hotbar Slot 6', group: 'Inventory', key: 'Digit6' },
  { id: 'hotbar7', name: 'Hotbar Slot 7', group: 'Inventory', key: 'Digit7' },
  { id: 'hotbar8', name: 'Hotbar Slot 8', group: 'Inventory', key: 'Digit8' },
  { id: 'hotbar9', name: 'Hotbar Slot 9', group: 'Inventory', key: 'Digit9' },
  { id: 'inventory', name: 'Open/Close Inventory', group: 'Inventory', key: 'KeyE' },
  { id: 'swapHands', name: 'Swap Item With Offhand', group: 'Inventory', key: 'KeyF' },
  // (Held, with the key of a hotbar slot.)
  { id: 'saveHotbar', name: 'Save Hotbar Activator', group: 'Creative Mode', key: 'KeyC', held: true },
  { id: 'loadHotbar', name: 'Load Hotbar Activator', group: 'Creative Mode', key: 'KeyX', held: true },
  { id: 'chat', name: 'Open Chat', group: 'Multiplayer', key: 'KeyT', also: 'Enter' },
  { id: 'command', name: 'Open Command', group: 'Multiplayer', key: 'Slash' },
  { id: 'players', name: 'List Players', group: 'Multiplayer', key: 'Tab' },
  { id: 'waypoints', name: 'Waypoints', group: 'Miscellaneous', key: 'KeyB' },
  { id: 'hunt', name: 'Parkour Tag: I Hunt', group: 'Miscellaneous', key: 'KeyH' },
  { id: 'clip', name: 'Save Clip', group: 'Miscellaneous', key: 'KeyK' },
  { id: 'perspective', name: 'Toggle Perspective', group: 'Miscellaneous', key: 'F5' },
  { id: 'hideHud', name: 'Hide HUD', group: 'Miscellaneous', key: 'F1' },
  { id: 'screenshot', name: 'Take Screenshot', group: 'Miscellaneous', key: 'F2' },
  { id: 'fullscreen', name: 'Toggle Fullscreen', group: 'Miscellaneous', key: 'F11' },
  { id: 'debug', name: 'Debug Info', group: 'Miscellaneous', key: 'F3' },
] as const satisfies readonly { id: string; name: string; group: string; key: string; also?: string; held?: true }[];

export type BindId = (typeof BINDS)[number]['id'];
/** Only what the player has changed: action -> key. */
export type Keys = Partial<Record<BindId, string>>;

const DEFAULTS = Object.fromEntries(BINDS.map((b) => [b.id, b.key])) as Record<BindId, string>;
const CODE = /^(?:[A-Z][A-Za-z0-9]{0,30}|Mouse\d{1,2}|)$/;

/** Stored choices, with whatever is not one left out. */
export function readKeys(v: unknown): Keys {
  const out: Keys = {};
  if (v && typeof v === 'object') for (const b of BINDS) { const k = (v as Record<string, unknown>)[b.id]; if (typeof k === 'string' && CODE.test(k) && k !== 'Escape' && k !== b.key) out[b.id] = k; }
  return out;
}

export const keyOf = (keys: Keys, id: BindId): string => keys[id] ?? DEFAULTS[id];
export const isChanged = (keys: Keys, id: BindId): boolean => keyOf(keys, id) !== DEFAULTS[id];

/** The keys with one of them set, or back to what it was with null. */
export function withKey(keys: Keys, id: BindId, code: string | null): Keys {
  const out = { ...keys };
  if (code === null || code === DEFAULTS[id]) delete out[id]; else out[id] = code;
  return out;
}

/** The other actions on the same key as this one. */
export function clashes(keys: Keys, id: BindId): BindId[] {
  const k = keyOf(keys, id), held = (b: (typeof BINDS)[number]) => 'held' in b;
  if (!k || BINDS.some((b) => b.id === id && held(b))) return [];
  return BINDS.filter((b) => b.id !== id && !held(b) && keyOf(keys, b.id) === k).map((b) => b.id);
}

/**
 * Every key with what it does. The second Shift, the second Ctrl and Enter do
 * what the first ones do for as long as those are where they always were and
 * nothing else wants the key.
 */
export function keyMap(keys: Keys): Map<string, BindId[]> {
  const map = new Map<string, BindId[]>();
  const add = (k: string, id: BindId) => { const l = map.get(k); if (l) l.push(id); else map.set(k, [id]); };
  for (const b of BINDS) { const k = keyOf(keys, b.id); if (k) add(k, b.id); }
  const taken = new Set(map.keys());
  for (const b of BINDS) if ('also' in b && !isChanged(keys, b.id) && !taken.has(b.also)) add(b.also, b.id);
  return map;
}

const NAMES: Record<string, string> = {
  '': 'Not Bound', Mouse0: 'Left Button', Mouse1: 'Middle Button', Mouse2: 'Right Button',
  ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Control', ControlRight: 'Right Control', AltLeft: 'Left Alt', AltRight: 'Right Alt', MetaLeft: 'Left Command', MetaRight: 'Right Command',
  ArrowUp: 'Up Arrow', ArrowDown: 'Down Arrow', ArrowLeft: 'Left Arrow', ArrowRight: 'Right Arrow', PageUp: 'Page Up', PageDown: 'Page Down', CapsLock: 'Caps Lock', ContextMenu: 'Menu',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<',
  NumpadAdd: 'Keypad +', NumpadSubtract: 'Keypad -', NumpadMultiply: 'Keypad *', NumpadDivide: 'Keypad /', NumpadDecimal: 'Keypad .', NumpadEnter: 'Keypad Enter', NumLock: 'Num Lock', ScrollLock: 'Scroll Lock', PrintScreen: 'Print Screen',
};

/** What is printed on the keys of this keyboard, where the browser tells (on a French one KeyW says Z). */
let printed: { get(code: string): string | undefined } | null = null;
export async function readLayout(): Promise<void> {
  const kb = (globalThis.navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } } | undefined)?.keyboard;
  try { printed = (await kb?.getLayoutMap?.()) ?? null; } catch { /* the names of an American one then */ }
}

export function keyName(code: string): string {
  if (code === 'Space') return 'Space';
  if (code.startsWith('Mouse') && !NAMES[code]) return `Button ${Number(code.slice(5)) + 1}`;
  if (/^(Key[A-Z]|Digit\d|Minus|Equal|Bracket|Backslash|Semicolon|Quote|Backquote|Comma|Period|Slash|Intl)/.test(code)) {
    const p = printed?.get(code);
    if (p?.trim()) return p.toUpperCase();
  }
  return NAMES[code] ?? (code.startsWith('Key') ? code.slice(3) : code.startsWith('Digit') ? code.slice(5) : code.startsWith('Numpad') ? `Keypad ${code.slice(6)}` : code);
}
