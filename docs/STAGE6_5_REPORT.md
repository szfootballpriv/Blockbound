# Stage 6.5 report — Advanced Combat & Equipment

Everything ran in this repository's own test setup: headless Chromium with
software rendering on a cloud Linux container with four processor cores. **No
real graphics card, phone, tablet or Apple mouse was used**, and no person fought
the bot in these tests: scripted players and other bots did.

## 1. What Stage 6 had, and was kept

Checked first, by tests, and left alone where right: melee (attack strength,
critical, sprint and sweeping hits, reach, line of sight), armor and its wear,
the bow, the offhand, cobwebs, arenas, matches and resets, the bot's senses,
fairness limits and four levels, the kit editor and the result screens. Crossbows
use the same arrows, damage, shield and hand code as the bow; nothing was
written twice.

## 2. New

- **Crossbow:** craftable (and its tripwire hook), in creative, and sold by the
  fletcher as in Java. Hold to draw for 1.25 seconds, let go, and it stays loaded: in
  the hotbar, in a chest, on the ground, after a reload, after death. Click to
  shoot. The picture shows the string coming back in the hand, in the hotbar and
  on other players; the tooltip names what is loaded.
- **Snowballs:** from shoveling snow, stacks of 16, thrown by hand, crafted back
  into snow blocks.
- **PvP kit:** crossbow on or off, snowballs (none, 8, 16), and a sixth preset,
  Crossbow.
- **Asked for on the way:**
  - *Scroll wheel* slider under Mouse & Touch, from off to 300%. It also fixes the
    cause of the Apple mouse trouble: every scroll event used to move one slot,
    and those mice send dozens for one stroke, then keep coasting.
  - *Textures:* the sword and crossbow looked thin. All 25 tools and swords, the
    bow, crossbow and arrow now have full shapes with a dark rim, as Java's have,
    and so do ingots, gems, coal, raw metals, shears, flint and steel, stick,
    feather and string. All drawn for this game; the other tiles are unchanged.
  - *Armor:* icons and worn armor redrawn in Java's proportions: open helmets with a
    nose guard, chestplates with shoulder straps, an open collar and a rounded hem,
    short sleeves, higher boots that point outward in their icon, chainmail one
    sees through. Zombies and skeletons wear the same. Plates of arms and chest
    no longer flicker through each other.
  - *Fullscreen* option and F11, remembered between visits. Where a browser does
    not allow it (iPhones), the button says so.

## 3. Corrected against the newest Java version

| Was | Now |
| --- | --- |
| Eggs pushed players | Only snowballs do; a raised shield stops the push |
| A shield judged an arrow by its direction of flight | By where it strikes, as in Java |
| A shield made its blocking sound on hits it did not stop | Only when it stops one |
| A critical arrow's bonus could give 12 damage | At most 11 |
| Broken snow dropped itself | It drops snowballs, with a shovel |
| The bow was drawn mirrored, pointing back at its holder | It points forward |

Already right, and now covered by tests: the shield's 90 degrees to either side,
its quarter-second delay, its wear (1 plus the damage, from 3 damage up) and the
5 seconds an axe puts it out of use.

## 4. Crossbow tests

24 unit tests, 17 on kits and the bot, and browser tests with real key presses,
clicks and touches. All passed.

- Crafted at a table; loads after 25 ticks and not after 24; takes one arrow; needs
  none in creative.
- Letting go early keeps the arrow. Switching items stops the loading.
- Damage 7 to 11, bolt speed 3.15 blocks a tick, 465 uses and then it breaks.
- Armor reduces its damage; a shield stops it.
- Stays loaded through dropping, death, saving and reloading.
- On a phone: hold the item button to load, tap to shoot.

## 5. Shields and projectiles

19 unit tests and an arena browser test, all passed.

- Blows and bolts are stopped from the front and not from behind, tested on both
  sides of the limit.
- Bolts glance off a shield, wear it, and can be picked up.
- An axe disables a shield; bolts do not.
- Snowballs push players and mobs and hurt none of them.
- Eggs break on players without pushing, and still hatch one time in eight.

