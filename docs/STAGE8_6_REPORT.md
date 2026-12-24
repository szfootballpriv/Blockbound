# Stage 8.6: Wildlife Expansion & Deep Caves

The brief, with everything added on the way, is in [STAGE8_6_BRIEF.md](STAGE8_6_BRIEF.md).

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and
what is on the screen; they say nothing about the frame rate on your own devices. No real phone and no real controller was used: touches
and controller input were simulated through the browser's own interfaces. I cannot hear: the animals' and boats' sounds were chosen and
measured, not listened to.

## 1. The thirteen animals

Health and damage are the numbers you gave (for the crocodile and the shark: my own, as you asked); the young have half of both. Sizes were mine to choose. Sprints are your numbers and the
most each ever reaches: they gather speed, run out of breath, and trot until they have it back.

| Animal | Health / young | Damage / young | One blow every | Width x height | Sprint, blocks a second | Breath | XP | Eats (to breed) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lion | 50 / 25 | 14 / 7 | 0.9 s | 1.2 x 1.5 | 8 | 6 s | 14 | raw red meat, chicken, rabbit |
| Tiger | 54 / 27 | 17 / 8.5 | 0.9 s | 1.25 x 1.45 | 7 | 6 s | 16 | the same |
| Leopard | 26 / 13 | 10 / 5 | 0.8 s | 0.95 x 1.2 | 6 | 6 s | 9 | the same |
| Cheetah | 22 / 11 | 9 / 4.5 | 0.7 s | 0.9 x 1.35 | 10 | 5 s | 8 | the same |
| Bear | 60 / 30 | 20 / 10 | 1.8 s | 1.6 x 1.75 | 5 | 8 s | 18 | salmon, cod, sweet berries, apple, honeycomb |
| Elephant | 100 / 50 | 30 / 15 | 2.5 s | 2.9 x 3.9 | 4 | 8 s | 28 | melon slice, apple, wheat, bamboo, hay |
| Giraffe | 30 / 15 | 16 / 8 | 1.6 s | 1.6 x 5.5 | 6 | 12 s | 11 | apple, wheat, acacia leaves |
| Gorilla | 60 / 30 | 25 / 12.5 | 1.3 s | 1.3 x 1.75 | 5 | 6 s | 19 | bamboo, melon slice, apple, sweet berries |
| Hyena | 12 / 6 | 3 / 1.5 | 1.1 s | 0.8 x 1.2 | 7 | 15 s | 4 | meat, also rotten; bones |
| Bison | 85 / 42.5 | 10 / 5 | 1.9 s | 1.7 x 2.1 | 6 | 12 s | 19 | wheat, hay |
| Hippo | 70 / 35 | 21 / 10.5 | 1.6 s | 1.95 x 1.7 | 4 | 6 s | 20 | melon slice, seagrass, wheat |
| Crocodile | 65 / 32.5 | 18 / 9 | 1.4 s | 1.4 x 0.75 | 5 (water 5.5) | 4 s | 18 | raw red meat, cod, salmon |
| Shark | 60 / 30 | 20 / 10 | 1.2 s | 1.4 x 1.2 | 8 (water) | 8 s | 18 | cod, salmon, tropical fish |

Damage is what Normal deals; Easy softens and Hard sharpens it by Java's rule for all mobs. Health is shown over every wild animal within 28 blocks.

**Special attacks.** After five or six blows that landed, the next one is the animal's own special attack. It does twice the damage. You see and hear it coming for 0.3 seconds: whoever steps back in time is missed, and then it is used up.

| Animal | Special attack | What it does besides double damage |
| --- | --- | --- |
| Tiger | bites the neck and holds on | slows you for 2 s |
| Lion | pulls its prey down | slows you for 1.5 s |
| Leopard | rakes with both forepaws | - |
| Cheetah | trips what runs | slows you for 2 s |
| Bear | stands up and slams down | throws you back |
| Elephant | rears and tramples | pushes you back |
| Giraffe | kicks with its forelegs | throws you far back |
| Gorilla | grabs and bites | slows you for 1.5 s, and you stay where you are |
| Hyena | bone-crushing bite and shake | slows you for 1.5 s |
| Bison | hooks its horns under you | tosses you up |
| Hippo | closes its jaws on you | throws you back |
| Crocodile | death roll: grabs hold and turns over and over | pulls you to it, slows you for 2 s |
| Shark | comes up from below with its jaws open | throws you up |

**Tempers**

- **Hostile:** lions and tigers hunt people as well as animals when hungry: lions as a pride by night, creeping up first; tigers alone, with a pounce. Badly hurt, both give up.
- **Crocodile:** hostile in its water. It lies in wait there and lunges at whoever comes to the edge, from farther when hungry. On land it warns you and wants to be left alone; half of the day it lies in the sun. It does not follow far.
- **Shark:** when hungry it circles a swimmer for a while and then attacks; a badly hurt swimmer is attacked at once. It lets go of whoever leaves the water, and people in boats are safe. On land it dries out.
- **Neutral:** leopard, bear, elephant, gorilla, hyena, bison, hippo. They leave you alone until hurt or crowded. Bears rear up and gorillas beat their chest as a warning; elephants and bison charge, and can be sidestepped; herds stand by each other; a hippo defends its water.
- **Peaceable:** cheetah and giraffe run. A giraffe kicks whoever hits it; a cheetah does not fight people over itself.
- **On Peaceful** none of them harms you, whatever you do, and they do not disappear. Changing the difficulty breaks off a charge at once.
- They need to see their target, lose it when it hides, and never strike through walls. Pets, named animals and those on leads are left alone.

