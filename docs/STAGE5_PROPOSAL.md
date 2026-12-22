# Stage 5 plan — Expanded Mobs & Entity AI

**Status: done** (see [STAGE5_REPORT.md](STAGE5_REPORT.md)). Sections 1–3 are the plan approved first (the four
open questions were answered yes: mob variants, wooden doors, carrots and
potatoes, dyes). The full Stage 5 brief that followed widens it to every
standard Overworld mob; section 4 records that expanded scope, what is left
out on purpose, and the build order. Where section 2 says "not in Stage 5"
for new species, section 4 replaces it.

Stage 5 expands the seven mobs that already exist (pig, cow, sheep, chicken,
zombie, spider, skeleton). It does not add a second copy of any of them and
does not rebuild systems that work. Every rule follows the newest Java
Edition; models, textures and sounds stay original and procedural.

## 1. Audit of the current mob implementation

What exists today, read from the code (`src/server/mobs/`, `src/mobs/defs.ts`,
`src/engine/mobs/`), so Stage 5 extends it instead of replacing it.

### 1.1 Shared entity layer (keep, extend)

| Part | Where | State |
| --- | --- | --- |
| `Mob` entity: vanilla physics, health, 10-tick immunity, fire, air, falling, knockback, death animation | `Mob.ts` (471 lines) | Solid. Extend with age/love, equipment, passengers. |
| Goal system: priority `GoalSelector` with MOVE/LOOK/JUMP/TARGET flags, separate target selector | `goals.ts` | Matches vanilla's design. New goals plug straight in. |
| A* pathfinding (256 nodes), footprint by width, harmful blocks avoided, stuck detection after 4 s | `pathfinding.ts` | Works. Needs only additions for the new behaviours. |
| Natural spawning: monster cap 70, creature cap 10, groups of 4, light rules, vanilla weights; despawning by distance | `spawner.ts`, `manager.ts` | Works. Extend with equipment and jockeys at spawn. |
| Save/load per mob (health, fire, age, persistence, air, sheared, colour, egg timer, baby, reinforcement chance) | `manager.ts` | Works. Add the new fields with defaults so old saves load. |
| Sync to clients: state flags (fire, sheared, aggressive, climbing, baby, drawing), events | `defs.ts`, `manager.ts` | Works. Add equipment and passenger messages. |
| Rendering: original models, skins, walk animation, head look, hurt flash, death fall, shadows, fire overlay, sheep grazing | `MobRenderer.ts`, `animals.ts`, `monsters.ts`, `model.ts` | Works. Add baby models, armor and held items, riders. |

### 1.2 Per mob

| Mob | Has now | Missing (vanilla) |
| --- | --- | --- |
| Pig | Float, panic, stroll, look; loot (cooked if burning) | Food to follow and breed with (carrot, potato, beetroot do not exist); babies |
| Cow | Same, follows wheat; milking | Breeding, calves |
| Sheep | Same, follows wheat; natural colours; shearing; eats grass to regrow wool | Breeding, lambs (and lamb wool colour from parents), dyeing (no dyes) |
| Chicken | Same, follows seeds; slow fall, no fall damage; lays an egg every 5–10 min | Breeding, chicks, thrown eggs hatching chicks |
| Zombie | Melee, targets players, burns by day, sinks in water, 5% babies, reinforcements on Hard | Equipment and item pickup, leader zombies, door breaking (no doors), chicken jockeys, helmet sun protection |
| Spider | Climbs walls, leaps, hostile only in the dark | Spider jockeys, Hard-mode random effects |
| Skeleton | Bow attack with strafing, keeps out of the sun, burns by day | Equipment and pickup, melee when holding a non-bow, infighting from arrows |

### 1.3 Gaps across all mobs

- Mobs never push each other or the player (they can stand inside each other).
- A mob's target can only be a player, so mob-vs-mob fights are impossible.
- There is no riding.
- Mobs have no equipment slots.
- Mobs have no status effects.

## 2. Proposed scope

Work packages are in build order. Each ends with unit tests, and the
user-facing ones with real-browser tests.

### A. Shared foundations