## 6. The bot

It loads its crossbow at a distance or out of sight, keeps it loaded, and takes it
out for one shot when the moment is right. It throws snowballs to knock its rival
off the approach or back while it flees, sidesteps shots it can see coming, minds
drops, lava and fire behind it, and sneaks while it loads or waits with nobody in
sight. Its health, damage, speed and reach are the player's, and it learns of a missile only in view and after its
reaction time.

Each habit was measured by letting a level fight itself, one side without it:

| Habit | Result |
| --- | --- |
| Minding its footing | 114–83 over 240 rounds with everything in the kit; even without hazards about |
| Sidestepping | A third to half fewer hits from 24 blocks and more; none at 21 or less, where there is no time. No effect on who wins |
| Snowballs | No measurable effect on who wins (30–28, 50–50) |
| Hiding behind cover | 232–248 over 480 rounds: no gain, so it was **removed** |

Levels still rank as they should. Crossbow kit, 9 rounds a pairing: 0–9, 0–9, 1–8.
Everything, unfinished rounds not counted: 0–6, 0–6, 1–5.

## 7. Tests on desktop and mobile

| Check | Result |
| --- | --- |
| Type check and production build | clean |
| Unit tests | 874 of 874 passed (Stage 6 had 798) |
| Browser tests, full run of all stages: 76 on a desktop size, 16 on a phone size | 91 of 92 passed, 1 failed |
| Rerun after the last change to textures and armor: 18 on desktop, 5 on phone size | 22 of 23 passed, 1 failed |
| Those two after correcting the tests | both passed |

Neither failure was a fault in the game. The first compares two ways of storing textures, pixel for pixel. In one
of the pictures a bee had flown in front of the wall. The textures were the same.
The test now clears animals away before every picture; its limit is unchanged.
The second, a long survival run saved and reloaded three times, had passed in the
full run. This time its wheat grew one stage around a reload, as planted wheat
does; the test expected it to stand still. It now allows one stage more, not less.

The full run was made before textures and armor were redrawn. Afterwards, the tests
that show them were run again, not the whole suite.

"Mobile" is Chromium imitating a Pixel 7 with touch, not a real phone.

## 8. Performance

| What | Stage 6 | Now |
| --- | --- | --- |
| Bot's thinking a tick (a tick lasts 50 ms) | median 0.04, 99% under 0.6, worst 7.4 ms | median 0.03, 99% under 0.4, worst 4.9 ms |
| Memory, 40 minutes of play | 20.7 to 21.7 MB | 21.1 to 22.2 MB |
| Match and bot in the browser, desktop | median 0.1, 99% 10.2 ms | median 0.2, 99% 4.4 ms |
| Same, processor slowed four times | median 0.7, 99% 4.2 ms | median 0.7, 99% 4.4 ms |
| Browser memory after each of six matches | 21.3 to 21.8 MB | 21.9 to 23.3 MB, no growth |
| 150 mobs at night, a tick | 2.4 ms | 2.7 ms |
| 300 mobs at night, a tick | 8.2 ms | 7.3 ms |

## 9. Limitations

- Apple mouse scrolling was tested with imitated scroll events only.
- In the Everything preset the hotbar is full, so snowballs sit above it. The bot
  uses only its hotbar and does not throw them there.
- Crossbows and snowballs borrow existing sounds.
- Crossbows shoot arrows only: there are no fireworks.
- While being loaded the crossbow sits low in view, as in Java, partly behind the
  hotbar.
- Browsers want a click before they go full screen, so after a reload it comes
  back on opening a world, not on the title screen. In browsers other than
  Chrome and Edge, Esc leaves full screen as well as pausing; Resume brings it back.
- How hard the bot feels to a person has not been measured.

## 10. Incomplete

Nothing in the brief is knowingly unfinished. Left out as it asked: enchantments,
experience, anvils, potions, tridents, the Nether, online play, and the sound
overhaul. Stage 7 has not been started.
