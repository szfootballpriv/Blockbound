# Stage 8.5, Part 2: sound and music

Every sound the game had was replaced. The old ones were computed from noise and formulas; the new ones are made from
recordings whose licences allow it. No recording of Minecraft's was used or copied; what was taken from
Java Edition 26.4.1 are the names of its events and the rules of when, how loud and how high something is heard.

**Read this first: I cannot hear.** Every recording was chosen by what its author says it is, and by measuring it: length,
loudness, spectrum, onset. Whether a cow sounds like a good cow is for your ears. Options > Music & Sounds > Sound Test plays
every one of them; name those you do not like and they can be changed one by one.

## 1. How it is built

- **907 sounds** by name: 701 with recordings of their own (2,218 of them, 30 minutes), 206 that are another one at another pitch.
  15 MB, loaded in eight parts while the menu shows. **17 pieces of music**, 50 minutes, 34 MB, streamed only when played.
- **Places.** Every sound of the world comes from where it happens. It fades to nothing at 16 blocks (further if it is a loud one),
  and is heard on the side it is on, with some of it in the other ear.
- **Limits.** 56 sounds at once, 32 on touch screens, 7 of one kind. Beyond that the least important and faintest gives way.
- **Variation.** What is heard often has several recordings, never the same one twice running, at slightly changing pitch.
- **Online.** The server says what happened and where; each player hears it from where they stand.
- Who made what is in [AUDIO_CREDITS.md](AUDIO_CREDITS.md) and in the game under Sound Credits.

## 2. What is heard

| Kind | Covered |
| --- | --- |
| Blocks | Breaking, placing, mining, walking, landing for 53 families of material; doors, trapdoors, gates, buttons and plates by their wood or metal; chests, barrels, furnaces, brewing, enchanting, anvil, grindstone, loom, smithing, jukebox, campfires, signs, composter, cauldron, hives and more |
| You | Steps, jumps, landings, swimming, falling, hurt (by fire, drowning and so on apart), dying, eating, drinking, tools, bow, crossbow, spear, sword, axe, critical and sweeping hits, shield up, struck and disabled, armor by its material, potions, experience, levels |
| Creatures | All 62 kinds: hurt and dying in a voice of their own, and idle too, but for the six that are silent in Java as well (bee, slime, magma cube, armadillo, frog, tadpole: they buzz, slap, croak and so on); steps, strokes or wings; what each does (hissing, purring, charging, milk, shearing, spitting, trading, bartering). Young ones have their own voice or a higher one. The 35 that shared footsteps now have their own or walk with the sound of the ground |
| Nether | An atmosphere and stirrings of its own for each of the five biomes, fortress and bastion air, portals (lit, broken, humming, travelling), lava, soul fire, anchors, bartering, explosions |
| World | Caves and dark places, rain (also on roofs), thunder, water, bubble columns, under water |
| Screens | Bag, picking up, putting down, crafting, equipping, hotbar, buttons, sliders, trades, chat, joining and leaving, matches |
| Music | 8 pieces for the Overworld, 4 for the Nether, 2 for the menu, 3 on discs. One fades out before another begins |

**Settings** (Options > Music & Sounds): Master, Music, Blocks & Effects, Ambient, Weather, Players, Hostile Creatures, Friendly Creatures and
Interface, each heard while its slider moves; Mute; how often there is music; the Sound Test; the credits. All of it is kept.

## 3. Asked for on the way

- **Crafting arrow**: 16 x 13 beside the small grid, as Java's, with a result slot of the right size.
- **Coordinates**, top left, on phones too. Options > Coordinates turns them off. Not shown in PvP matches.
- **Superflat**: World Type when making a world, and when making an online server.
- **Shift-click on what you craft** fills the first free hotbar slot. (Java fills from the last; you asked for the front.)
- **Sneak and Sprint: Hold or Toggle**, in Options. Phones start with Toggle for sneaking, as before.
- **Damage Tilt**, in Options: how far the view leans over when you are hurt, down to OFF.

## 4. Performance and memory

Measured in headless Chromium on a 4-core machine without a graphics card; the picture is drawn by the processor, so frame rates say
nothing about a real device. The time the sound itself takes on the main thread does. Decoding and mixing happen on the browser's own
threads and are not in these numbers.

| | Sound, ms per frame (desktop) | Sound, ms per frame (emulated phone) | Most voices at once | Failed |
| --- | --- | --- | --- | --- |
| Quiet world | 0.14 to 0.22 | 0.08 | 0 | 0 |
| 50 creatures crowded round you | 1.1 to 2.0 | 0.65 | 39 / 32 | 0 |
| 150 creatures crowded round you | 2.2 to 4.4 | 0.98 | 56 / 32 | 0 |

The two desktop figures are two runs. Frames in them were long (5 to 10 a second), so each held several frames' worth of sounds.

- **Memory**: decoded recordings stay under 32 MB (highest seen 31.5). Everything else the page keeps was 25 to 26 MB before and
  25.5 to 28 MB after 5,000 sounds, and 21 to 22 MB at the title each time after going into and out of a world 8 times: no growth.
- **Nothing left playing**: at the title after leaving a world, no voice of it and no loop.
- Of about 11,000 sounds played in the desktop runs 57 and 74 came too late to be worth playing and were dropped, none in the
  stretches in the table (they fell in the burst of 5,000 or while going in and out of worlds). None failed.
- **Download**: 15 MB of sounds and up to 34 MB of music, a piece at a time.

## 5. Tests

| | Result |
| --- | --- |
| Type check and build | clean |
| Unit tests | 1,336 of 1,336 |
| Network tests (real server, real PostgreSQL) | 85 of 85 |
| Browser tests, everything once | 153 run, 150 passed at first |
| The three that failed, corrected | pass |

The full browser run was on the commit before Damage Tilt; the files that test it were run again afterwards, on desktop and phone.

**What failed and why.** In all three the game was right and the test was wrong:

1. *Bastion chest*: the treasure hall's own magma cube spawner kept making cubes that knocked the tester away from the chest. The test now holds the spawners still.
2. *Fire*: the plank below the fire sometimes burnt away in the moment before the test struck it (5 of 400 times). The test now puts it back.
3. *Campfire*: two cooked steaks that fall close together become one stack of two, and the test counted stacks. It counts steaks now.

One unit test ran out of its five seconds once while two suites shared the machine; alone and in the final run it passes.

## 6. Limitations

- **I have not heard any of it.** Levels, sides, distances, timing and limits are measured; whether it sounds good is not.
- **Not Minecraft's recordings**, so nothing sounds identical to Java.
- 206 sounds are another one at another pitch. Six creatures are silent when idle, as in Java.
- A browser plays nothing before the first click or touch. That is a rule of browsers.
- Walls do not muffle, as in Java.

**Not tested**: real phones and tablets, real graphics cards, loudspeakers and headphones, Safari and Firefox, play over the open
internet. Phones here are Chromium pretending to be one.