1. **Entity pushing** (vanilla `pushEntities`): mobs and players push each
   other apart, at vanilla strength. Includes `maxEntityCramming` (24): more
   than 24 mobs in one spot take cramming damage.
2. **Targets that can be mobs or players.** One target reference type for
   goals, attacks and projectiles, so retaliation between mobs works.
3. **Riding (passengers).** A vehicle carries passengers at its riding
   offset. The rider steers where vanilla says it does (a skeleton on a
   spider: the spider moves, the skeleton aims). Riding is saved and synced.
   Used for jockeys; built so pigs and players could use it later.
4. **Mob equipment.** Main hand plus four armor slots per mob, each with a
   drop chance (vanilla 8.5% for spawned gear, 100% for picked-up items).
   Mob armor reduces damage with the same formulas as player armor.
5. **Mob status effects.** The player's effect system, extended to mobs
   (speed, strength, regeneration, invisibility; poison already exists).
6. **Local difficulty** (vanilla `DifficultyInstance`): from world age,
   time spent in each chunk (tracked and saved per chunk) and moon phase.
   It drives equipment and spawn odds as in vanilla.

### B. Animals

1. **Breeding.** Right-clicking with the right food puts an adult in love
   (vanilla 600 ticks, heart particles). Two animals of the same kind in love
   find each other (`BreedGoal`) and make a baby. Parents get a 5-minute
   cooldown. In creative the food is not used up. Foods: wheat for cows and
   sheep, seeds for chickens, carrots/potatoes/beetroot for pigs (see C).
2. **Babies.** Babies take 20 minutes (24,000 ticks) to grow up. Feeding a
   baby speeds this up by 10% of what is left. Babies follow an adult of
   their kind (`FollowParentGoal`) and drop no loot. A lamb's wool colour
   comes from its parents.
3. **Thrown eggs.** Right-click throws an egg as a projectile. On impact a
   chick hatches 1 time in 8, and 4 chicks 1 time in 32 of those. Egg-crack
   particles and the throw sound.
4. **Tempt and breed food for pigs.** Carrots, potatoes and baked potatoes
   (see the open questions), so pigs follow food and breed.

### C. Monsters

1. **Equipment at spawn**, as vanilla `populateDefaultEquipmentSlots`:
   - Zombies and skeletons may wear armor. The chance and material tier
     scale with local difficulty: leather and gold are common, then chain,
     iron and diamond.
   - On Hard, zombies sometimes carry an iron sword or iron shovel.
   - Skeletons always have a bow.
2. **Item pickup.** Some zombies and skeletons can pick up items: vanilla
   chance 55% × the local difficulty multiplier. They take weapons and armor
   that are better than what they have, and a mob that has picked something
   up no longer despawns.
3. **Helmets shade undead.** A zombie or skeleton wearing a helmet doesn't
   burn in sunlight; instead the helmet takes the wear.
4. **Leader zombies.** These are rare zombies (vanilla odds) with extra
   health, a longer follow range and a higher chance of calling
   reinforcements.
5. **Jockeys.**
   - **Spider jockeys:** 1 in 100 spiders spawns with a skeleton riding it.
   - **Chicken jockeys:** some baby zombies ride a nearby chicken, or spawn
     with one, at vanilla's odds.
6. **Hard-mode spiders** sometimes spawn with a random lasting effect:
   speed, strength, regeneration or invisibility (vanilla
   `Spider.finalizeSpawn`).
7. **Infighting.** A mob hurt by another mob (for example, a skeleton's
   stray arrow) fights back (`HurtByTargetGoal` for mob attackers). A
   skeleton holding a sword or other non-bow weapon fights in melee.
8. **Door breaking** (only if doors are approved, see question 2): on Hard,
   zombies break wooden doors over vanilla's 240 ticks, with crack stages
   and the door-bang sound.

### D. AI and navigation

- The new goals: `BreedGoal`, `FollowParentGoal`, item pickup and
  `BreakDoorGoal` (if doors are approved). They slot into the existing
  priority lists, in vanilla order.
- **Navigation:** riders follow their vehicle's path, and babies fit
  through one-block gaps because of their smaller hitbox. Pathfinding treats
  doors as passable for door-breakers (if doors are approved).