**Herds and prides:** elephants come in groups of 3 to 5, hyenas 3 to 6, and lions, giraffes, gorillas, bison and hippos live in groups too. They keep together and stand by each other. Tigers, leopards, cheetahs and bears live alone or with their young.

**Families**

- Feed two and they have young: up to three for lion, tiger, cheetah and crocodile, up to two for leopard, hyena, bear and shark, one for the rest. Well fed and in peace they also breed by themselves, seldom, and not where there are many already.
- The young look different (cubs without a mane, calves without tusks), stay with their mother, sleep beside her, play and hide behind her. Orphans of herd animals are adopted.
- Whoever hurts a young one has its mother to deal with, and in herds the others too. Coming close, you are warned first. Once you are 18 blocks away from the young they let you go. Cheetahs and giraffes only warn, unless you hurt the young one.
- Families are saved with the world.

**XP** grows with strength; the young give none.

**Where:** savanna: lion, cheetah, hyena, leopard, elephant, giraffe, and hippo by the water (also swamps and warm rivers). Crocodile: swamps, rivers in warm country, and water in savanna and jungle. Shark: every sea but the frozen ones, most in warm water. Jungles: gorilla, tiger, leopard. Forests and taiga: bear. Plains, meadows and snowy plains: bison. **They leave** leather, bones, and what suits them (bison beef, bear fish, gorilla bamboo). Every one has a spawn egg.

## 2. The three boats

| | Motor Boat | Iron Expedition Boat | Submarine |
| --- | --- | --- | --- |
| Seats | 2 | 4 | 2 |
| Length x width | 3.1 x 1.5 | 5.2 x 2.25 | 3.7 x 1.75 |
| Top speed, blocks a second | 14 | 10 | 7.2 |
| Special | quick, runs through lily pads | 54 slots of cargo, breaks ice, deck to stand on | dives and rises, air inside |
| Made from (3 x 3) | furnace, redstone, 6 iron ingots | 2 lanterns, chest, 2 iron ingots, furnace, 3 iron blocks | 3 glass, 2 iron ingots, redstone, 2 iron blocks, furnace |

| | Keys | Touch | Controller |
| --- | --- | --- | --- |
| Get in / out | Right click / Shift | Tap / ✕ | Left trigger / B |
| Drive and steer | W A S D | D-pad | Left stick |
| Submarine up / down | Space / C | △ / ▽ | A / X |
| Cargo | E | ⋯ | Y |

Controllers were new to the game, so they now work for everything: walking, fighting, building, the inventory and every menu. The buttons are in the README.

## 3. The deep

- **The world begins at y −64** (it was 0) and still ends at 255. Bedrock covers the bottom without a gap and thins out over five blocks. Below 0 it is deepslate, with a mixed band from 0 to 8, tuff, and deepslate ores.
- **Ores are where the newest Java Edition has them.** Diamonds get more frequent all the way down: dig around y −59, just above bedrock's edge, as in Java, and beware of lava below −54.
- **Caves** follow Java's shapes: caverns with pillars, wide tunnels, narrow passages, cave mouths. Added to those: regions of giant halls, shafts through several floors, and deep ravines. Lakes with their own water level, and a sea of lava under y −54.
- It is dark down there. Monsters and bats live there, by day too; on Peaceful only the bats.

## 4. Worlds from before

- They open as they are. When a chunk is loaded it gets its depths added underneath; of the old land only the bedrock at y 0 to 4 becomes deepslate, as in Java's own upgrade. Buildings, chests, animals and what is growing stay.
- Old superflat worlds stay at their old height; new ones lie on the bottom, as in Java.
- **Tried out:** a world, changed settings and keys, an account and a server were made in the version before (`df40a21`) and opened in this one. The block that was placed, what was carried, the level, the settings, the login and the place on the server were all still there; the old world had its depths, and a tiger could live in it.
- **Where things are kept:** single-player worlds and settings in the browser, for each address of the game by itself; accounts, friends and servers in the server's database. `/health` now says whether the server saves to a database or only to a file, and it warns when a host would delete that file.
- **There is no way back:** chunks are saved in a new format that versions before this stage do not know. A world played in this version must stay with it.

## 5. Playing together

Everything is decided by the server and shown to everybody.

**Asked for along the way**

- **Kit editor on PvP servers:** in the game menu, *Edit Kit...* lays out your own kit, by mouse, keys or touch, from the next round on. The owner and administrators also have *Change Items...* there: the match starts anew and everyone comes back by themselves. Both fighters still get the same things. Setting up a server's kit no longer changes your own kit for the bot.
- **3, 2, 1, Fight!** came several times over each, because every message from the server started the animation again. Each now comes once.
- **Players jumping a few blocks:** where a slow host missed some of its beats, others stood still and then leapt. They now go on smoothly after the pause.
- **Chat** opens the moment its key goes down; on slow devices the first letters could be lost.

(to follow when the last runs are through) <!--ONLINE-->

## 6. Test results

(to follow when the last runs are through) <!--TESTS-->

## 7. Speed and memory

(to follow when the last runs are through) <!--PERF-->

## 8. Known limits

- The sky still ends at 255 (Java: 319), and there are no lush or dripstone caves and no Deep Dark: not part of this stage.
- Boats are not in Java Edition in this form; their looks, speeds and recipes are this game's own.
- Very large animals lying down or grazing sink up to a quarter of a block into the ground.
- Sounds: not heard by me (see above).
- Controllers need a browser that offers them as "standard"; most do. Firing several at once for several players on one screen is not supported.

## 9. Files

(to follow when the last runs are through) <!--FILES-->
