# Update 8.7: Smoother Online Play, Clips and Animal Fights

**Read this first.** All browser tests ran in headless Chromium on a computer without a graphics card. They show that things work and
what is on the screen; they say nothing about the frame rate on your own devices. No real phone was used, and I cannot hear. "The free
server" below is a copy of the server on this computer, held to a tenth of a processor, which is what Render's free plan gives. It is not
your real one, and the line between you and the United States is not in it.

## 1. Online: less lag

| On a tenth of a processor | Live before this update | Now |
| --- | --- | --- |
| Joining a server that already has a world | 76 s | 47 s the first time after the update, 11 to 13 s from then on |
| Steps of the world a second, one player (20 is full speed) | 12 to 14 with about 80 mobs | mostly 19 to 20 after the first 20 seconds, once 13, with about 100 mobs |

- **Joining:** land around the spawn and around where players left is stored, so it is not made anew each time. While everybody is still on the way in, the world goes slower and the land comes sooner.
- **Every step costs less:** animals and monsters that only stand about more than 48 blocks from everybody have their turn every fourth step; one that stands still in a world that has not changed is not worked out again; all messages of a step go out as one.
- **Mounts, boats, submarines and happy ghasts answer at once.** The page moves them by the server's rules and the server agrees, tried with 280 ms there and back. Before, every key had to travel to the server and back first.
- **Blocks:** breaking and placing many quickly is confirmed in the right order.
- **What this cannot change:** your server stands in the western United States. From the UAE or Italy each message travels a long way. Moving it to Frankfurt is the next step, and needs about ten minutes of yours.

## 2. FPS

- Whole blocks are drawn without the see-through test, land behind you or behind hills waits its turn, the crosshair and the shimmer of enchanted items no longer repaint the page, and the game settles on a picture size it can hold.
- No numbers from here: this computer has no graphics card. You wrote that the FPS is fine now.

## 3. Clips

- Options > Clips: off, or the last 16 seconds, 30 seconds, 1, 3 or 5 minutes. Press **K** (it can be changed), or Save Clip in the pause menu, and that stretch is saved as an MP4 video with its sound.
- Where a browser cannot record, the setting says Not Available.

## 4. Animals

**There are about three times as many.** In 39 new worlds there were on average 22 animals around the start before, and 69 now. Land you have not changed gets them too, and where they run out, new ones come. No lion, hippo, bison or other wild animal that can kill is born within 40 blocks of a world's starting point: in the first try, one new player in about forty was killed in the first minute, and that is why. They can still wander in.

**Fights.** Now and then an animal picks a fight with a rival. Lions, tigers, crocodiles and sharks do it often (every three to six minutes at the most) and from up to 16 blocks away, and they strike first. The others do it seldom (every seven to thirteen minutes) and only when a rival comes close.

| Animal | Goes for | Its own kind |
| --- | --- | --- |
| Lion (with up to two of its pride) | hyena, leopard, cheetah, tiger, crocodile, bear | two males |
| Tiger | leopard, lion, bear, crocodile, gorilla | any two |
| Crocodile | lion, tiger, leopard, cheetah, hyena | any two |
| Shark | crocodile, dolphin | any two |
| Leopard | cheetah, hyena | any two |
| Hyena (with its pack; a lion only from five on) | cheetah, leopard, lion | - |
| Bear | tiger, hyena, wolf | any two |
| Hippo | crocodile, lion | any two |
| Gorilla | leopard, tiger | a young male or a driven-out silverback challenges the leader; two leaders |
| Elephant | lion, hyena | two bulls |
| Bison | bear, wolf | any two |

- **Not every meeting is a fight.** Two of a kind, two bears for example, fight one time in three; the other times they only rear up and roar at each other. Lions, tigers, crocodiles and sharks always go for another kind, the rest one time in two. When two of a kind fight, either can get the first blow in.
- Whoever has had enough runs, and the winner lets it go and roars after it. Two of a kind stop when one is down to half its health, so both live. Between different kinds some do die.
- Pets, animals with a name or on a lead, young ones, parents and their children, and the badly hurt are left alone. It happens on Peaceful too, and only where a player is within 64 blocks.
- What they hunt to eat, and how they defend their young, is as before.