- **Performance budget:**
  - A stress test with 150 mobs (monsters at the cap plus animals) will
    record server tick time and the client frame time.
  - The pathfinding node count and AI tick costs will be measured and
    reported. As before, these are SwiftShader numbers only.

### E. Visuals, animation and sound

- **Baby models** for each animal, with vanilla proportions (bigger heads,
  shorter legs). Babies grow to adult size smoothly.
- **Armor and held items on zombies and skeletons**, reusing the player's
  armor shapes and held-item models. Skeletons draw the bow with their
  pose.
- **Riders** sit correctly on their mounts and animate with them.
- **Particles:** hearts for love mode and breeding, egg cracks, an
  effect-coloured swirl on spiders with an effect, and "angry" smoke where
  vanilla uses it.
- **Sounds,** synthesized like the rest: eating when fed, the egg throw,
  chick hatching, mob armor equip, and the door bang (if doors are
  approved).
- **Polish pass:** the walk and idle animations, head and body turning, and
  tails of the existing mobs, checked against screenshots.

### F. Saving, sync and multiplayer

- **Saving:** every new field is saved per mob with defaults, so Stage 1–4
  worlds load unchanged. That covers age, love, equipment with drop
  chances, effects, leader status, riding links, and per-chunk inhabited
  time.
- **Sync:** new protocol messages for equipment, passengers and effects,
  sent by tracking range.
- **Multiplayer:** all interactions (feeding, throwing, shearing) stay
  server-authoritative and per-player. They're tested with two players in
  unit tests, as Stage 3 did.

### G. Tests and deliverables

- **Unit tests:**
  - breeding: love, pairing, cooldown and creative feeding;
  - babies: growing up and following a parent;
  - eggs: hatching odds and the projectile;
  - spawn equipment: odds by local difficulty, drop chances and pickup;
  - helmet sun protection and leader zombies;
  - jockeys: spawning, riding physics, saving, dismount on death;
  - spider effects, infighting, pushing and cramming;
  - saving and loading every new field, plus loading old saves.
- **Browser tests (desktop and touch):**
  - feeding two cows with real right-clicks and watching a calf appear;
  - throwing eggs;
  - an armored zombie rendered and fought;
  - a spider jockey rendered;
  - screenshots of the baby models.
- **Full regression** of all Stage 1–4 tests, the survival playthrough,
  performance measurements, an updated artifact, a ZIP and a Stage 5
  report. All results reported exactly as they happen.

### Not in Stage 5

These stay recorded as limitations:

- XP (so breeding gives no XP), enchanting, anvils, brewing;
- anvils (names are written on tags in a small prompt instead) and riding
  pigs (it needs a carrot on a stick, so fishing rods);
- new mob species (superseded: see section 4, which adds them);
- netherite and turtle armor;
- structures, other dimensions, shields and crossbows.

## 3. Decisions (approved)

1. **Variants: yes.** Husks, drowned, strays and cave spiders are added as
   variants of the existing mobs, with vanilla biome spawning and
   conversions (zombie to drowned after 30 s underwater, husk to zombie
   underwater). Limits that follow from what the game lacks: drowned carry
   no tridents, nautilus shells or fishing rods (none exist); skeletons do
   not turn into strays (no powder snow); cave spiders spawn naturally only
   from mineshaft spawners in vanilla, and there are no structures yet, so
   until then they come from **creative spawn eggs** (added for every mob,
   as in vanilla).
2. **Doors: yes.** Wooden doors in all six wood types (two blocks tall,
   facing, hinge side, open and closed, recipes, sounds, pathfinding), and
   zombies break them on Hard.
3. **Carrots, potatoes and baked potatoes: yes**, as crops on farmland, pig
   food (tempting and breeding) and zombies' rare drops. No beetroot.
4. **Dyes and sheep dyeing: yes.** The 16 dyes from their vanilla sources
   where those exist in the game, all 16 wool colours, dyed wool crafting,
   dyeing sheep, coloured wool drops and lamb colours mixed from the
   parents.

## 4. Expanded scope (full Stage 5 brief)

