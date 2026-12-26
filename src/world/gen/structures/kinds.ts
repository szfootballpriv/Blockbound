import type { Kind } from './index';
import { CAMPS } from './camps';
import { TRIALS } from './trials';
import { CITIES } from './city';
import { DEPTHS } from './depths';
import { MONUMENTS } from './monument';
import { RAIDERS } from './raiders';
import { SEAS } from './seas';
import { STRONGHOLDS } from './stronghold';
import { VILLAGES } from './village';
import { TEMPLES } from './temples';

/** All kinds, those that go first where two would meet at the top. */
export const KINDS: Kind[] = [...STRONGHOLDS, ...CITIES, ...MONUMENTS, ...VILLAGES, ...RAIDERS, ...TEMPLES, ...SEAS, ...TRIALS, ...DEPTHS, ...CAMPS];
