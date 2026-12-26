# What Java Edition has, and what BLOCKBOUND has

The aim is that BLOCKBOUND holds everything of Minecraft: Java Edition, added stage by stage. This list is made by a
tool from Java's own registries (version 26.4.1): `npx vitest run -c tools/vitest.config.ts parity` writes it anew.
It compares **names**: a tick says that everything of a kind is there, not that each of its details was compared.
A thing is only called finished once it is built and tested; the reports of the stages say what was tested and how.

| | Kind | Here | In Java | |
|---|---|---|---|---|
| ☐ | Blocks | 1104 | 1311 | 84.2 % |
| ☐ | Items | 1426 | 1686 | 84.5 % |
| ☐ | Creatures and other entities | 128 | 163 | 78.5 % |
| ☑ | Biomes | 68 | 68 | 100 % |
| ☑ | Structures | 52 | 52 | 100 % |
| ☐ | Effects | 38 | 41 | 92.6 % |
| ☑ | Potions | 48 | 48 | 100 % |
| ☐ | Enchantments | 39 | 43 | 90.6 % |
| ☐ | Game rules | 47 | 59 | 79.6 % |
| ☐ | Music discs | 13 | 23 | 56.5 % |
| ☑ | Armor trims | 18 | 18 | 100 % |
| ☑ | Trim materials | 11 | 11 | 100 % |
| ☐ | Banner patterns | 40 | 43 | 93 % |
| ☑ | Villager professions | 15 | 15 | 100 % |
| ☐ | Commands | 51 | 94 | 54.2 % |

## Missing

### Blocks: 207 missing

`beacon`, `*_bed` (15), `*_candle` (16), `*_candle_cake` (16), `*_concrete` (16), `*_concrete_powder` (16), `*_concrete_slab` (16), `*_concrete_stairs` (16), `*_glazed_terracotta` (16), `*_stained_glass_pane` (16), `cake`, `candle_cake`, `chiseled_bookshelf`, `chiseled_soulshale`, `cocoa`, `copper_bars`, `copper_chain`, `copper_lantern`, `copper_torch`, `copper_wall_torch`, `crafter`, `ender_chest`, `*copper_bars` (7), `*copper_chain` (7), `*copper_lantern` (7), `*lightning_rod` (7), `jigsaw`, `lava_cauldron`, `light`, `lightning_rod`, `petrified_oak_slab`, `potted_*` (11), `powder_snow_cauldron`, `scaffolding`, `straw_bed`, `structure_block`, `structure_void`, `test_block`, `test_instance_block`

### Items: 260 missing

`*_boat` (11), `*_chest_boat` (11), `armor_stand`, `barrier`, `beacon`, `*_bed` (15), `*_bundle` (16), `*_candle` (16), `*_concrete` (16), `*_concrete_powder` (16), `*_concrete_slab` (16), `*_concrete_stairs` (16), `*_cushion` (16), `*_glazed_terracotta` (16), `*_stained_glass_pane` (16), `*_egg` (2), `bundle`, `cake`, `carrot_on_a_stick`, `chiseled_bookshelf`, `chiseled_soulshale`, `cocoa_beans`, `copper_bars`, `copper_chain`, `copper_lantern`, `copper_torch`, `crafter`, `creeper_banner_pattern`, `debug_stick`, `ender_chest`, `ender_dragon_spawn_egg`, `*copper_bars` (7), `*copper_chain` (7), `*copper_lantern` (7), `*lightning_rod` (7), `globe_banner_pattern`, `glow_item_frame`, `goat_horn`, `item_frame`, `jigsaw`, `knowledge_book`, `light`, `lightning_rod`, `mojang_banner_pattern`, `music_disc_11`, `music_disc_blocks`, `music_disc_chirp`, `music_disc_far`, `music_disc_mall`, `music_disc_mellohi`, `music_disc_stal`, `music_disc_strad`, `music_disc_wait`, `music_disc_ward`, `painting`, `petrified_oak_slab`, `scaffolding`, `spyglass`, `straw_bed`, `structure_block`, `structure_void`, `test_block`, `test_instance_block`, `trident`, `writable_book`, `written_book`

### Creatures and other entities: 35 missing

`*_boat` (11), `*_chest_boat` (11), `armor_stand`, `block_display`, `cushion`, `glow_item_frame`, `interaction`, `item_display`, `item_frame`, `mannequin`, `marker`, `painting`, `spawner_minecart`, `text_display`, `trident`

### Effects: 3 missing

`conduit_power`, `hero_of_the_village`, `raid_omen`

### Enchantments: 4 missing

`channeling`, `impaling`, `loyalty`, `riptide`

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
