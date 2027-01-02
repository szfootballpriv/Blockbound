import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

// Use a preinstalled Chromium when present (CI containers); otherwise Playwright's own.
const executablePath = process.env.CHROMIUM_PATH ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);

// A second copy of the game can be tested on a port of its own.
const url = `http://localhost:${process.env.PORT ?? 4173}`;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: url,
    trace: 'off',
    actionTimeout: 15_000,
    launchOptions: { executablePath, args: ['--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'npm run build && npm run preview',
    url,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', testMatch: /(desktop|backdrop|ownThings|comforts|buddies|view|mace|waypoints|explore|onlineExplore|redstone|onlineRedstone|stage2|stage3|core|mobs|hardcore|armor|playthrough|layout|atlas|animals|mounts|water|bees|monsters|villagers|crowd|farm|pvp|pvpTeams|shieldTraining|drills|crossbow|magic|online|onlineJoin|onlineLine|onlineBlow|onlineFeel|update|onlineLobby|onlineTalk|onlinePortals|leaving|skins|onlineSkins|onlineLooks|dimensions|portals|nether|netherMobs|onlineNether|theEnd|onlineEnd|structures|onlineStructures|stage85|onlineStage85|stage86|onlineStage86|stage12|onlineStage12|keybinds|audio|asked|clips|clipSound|fullbright|onlineLifesteal|recipes|mcc|mccTag|mccSky|mccWarrior|mccRace|mccSurvival|mccHole|mccTalk|mccPad|onlineMcc|onlineSky|onlineWarrior|onlineRace|onlineSurvival|onlineHole)\.spec\.ts/, use: { viewport: { width: 1280, height: 720 } } },
    {
      name: 'mobile',
      testMatch: /(mobile|backdrop|ownThings|noZoom|stage12|buddies|skins|crowd|portals|nether|netherMobs|theEnd|structures|stage85|audio|asked|recipes|waypoints|explore|mcc|mccTag|mccSky|mccWarrior|mccRace|mccSurvival|mccHole|mccTalk)\.spec\.ts/,
      use: { ...devices['Pixel 7 landscape'], launchOptions: { executablePath, args: ['--enable-unsafe-swiftshader'] } },
    },
  ],
});