**Gorilla troops.** The silverback leads: the troop keeps to him, and only he has young. About a third of the others are blackbacks, young males with a crest and a dark back. Once in ten to twenty minutes one of them may challenge him. In 40 tried challenges the young male won 16. Whoever wins leads, his back turns silver, and he beats his chest. A beaten silverback keeps away from the troop and may come back after a day to try again. When a leader dies, the nearest male takes over.

**Lions.** Males have a mane, females have none, and only a male and a female have cubs, also when you feed them. Every pride comes with at least one of each.

**Healing.** Eating gives health back, one point a second while nothing is hurting it: a whole meal up to 60 % of its health, a bite 25 %. Farm animals too: fed by hand 40 %, grazing 25 %. A hurt animal takes food even when it is not in the mood for young.

**Meat.** Nine animals leave meat of their own.

| Meat | Pieces | Raw, hunger points | Cooked |
| --- | --- | --- | --- |
| Lion, Tiger | 1 to 3 | 3 | 7 |
| Bear | 2 to 4 | 3 | 8 |
| Elephant | 5 to 9 | 4 | 8 |
| Giraffe | 2 to 5 | 3 | 7 |
| Bison | 2 to 5 | 3 | 8 |
| Hippo | 3 to 6 | 4 | 8 |
| Crocodile | 2 to 3 | 2 | 6 |
| Shark | 2 to 4 | 2 | 6 |

- **Raw it is as bad for you as raw chicken:** three times in ten you get Hunger for 30 seconds. Cooked in a furnace or on a campfire it is safe.
- **Animals eat it.** Lions, tigers, leopards, cheetahs and crocodiles go for meat on the ground when hungry or hurt, bears and hyenas always, sharks when it lies in the water. None eats its own kind. You can also feed it to them, and to wolves.
- A hunter eats from what it killed, a piece for each of its pride, and the rest stays for others.
- Bison no longer leave beef, and sharks leave shark meat and at most one fish.

## 5. The smaller things you asked for

- **Leaves** look full when you look into a tree, also with Fancy Leaves off.
- **Fullbright:** an option that shows everything as in full light. It changes nothing for others or for monsters.
- **Mouse buttons in the key binds:** left, right, middle and the two at the side. Choosing a side button no longer makes the browser go back a page.
- **Spears in PvP:** in the kit editor against the bot and for PvP servers. The bot charges and jabs with them.

## 6. Tests

| What | Result |
| --- | --- |
| Rules and network tests | 1765: 1762 passed in the full run, 3 failed |
| Browser tests, desktop | 141: 135 passed in the full run, 6 failed |
| Browser tests, phone size | 29 of 29 passed |
| Network tests on PostgreSQL, the kind of database your real server uses | all passed, on the last version |

**All nine that failed pass now.** For each I looked for the cause before touching the test, and none was a fault in the game:

- *Two container screen tests* ran out of time: a computer without a graphics card draws the world slowly at 2560x1440, and I had other heavy work running beside them. They now draw the world behind the screens coarsely, and take 6 minutes instead of more than 10.
- *Crosshair* and *texture pictures:* the crosshair is painted in another way since the FPS work, and the test still looked for the old one; it now looks at the picture itself. The texture test had the words "Click to play" in one picture and not in the other.
- *Lion family:* it took any young animal of the world for the cub, and there are three times as many animals now. The picture of the failed run shows that the cub was not born yet.
- *Rain:* it waited a fixed time for the sky to clear; on a busy computer the game's clock runs behind.
- *World generation speed, the Nether's clock, happy ghast:* two measured time while the computer was busy, and one ghast had turned away before it was mounted.

After that run I changed one thing in the game: only a lion and a lioness have cubs (your message). On that last version I ran again every rules and network test (1768), the 7 animal tests and all 37 online browser tests, and at the end every one of them passed. Four did not at first:

- *Feeding two animals until they have young* took two lions at random, both of the same sex, and your new rule rightly gave them no cubs.
- *Two network tests* never reached the test database, because I had given them the wrong port.
- *Two players and a bear in a cave:* the bear lost health, most likely to falling gravel, which the picture of that run shows in the ceiling. To find out I dug the same cave in 60 other worlds: gravel or lava came in and hurt the bear in 2 of them, and in none when the cave was dug out of solid stone, as the test does now.

The other browser tests were not repeated on that last version. Saving the world while you play caused no stutter that could be measured.

## 7. Not done

- The server is still in the United States (see 1).
- Lifesteal is the next update after the move.
