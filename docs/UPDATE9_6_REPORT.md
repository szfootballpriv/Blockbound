# Update 9.6

Single-player was drowning in animals. Since Update 9.3 a world of one's own had twice as many on new land, with no end to it where chunk after chunk is good land: a new superflat world held 1,162 mobs in sight and a normal one about 600, and their thinking took most of the page's time.

## What is different

- **New land stops getting animals at about two a chunk.** Java has about 0.4, so there are still far more than in Minecraft. Servers were hardly ever above that and stay as they were.
- **When the page finds it hard to keep up, mobs far from you have fewer turns**, step by step, as servers have done since Update 9.4. Nothing within 16 blocks of you is ever slowed, nor a fight within 40, nor what you ride.
- Animals already living in your worlds stay. The second change helps there too.

## Measured

In a browser without a graphics card, Render Distance 8, seed 1234, both kinds of world open at the same time, 12 seconds each; first and second run:

| | Update 9.5 | Update 9.6 |
|---|---|---|
| Superflat: mobs | 1,162 | 624 / 619 |
| Superflat: the game's own time per tick (it has 50 ms) | 44.7 / 43.8 ms | 5.2 / 5.7 ms |
| Superflat: pictures in 12 s | 16 / 10 | 101 / 119 |
| Normal: mobs | about 605 | 415 / 413 |
| Normal: the game's own time per tick | 26 / 23.9 ms | 3 / 4 ms |
| Normal: pictures in 12 s | 16 / 11 | 182 / 164 |

The 9.6 column was measured on the Stage 10 branch with the same change, not on this one. A real computer draws many times more pictures than this machine; the gain there was not measured, and will be smaller where the computer kept up before.

## Tests

Runs of this version:
- rules and network tests: 2,084 of 2,084 passed;
- browser tests: 53 parts, 132 tests, all passed. The parts about playing online and 12 others, most of them for phones, were not in that run; they were run for Update 9.7, which contains this one.
