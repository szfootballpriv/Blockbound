import type { Kind } from './index';
import { DEPTHS } from './depths';
import { MONUMENTS } from './monument';
import { RAIDERS } from './raiders';
import { SEAS } from './seas';
import { TEMPLES } from './temples';

/** All kinds, those that go first where two would meet at the top. */
export const KINDS: Kind[] = [...MONUMENTS, ...RAIDERS, ...TEMPLES, ...SEAS, ...DEPTHS];
