# What Java Edition has, and what BLOCKBOUND has

The aim is that BLOCKBOUND holds everything of Minecraft: Java Edition, added stage by stage. This list is made by a
tool from Java's own registries (version 26.4.1): `npx vitest run -c tools/vitest.config.ts parity` writes it anew.
It compares **names**: a tick says that everything of a kind is there, not that each of its details was compared.
A thing is only called finished once it is built and tested; the reports of the stages say what was tested and how.

| | Kind | Here | In Java | |
|---|---|---|---|---|
| ☐ | Blocks | 1307 | 1311 | 99.6 % |
| ☐ | Items | 1645 | 1686 | 97.5 % |
| ☐ | Creatures and other entities | 162 | 163 | 99.3 % |
| ☑ | Biomes | 68 | 68 | 100 % |
| ☑ | Structures | 52 | 52 | 100 % |
| ☐ | Effects | 38 | 41 | 92.6 % |
| ☑ | Potions | 48 | 48 | 100 % |
| ☑ | Enchantments | 43 | 43 | 100 % |
| ☐ | Game rules | 47 | 59 | 79.6 % |
| ☐ | Music discs | 13 | 23 | 56.5 % |
| ☑ | Armor trims | 18 | 18 | 100 % |
| ☑ | Trim materials | 11 | 11 | 100 % |
| ☐ | Banner patterns | 40 | 43 | 93 % |
| ☑ | Villager professions | 15 | 15 | 100 % |
| ☐ | Commands | 51 | 94 | 54.2 % |

## Missing

### Blocks: 4 missing

`chiseled_soulshale`, `cocoa`, `copper_wall_torch`, `powder_snow_cauldron`

### Items: 41 missing

`*_bundle` (16), `*_egg` (2), `bundle`, `carrot_on_a_stick`, `chiseled_soulshale`, `creeper_banner_pattern`, `debug_stick`, `ender_dragon_spawn_egg`, `globe_banner_pattern`, `goat_horn`, `knowledge_book`, `mojang_banner_pattern`, `music_disc_11`, `music_disc_blocks`, `music_disc_chirp`, `music_disc_far`, `music_disc_mall`, `music_disc_mellohi`, `music_disc_stal`, `music_disc_strad`, `music_disc_wait`, `music_disc_ward`, `spyglass`, `writable_book`, `written_book`

### Creatures and other entities: 1 missing

`trident`

### Effects: 3 missing

`conduit_power`, `hero_of_the_village`, `raid_omen`

### Game rules: 12 missing

`elytra_movement_check`, `freeze_damage`, `global_sound_events`, `limited_crafting`, `locator_bar`, `max_minecart_speed`, `player_movement_check`, `raids`, `show_advancement_messages`, `spawn_patrols`, `spectators_generate_chunks`, `spread_vines`

### Music discs: 10 missing

`11`, `blocks`, `chirp`, `far`, `mall`, `mellohi`, `stal`, `strad`, `wait`, `ward`

### Banner patterns: 3 missing

`creeper`, `globe`, `mojang`

### Commands: 43 missing

`advancement`, `attribute`, `ban-ip`, `bossbar`, `compute`, `data`, `datapack`, `debug`, `dialog`, `fetchprofile`, `fillbiome`, `forceload`, `function`, `jfr`, `loot`, `pardon-ip`, `perf`, `place`, `posteffect`, `publish`, `recipe`, `reload`, `return`, `save-all`, `save-off`, `save-on`, `schedule`, `setidletimeout`, `spectate`, `stop`, `stopwatch`, `swing`, `team`, `teammsg`, `test`, `tick`, `tm`, `transfer`, `unpublish`, `version`, `waypoint`, `whitelist`, `worldborder`

### Not in these lists

- **Particles:** Not compared: this game draws its own particles, by event and not by name.
- **Paintings:** None yet: there are no paintings.
- **Stats:** Not compared: this game keeps its own, smaller set.
- **Advancements:** None yet: there are no advancements.
- **Recipes:** Not compared by name; what cannot be made here is mostly what is missing above.

## Here, but not yet all of it

- Caves tell their biome to fog, water, creatures and F3; the music is the same in all of the Overworld.
- Lids of chests do not open to the eye.
- Maps show water and land in their own colours, not in all of Java’s shades.
- Allays do not sit in the cages of mansions.
- A conduit is there, but gives no power yet.

## Only in BLOCKBOUND

Wild animals, the big boats, waypoints, clips and the gallery, companion bots, Bot PvP, Lifesteal and the Mods section
are this game's own and stay.