The brief asks for every standard Overworld mob, with real behaviour,
breeding, sounds, models and spawning. The audit of the target version
(newest Java Edition) gives this roster.

### 4.1 Mobs added

| Group | Mobs |
| --- | --- |
| Farm and land animals | rabbit, wolf, cat, ocelot, fox, goat, polar bear, panda, armadillo, parrot, frog and tadpole, bat |
| Mounts | horse, donkey, mule, skeleton horse (thunderstorm trap), llama, trader llama, camel |
| Water | squid, glow squid, cod, salmon, pufferfish, tropical fish, dolphin, turtle, axolotl |
| Bees | bee, with bee nests, beehives, pollination and honey |
| People and others | villager, zombie villager, wandering trader, witch, slime, silverfish, bogged |
| Variants (approved) | husk, drowned, stray, cave spider |

### 4.2 Left out on purpose

Creatures that are Minecraft's own invented characters are not recreated.
This continues the rule already in the roadmap that left out creepers and
endermen:

- sniffer, allay, creeper, enderman, warden, phantom, guardian and elder
  guardian;
- the illagers (pillager, vindicator, evoker, vex, ravager);
- iron and snow golems, mooshroom.

Real animals and generic creatures (zombies, skeletons, witches, slimes)
are in. Villagers and wandering traders are in as generic traders with an
original look, not a copy of Minecraft's villager design.

Also not in Stage 5, as the brief says: Nether and End mobs, XP, enchanting,
brewing and beetroot.

### 4.3 Dependencies the new mobs bring

Each mob comes with the items and blocks its vanilla behaviour needs. Most
are needed anyway:

- **Fish:** raw and cooked cod and salmon, pufferfish, tropical fish, and
  fish and axolotl buckets.
- **Animal products:** ink sacs and glow ink sacs (black dye), rabbit hide,
  rabbit's foot, raw and cooked rabbit, and rabbit stew.
- **Bees:** honeycomb, honey bottles, bee nests and beehives.
- **Turtles:** turtle eggs, turtle scutes and the turtle shell helmet.
- **Pandas and foxes:** bamboo and sweet berry bushes.
- **Taming, riding and trading:** saddles, horse armor, leads and name tags,
  armadillo scutes and wolf armor, and emeralds for trading.

Things that need structures (villages, ocean monuments, trial chambers) wait
for the Structures stage. Without villages, villagers come from spawn eggs,
breeding, curing zombie villagers and the wandering trader's visits; this
is recorded as a limitation.

### 4.4 Build order

