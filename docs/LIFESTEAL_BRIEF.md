# Lifesteal, server rules and screen helpers (asked for on 24 December 2026)

In the player's own words:

> Add a LIFESTEAL mode like yk how there creative hardcore(which needs to be added to servers) etc add LIFESTEAL, if you kill skneone you get an extra heart they lose one, if you die normally no loss, if you die to someone you lose a heart, 0 hearts and your banned, max 20 hearts from one person, also for survival modes add a setting for mace limit when maces are added., if I put 1 for example, after 1 mace is crafted, no other maces can be, and also a border, option so if I put 2000, that means in every direction you can't go past 2000 blocks even from up or underground no matter what, and also a combat logging setting, so if your engaged in combat with a player, for 15 seconds you can't leave or you die there and lose a heart, and it'll warn you, and on the side of your screen or somewhere small and neat it shows you are in combat and the 15 sec timer, and a hide/show option for it, also for potions something that shows how long it is, and also an option to hide and show on the left side of your screen your armor durability in a clean way, and in options an option for low fire, which makes fire much lower and less anoyying.

Later the same day: "LIFESTEAL hardcore servers will be same update as stage 9". So they go live together with Stage 9 (`STAGE9_BRIEF.md`), which starts when the player says "continue".

## As a list

1. **Lifesteal mode** for servers. Killing a player: one heart more, and they have one less. Dying in any other way: no loss. At 0 hearts: banned from that server. Never more than 20 hearts.
2. **Hardcore mode** for servers.
3. **Border** setting: so many blocks each way from the middle, at every height, however one tries.
4. **Combat logging** setting: 15 seconds after a hit between players, leaving means dying there (and losing a heart in Lifesteal). A warning, and a small neat timer on the screen that can be hidden.
5. **Mace limit** setting for survival modes: after so many maces are crafted, no more can be. To come with maces, which the game does not have yet.
6. **Potion effects** show how long they last.
7. **Armor durability** on the left of the screen, can be shown or hidden.
8. **Low fire** option: flames on the screen much lower.

## What was decided where the wish left it open

- **Modes:** `lifesteal` and `hardcore` join survival, creative and PvP practice as modes of a server (`ServerRules.mode`). Lifesteal always has player combat on.
- **Hearts** belong to the player's data on that world: 10 to begin with, 1 to 20. Killing counts by hand, by arrow and whatever else a player throws, and when somebody dies of anything within 5 seconds of a player's hit (Java's kill credit), so nobody jumps off a cliff to save a heart. At 20 the killer gains nothing, the dead still lose one. Changing the server to another mode keeps the hearts for when it is changed back, and everybody has ten meanwhile.
- **No hearts left:** banned without an end, by "Out of hearts". Whoever is let back in by the owner begins with ten. The owner cannot be shut out of their own server: they watch as a spectator, until they put themselves back to survival.
- **Hardcore server:** Hard, locked; one life, then a spectator there. The owner can bring somebody back with the mode button in the list of players.
- **Border:** measured from the middle of the map (0, 0), as the coordinates on the screen show it: with 2000, x and z stay within -2000 and 2000 in every dimension and at every height. A shimmering wall near it. The server has the last word: riding, boats, portals, spectators and pushes end inside as well, and nothing is built or broken beyond it.
- **Combat logging:** any hit between two players puts both in combat for 15 seconds, begun anew with every hit. Leaving by the menu asks first, then kills on the spot: things drop there, and it counts as a kill by the other. A lost connection (or a closed page) leaves the body standing until the time is up; back before that, nothing is lost, else it dies. Kicks, bans and restarts of the server never count.
- **Mace limit** comes together with maces.
- **On the screen:** combat timer, potion timers and armor durability are shown unless hidden in Options; low fire is off unless chosen.
