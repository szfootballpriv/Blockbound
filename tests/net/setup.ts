import { build } from 'vite';

/** The network tests use the built server: its chunk workers, and for some the whole process. */
export default async function setup(): Promise<void> { await build({ configFile: 'vite.server.config.ts', logLevel: 'error' }); }