1. Shared foundations: targets that can be mobs, pushing and cramming,
   equipment, effects, local difficulty, riding. **Done** (commit "Stage 5
   A").
2. Items and blocks: carrots, potatoes, dyes and wool, doors, spawn eggs.
   **Done** (commit "Stage 5 B"):
   - carrots and potatoes (8 ages, 4 drawn stages, vanilla loot with the 2%
     poisonous potato, bone meal, planting before eating on farmland), baked
     potatoes, and a 2.5% carrot/potato/iron rare drop from zombies;
   - 16 dyes from flowers, bone meal, lapis and cactus smelting, vanilla
     mixes, and 16 wool colours with one-dye wool recipes;
   - wooden doors for all six woods (192 states), vanilla AABBs, hinge
     choice (walls, double doors), open/close from either half, drops once,
     pop off without support, procedural sounds, and pathfinding that walks
     through open doors and through closed ones only for mobs that open
     doors;
   - a spawn egg for every mob type.
   Known gaps: brown and black dye have no source until cocoa and squids
   arrive; the hinge ignores the click position because the client does
   not send it (vanilla uses it only when walls and neighbours tie).
3. Breeding, babies and eggs for the existing animals; monster equipment,
   jockeys, door breaking; the four variants.
   - Animals: **Done** (commit "Stage 5 C"): breeding food (pig carrot and
     potato, cow and sheep wheat, chicken seeds), love mode with hearts for
     30 seconds, partners walking together and breeding after 3 seconds,
     a 5-minute parent cooldown, babies that take 20 minutes to grow and
     grow 10% per feeding, babies following an adult, no loot from babies,
     no eggs from chicks, 5% babies in natural spawn groups, spawn eggs on
     an animal making a baby, sheep dyeing (unsheared, other colour; wool
     and shearing drop the dyed colour), lamb colours mixed like two dyes
     craft, thrown eggs (no damage, knockback, 1/8 hatch, 1/32 of those
     four chicks), all saved with the chunk and synced to clients.
     Known gaps: the extra age from feeding a baby that is about to grow up
     (vanilla `forcedAge`) is not saved. Baby animals got their full-size
     heads in package F.
   - Monsters: **Done on the server** (commit "Stage 5 D"): spawn
     equipment by local difficulty (armor from the boots up, zombie iron
     swords and shovels, skeleton bows), 55% item pickup (vanilla
     canReplaceCurrentItem; picked-up items always drop and stop
     despawning), helmets shading undead from the sun and wearing out,
     zombie leaders (health, reinforcements, door breaking), wider follow
     range, chicken jockeys and spider jockeys, spider effects on Hard,
     skeletons fighting hand to hand without a bow, and zombies breaking
     wooden doors on Hard (12 s with cracks, bangs, no drop). Spawn eggs
     and reinforcements finalize their mobs too.
     Armor, held items and riding poses are drawn since package F.
     Knockback resistance from spawn is not modelled.
   - The four variants: **Done** (commit "Stage 5 E"): husk, drowned,
     stray and cave spider as families of the zombie, skeleton and spider,
     with their own skins and voices; husk hunger, stray slowness arrows
     (and player speed effects on the client), cave spider poison; biome
     spawning (desert, snowy plains, rivers, oceans) with open-sky and
     in-water placement; drowned AI and swimming; zombie-to-drowned and
     husk-to-zombie conversion; vanilla loot. Known gaps: the stray's
     tipped-arrow drop is left out (no tipped arrows yet). Stray arrows
     and mobs with effects show swirl particles since package F.
   - Package F sound: **Done**. Every voice was rebuilt on a pulse and
     vocal-tract model (pulses with jitter, creak and breath through gliding
     cascade formants); footsteps, digging and hissy sounds were darkened;
     each sound is levelled to a loudness for its kind, not a common peak;
     Options › Sound Test plays any sound. They are still synthesized, so
     how they sound is a matter of listening, not tests.
4. New mobs in groups, each with model, texture, animation, sounds,
   spawning, drops, saving and tests:
   1. land animals. H1, the items and blocks they need: **Done** (commit
      "Stage 5 H1"):
      - sweet berry bushes (ages 0–3, planted from berries on dirt, grass
        or farmland; grow on random ticks with light 9+, 1 in 5; bone
        meal; right-click picks 1–2 berries at age 2 and 2–3 at age 3 and
        sets age 1; breaking drops the same; burn like grass);
      - vanilla `makeStuckInBlock(0.8, 0.75, 0.8)` for players and mobs
        (falling reset too), 1 thorn damage when moving in a bush past age
        0 ("was poked to death by a sweet berry bush"), and a path cost
        so mobs walk around them; `bushProof` for foxes and bees;
      - berry patches in taiga and snowy taiga (one chunk in 32, 96 tries);
      - raw and cooked rabbit, rabbit stew, rabbit hide (4 make leather),
        rabbit's foot, raw and cooked cod and salmon, with vanilla food
        values and textures; the 4-per-layer texture atlas fallback for
        devices with few array layers.
      Known gaps: a patch stays inside its chunk (vanilla features can
      cross into the next one).

      H2, taming and the wolf: **Done** (commit "Stage 5 H2a"):
      - taming shared by all pets: owner, sitting, following and
        teleporting, joining the owner's fights, saved with the world;
      - wild wolves in packs with a coat for each biome (nine coats), that
        hunt sheep and skeletons and turn on whoever hits one, as a pack;
        skeletons run from wolves;
      - bones tame (1 in 3), meat heals and breeds, dyes colour the
        collar, an empty hand sits or stands; pups inherit owner, coat and
        a mixed collar;
      - angry face, tail by health, begging, sitting and shaking dry.
      Known gaps: the wolf has no voice yet (its bark, growl and whine
      wait for the sound rework); no wolf armor yet (with the armadillo).

      H2, the rabbit: **Done** (commit "Stage 5 H2b"):
      - moves only by hopping (low hops strolling, higher ones up a block,
        almost no pause when fleeing);
      - runs from players, wolves and monsters; follows and breeds on
        carrots and dandelions; eats grown carrot crops down a stage;
      - six coats by biome, one per group; spawns on grass, snow and sand;
        drops hide, rabbit and (10% of player kills) a rabbit's foot;
      - wolves hunt it.
      Known gaps: no voice yet; no killer rabbit (command only in vanilla).

      H2, the fox: **Done** (commit "Stage 5 H2c"):
      - hunts chickens and rabbits: stalks, crouches, leaps and lands on
        them; a miss into snow leaves it stuck head first for 2 seconds;
      - sleeps by day under cover, wakes when anything comes within 12
        blocks (not for sneaking players or ones it trusts);
      - carries one item in its mouth, swaps it for food, eats food after
        30 seconds, always drops it on death; one in five spawn with one;
      - eats ripe sweet berries off the bush, unhurt by the thorns;
      - runs from players and wild wolves; breeds on sweet berries; cubs
        trust and defend whoever bred them;
      - red, and snow foxes in cold biomes; found in taigas; wolves hunt it.
      Known gaps: no voice yet; no strolling through villages (there are
      none yet); snow foxes do not hunt fish and foxes hunt baby
      turtles since package J.

      H3, the cat and the ocelot: **Done** (commit "Stage 5 H3a"):
      - both keep away from players, creep up to one standing still with raw
        fish, and bolt if that player moves or turns quickly;
      - cats: tamed with raw fish (1 in 3), collar, sitting, healing,
        breeding, following; settle on beds and lit furnaces, sleep beside
        their owner and may leave a gift in the morning; wild ones hunt
        rabbits; eleven coats, the all-black one only under a full moon;
      - ocelots: jungles, on grass and leaves, coming and going until they
        trust a player; hunt chickens;
      - beds are now solid (9/16 high): players and mobs used to walk
        through them.
      Known gaps: no voices yet; cats come only from spawn eggs until there
      are villages (vanilla spawns them in villages and swamp huts); the
      phantom membrane gift is left out with the phantom; there are no
      chests to sit on; beds do not bounce.

      H3, the parrot: **Done** (commit "Stage 5 H3b"):
      - real flight: paths through the air in three dimensions, a flying
        move control and wing beats (bats and bees will use the same);
      - lives in jungles on grass, logs and leaves, alone or in pairs, in
        five plumages; perches in trees and tags along with other mobs;
      - wheat seeds tame it 1 time in 10; it sits, follows by air, and
        rides its owner's shoulders, two at most, saved with the player;
        falling, swimming, flying, sleeping or being hurt shakes it off;
      - drops 1-2 feathers; cannot be bred.
      Known gaps: no voice, and so no imitating of monsters, until the sound
      rework (a cookie kills it, as in vanilla, since package L); no jukebox
      to dance to; a bird on your shoulder cannot be
      seen, because there is no third-person view yet (in vanilla too it is
      out of sight in first person).

      H4, the goat and the polar bear: **Done** (commit "Stage 5 H4a"):
      - goats: charge anything standing still (not other goats) after
        lowering their head for a second, and throw it back; leap to ledges
        they could not walk to; lose a horn against logs, stone or ore; give
        milk; eat wheat; 1 in 50 is a screamer that charges far more often;
        they drop nothing when killed, as in Java Edition;
      - polar bears: neutral until struck or near their cubs, rear up before
        a blow, hunt foxes, drop raw cod or salmon, live on snowy plains and
        in frozen oceans (there on ice too).
      Known gaps: no voices; a goat horn can be collected (eight tunes) but
      not blown until the sound rework; no packed ice or powder snow; no
      frozen peaks biome, one of the goat's homes.

      H4, the armadillo and wolf armor: **Done** (commit "Stage 5 H4b"):
      - armadillos: curl up for the undead, for anyone sprinting within 7
        blocks and for whoever hit them, and take about half the damage while
        shut; shed a scute every 5-10 minutes; bred with spider eyes; live
        in savannas and badlands;
      - the brush (feather, copper ingot, stick) takes a scute off a grown one
        for 16 of its 64 uses;
      - wolf armor (6 scutes): put on your own grown wolf, it takes every blow
        for it, cracks in three steps, is mended with scutes while the wolf
        sits and comes off with shears.
      Known gaps: wolf armor cannot be dyed, as leather armor cannot yet
      either; no suspicious sand or gravel to brush; no sounds of their own.

      H4, bamboo and the panda: **Done** (commit "Stage 5 H4c"):
      - bamboo: shoots grow into canes of 12-16 blocks with leaves at the top,
        by themselves or with bone meal; each cane stands a little off the
        middle of its block; cut anywhere, everything above falls; a sword
        cuts it at once; 2 make a stick, and it burns as fuel;
      - bamboo jungles, a new biome inside the jungles, with podzol; a lone
        cane here and there in ordinary jungles;
      - pandas: 80 in bamboo jungles for every 1 in jungles (spawn weights);
        two genes give 7 personalities with their own faces: normal, lazy
        (lies on its back), worried (hides from company, trembles in
        thunderstorms), playful (somersaults), weak (sneezes, half health),
        aggressive (fights on, helps others) and brown; cubs take one gene
        from each parent, with a rare change;
      - they fetch bamboo or take it from your hand, sit down and eat it;
        they breed only with bamboo growing near and sulk without it; cubs
        tumble and sneeze, which makes the grown ones jump, and very rarely
        leaves a slimeball.
      Known gaps: no bamboo wood set, mosaic or scaffolding; no cake for
      pandas; no sounds of their own. Worlds made
      before this keep the chunks they have, so a bamboo jungle can end in a
      straight line where newly explored land begins.
      H5, frogs, tadpoles and bats: **Done** (commit "Stage 5 H5"), which
      finishes the land animals:
      - frogs in swamps, orange, white or green by climate; they stroll,
        swim, find their way out of the water, leap onto lily pads and
        croak with a swelling throat; slimeballs tempt and breed them;
      - no baby frogs: one of the pair lays frogspawn on still water beside
        land, which hatches after 3-10 minutes into 2-5 tadpoles;
      - tadpoles swim in all directions, flop and dry out on land, grow up
        in 20 minutes (faster with slimeballs) into the frog of the climate
        they are in, and can be carried in a water bucket, age and all;
      - bats in dark caves, on Peaceful too, with a limit of their own; they
        flit about and hang asleep from the ceiling until you come near;
      - swimming in three dimensions, ready for the water mobs;
      - fixed on the way: one click with a bucket on a mob used the filled
        bucket as well (milking a cow began to drink the milk).
      Known gaps: frogs do not hunt with their tongue until slimes exist, so
      there are no froglights either; frogs that wander onto lily pads on
      foot treat them as ground; no sounds of their own (croaks are silent).
   2. mounts, with player riding: **Done** (commits "Stage 5 I1" to "I3"):
      - horses (35 coats), donkeys, mules, skeleton horses, llamas, trader
        llamas and camels, with vanilla's speed, jump and health ranges and
        how foals inherit them; taming by riding, saddles (craftable, as in
        the newest version), horse armor, chests, carpets on llamas;
      - the server owns the mount and checks the rider's movement; charged
        jumps, the camel's dash and sitting down, two riders on a camel;
      - skeleton horse traps in thunderstorms; llamas spit back;
      - leads: animals follow, are dragged past 6 blocks, break free past
        12; they tie to fences and to each other, and llamas form caravans;
      - wooden fences (six woods), which leads need, and name tags.
      Known gaps: no anvil, so using a tag asks for its name; knots cannot
      be punched off (use the fence, shears or break it); camels and trader
      llamas come only from spawn eggs until there are desert villages and
      wandering traders; horse armor other than leather is creative-only
      (vanilla finds it in structures); no fence gates; chests on animals
      do not open visibly; pigs cannot be ridden; no sounds of their own.
   3. water mobs, with swimming navigation: **Done** (commits "Stage 5 J1"
      and "J2"):
      - cod, salmon in three sizes, tropical fish (vanilla's 2 shapes,
        12 patterns and all colours), pufferfish that swell and sting, with
        their raw and cooked food and buckets that keep each fish as it was;
      - squid and glow squid with ink; dolphins that come up for air, leap,
        lend grace, play with floating items and strike back together;
      - turtles: a home beach, eggs dug into its sand that crack and hatch at
        night, hatchlings that run for the sea while zombies and wild animals
        hunt them, scutes and the turtle shell; zombies stamp eggs flat;
      - axolotls in five colours (blue only by breeding, 1 in 1200): they
        hunt fish and drowned, play dead and heal, dry out on land after five
        minutes, travel in buckets and heal players who fight beside them;
      - seagrass on sea, river and swamp floors, sheared or grown with bone
        meal. It is new in chunks generated from now on.
      Known gaps: axolotls come only from spawn eggs (no lush caves); no
      kelp or coral; dolphins lead to no treasure (no structures); no sounds
      of their own.
   4. bees: **Done** (commit "Stage 5 K"):
      - bees gather pollen by day, help the crops below them on the way home
        to grow, and make honey; they stay in at night and in the rain;
      - hurting one, or robbing or breaking its hive, sets them all on you:
        a sting poisons on Normal and Hard, and the bee dies of it;
      - bee nests on oaks and birches (nearly every meadow tree, some in
        plains and forests, and on saplings grown beside flowers), beehives
        to craft, honeycomb with shears, honey bottles, honeycomb blocks.
      Known gaps: nothing calms bees (no campfires); no silk touch, so a
      broken nest is lost and a broken hive always comes out empty; no honey
      blocks or candles; nests only in chunks generated from now on; no
      sounds of their own.
   5. slimes, silverfish, bogged and witches: **Done** (commit "Stage 5 L1"):
      - slimes in three sizes that hop, squash and split, see-through with a
        face inside; deep down in a tenth of all chunks, and in swamps by
        moonlight. Frogs catch the small ones with their tongue;
      - silverfish hidden in infested stone under the mountains, calling each
        other out when hurt and crawling back when left alone. Infested stone
        is new in chunks generated from now on;
      - bogged in swamps, with poisoned arrows and mushrooms to shear;
      - witches anywhere in the dark, throwing and drinking potions;
      - ten potions, as a drink and as a splash. Fire resistance is a new
        effect, strength and weakness now change how hard players hit, and
        every effect is kept in the save.
      Known gaps: no brewing, so potions come from witches or the creative
      inventory; bogged drop no tipped arrows; no sounds of their own.
   6. villagers, zombie villagers and wandering traders: **Done** (commit
      "Stage 5 L2"):
      - villagers find a free bed and a free work block, and keep the hours
        of the day: work, meet, wander, sleep. Eleven trades, five levels
        each, with an outfit per trade and a pin per level. They open and
        shut doors, flee from the undead, farm, bake, share food, and have
        children when there is a bed to spare;
      - trading over a menu: prices move with demand and with what the
        villager thinks of you, stock runs out and is renewed at work;
      - zombies hunt villagers and may turn them (half on Normal, all on
        Hard); one zombie in twenty is a zombie villager; weakness and a
        golden apple cure it, and it is grateful;
      - the wandering trader comes by itself with two llamas on leads,
        stays two days, drinks itself invisible at night;
      - work blocks: smoker, blast furnace, barrel, composter, cauldron,
        stonecutter, grindstone (all working), loom, smithing table,
        fletching table and brewing stand (only for villagers so far);
      - mobs under an invisibility effect are now drawn unseen (they were
        not before, which also spoiled invisible spiders on Hard).
      Known gaps: no villages, so villagers come from eggs, breeding and
      cures; no librarian, cartographer or nitwit (no books or maps); goods
      vanilla sells enchanted are sold plain; no gossip between villagers, no
      meeting bell; wandering traders do not open doors; cauldrons do not
      fill in the rain and collide as full blocks, like composters; barrels
      have no open look; no sounds of their own.
5. Performance with many mobs, full regression and the report: **Done**
   (package G).
