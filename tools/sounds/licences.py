"""Who made each recording and on what terms. A file that no line here covers cannot be used: the build stops."""
import functools, os, re

CC0 = ('CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/')
BY3 = ('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/')
BY4 = ('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/')
MIT = ('MIT', 'https://opensource.org/licenses/MIT')
FS = 'https://freesound.org/people/'
OGA = 'https://opengameart.org/content/'

# (pattern of the path, author, licence, where it comes from)
RULES = [
    (r'^Meta-open-sound/corpora/oculus-audio-pack/', 'Oculus VR, LLC ("Oculus Audio Pack 01")', BY4, 'https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/'),
    # Minetest Game (mods/*/license.txt)
    (r'^minetest_game/.*/default_dig_metal', 'yadronoff', BY3, FS + 'yadronoff/sounds/320397/'),
    (r'/default_dug_metal', 'Iwan Gabovitch (qubodup)', CC0, 'https://opengameart.org/users/qubodup'),
    (r'/default_metal_footstep', 'mypantsfelldown', CC0, FS + 'mypantsfelldown/sounds/398937/'),
    (r'/default_place_node_metal', 'Ogrebane', CC0, OGA + 'wood-and-metal-sound-effects-volume-2'),
    (r'^minetest_game/.*/default_tool_breaks', 'HerbertBoland', BY3, FS + 'HerbertBoland/sounds/33206/'),
    (r'/default_water_footstep', 'AGFX', BY3, FS + 'AGFX/packs/1253/'),
    (r'/default_dig_snappy', 'blukotek', CC0, FS + 'blukotek/sounds/251660/'),
    (r'/default_chest_(open|close)', 'sofar, from sounds by Sevin7, Percy Duke, kingsamas, bulbastre and Yoyodaman234', BY3, FS + 'Percy%20Duke/sounds/23448/'),
    (r'^minetest_game/.*/default_snow_footstep', 'Ryding', CC0, FS + 'Ryding/sounds/94337/'),
    (r'^minetest_game/.*/default_item_smoke', 'Ferk', CC0, 'https://opengameart.org/users/bart'),
    (r'/player_damage', 'sonictechtonic', BY3, FS + 'sonictechtonic/sounds/241872/'),
    (r'/default_dig_choppy', 'Sheyvan', CC0, FS + 'Sheyvan/sounds/476113/'),
    (r'/default_gravel_(dig|dug)', 'lolamadeus', CC0, FS + 'lolamadeus/sounds/179341/'),
    (r'/default_dig_cracky', 'Benboncan', BY3, FS + 'Benboncan/sounds/71823/'),
    (r'/default_hard_footstep', 'Erdie', BY3, FS + 'Erdie/sounds/41579/'),
    (r'/default_sand_footstep', 'worthahep88', CC0, FS + 'worthahep88/sounds/319224/'),
    (r'/default_ice_dig', 'dheming', BY3, FS + 'dheming/sounds/268023/'),
    (r'/default_ice_footstep', 'InspectorJ', BY3, FS + 'InspectorJ/sounds/416967/'),
    (r'/default_ice_dug', 'Angel_Perez_Grandi', BY3, FS + 'Angel_Perez_Grandi/sounds/49190/'),
    (r'/default_furnace_active', 'iankath', CC0, FS + 'iankath/sounds/173991/'),
    (r'/default_break_glass', 'cmusounddesign, Tomlija and lsprice', BY3, FS + 'cmusounddesign/sounds/71947/'),
    (r'/doors_door_open', 'CGEffex', BY3, FS + 'CGEffex/'),
    (r'/doors_door_close', 'bennstir', BY3, FS + 'bennstir/'),
    (r'/doors_fencegate_open', 'mhtaylor67', CC0, FS + 'mhtaylor67/sounds/126041/'),
    (r'/doors_fencegate_close', 'BarkersPinhead and rivernile7', BY3, FS + 'BarkersPinhead/sounds/274807/'),
    (r'/doors_steel_door', 'HazMatt', BY3, FS + 'HazMattt/sounds/187283/'),
    (r'/doors_glass_door', 'SkeetMasterFunk69', CC0, FS + 'SkeetMasterFunk69/sounds/235546/'),
    (r'/carts_cart_moving', 'YleArkisto', BY3, FS + 'YleArkisto/sounds/253159/'),
    (r'/env_sounds_water', 'Yuval', CC0, FS + 'Yuval/sounds/197023/'),
    (r'/env_sounds_lava', 'Halion', CC0, FS + 'Halion/sounds/17785/'),
    (r'/fire_small', 'dobroide', BY3, FS + 'dobroide/sounds/4211/'),
    (r'/fire_(large|fire)', 'Dynamicell', BY3, FS + 'Dynamicell/sounds/17548/'),
    (r'/fire_flint_and_steel', 'Benboncan', BY3, FS + 'Benboncan/sounds/66457/'),
    (r'^minetest_game/.*/tnt_explode', 'steveygos93', CC0, 'https://freesound.org/s/80401/'),
    (r'^minetest_game/.*/tnt_ignite', 'theneedle.tv', CC0, 'https://freesound.org/s/316682/'),
    (r'^minetest_game/.*/tnt_gunpowder_burning', 'frankelmedico', CC0, 'https://freesound.org/s/348767/'),
    # VoxeLibre (LICENSE-media.md and the mods' own notes)
    (r'/player_falling_damage', 'Adam_N', CC0, FS + 'Adam_N/sounds/346692/'),
    (r'/default_place_node_lava', 'Michel Baradari', BY3, OGA + 'lava-splash'),
    (r'/mcl_bows_bow_shoot', 'JoeDinesSound', CC0, FS + 'JoeDinesSound/sounds/534942/'),
    (r'/mcl_bows_hit_other', 'JoeDinesSound', CC0, FS + 'JoeDinesSound/sounds/534952/'),
    (r'/mcl_bows_hit_player', 'tim.kahn', BY3, FS + 'tim.kahn/sounds/38495/'),
    (r'/mcl_armor_(un)?equip_diamond', 'juryduty', CC0, FS + 'juryduty/sounds/180231/'),
    (r'/mcl_armor_(un)?equip_iron', 'mitchanary', CC0, FS + 'mitchanary/sounds/506148/'),
    (r'/mcl_armor_(un)?equip_(leather|chainmail)', 'artisticdude', CC0, OGA + 'rpg-sound-pack'),
    (r'/slimenodes_', 'VoxeLibre contributors', MIT, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'/mesecons_noteblock_bass_drum', 'Mattc90', CC0, FS + 'Mattc90/sounds/264285/'),
    (r'/mcl_potions_', 'VoxeLibre contributors', CC0, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'/mcl_throwing_snowball_impact_soft', 'YleArkisto', BY3, FS + 'YleArkisto/sounds/258144/'),
    (r'/mcl_throwing_snowball_impact_hard', 'Julien Matthey', CC0, FS + 'Julien%20Matthey/sounds/167080/'),
    (r'/mcl_throwing_egg_impact', 'dav0r', CC0, FS + 'dav0r/sounds/176760/'),
    (r'/mcl_throwing_throw', 'kretopi', CC0, FS + 'kretopi/sounds/406405/'),
    (r'/mcl_fishing/', "You're Perfect Studio and tran5ient", CC0, OGA + 'fisheefects'),
    (r'/mcl_portals_teleport', 'FreqMan and Wuzzy', BY3, FS + 'FreqMan/sounds/32541/'),
    (r'/mcl_portals_open_end_portal', 'Johnnie_Holiday', CC0, FS + 'Johnnie_Holiday/sounds/546571/'),
    (r'/mcl_tools_shears_cut', 'SmartWentCody', BY3, FS + 'SmartWentCody/sounds/179015/'),
    (r'^VoxeLibre/.*/tnt_explode', "Jose Ortiz 'MindChamber'", CC0, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'^VoxeLibre/.*/tnt_ignite', 'Ned Bouhalassa', CC0, FS + 'Ned%20Bouhalassa/sounds/8320/'),
    (r'/mobs_mc_chicken_lay_egg', 'PilzAdam and Wuzzy', CC0, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'/mobs_mc_chicken_child', 'AGFX', CC0, FS + 'AGFX/sounds/43380/'),
    (r'/mobs_mc_chicken_', 'evsecrets', CC0, FS + 'evsecrets/sounds/346961/'),
    (r'/green_slime_(damage|attack)', 'RandomationPictures', CC0, FS + 'RandomationPictures/sounds/138481/'),
    (r'/green_slime_', 'Dr. Minky', BY3, FS + 'DrMinky/sounds/'),
    (r'/mobs_mc_cow_hurt', 'Bird_man', CC0, FS + 'Bird_man/packs/16972/'),
    (r'/mobs_mc_cow_milk', 'Klaraschick', CC0, FS + 'Klaraschick/sounds/415312/'),
    (r'/mobs_mc_cow_mushroom_stew', 'Hitrison', BY3, FS + 'Hitrison/sounds/251411/'),
    (r'/mobs_mc_cow\.', 'Zozzy', CC0, FS + 'Zozzy/sounds/59245/'),
    (r'/mobs_mc_(endermite|zombiepig|enderman_teleport)_', 'rubberduck', CC0, OGA + '80-cc0-creature-sfx'),
    (r'/mobs_mc_enderman_random', 'Soundscapes55', CC0, FS + 'Soundscapes55/sounds/434973/'),
    (r'/mobs_mc_enderman_(death|hurt)', 'griffinjennings', BY3, FS + 'griffinjennings/sounds/463972/'),
    (r'/mobs_sheep', 'Blender Foundation', BY3, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'/vl_elemental_fire_hurt', 'thefilmbakery', CC0, FS + 'thefilmbakery/sounds/137836/'),
    (r'/vl_elemental_fire_', 'daufinsyd', MIT, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'/mobs_mc_squid_(hurt|death)', 'qubodup', BY3, OGA + 'slime-monster'),
    (r'/mobs_mc_(squid_flop|snowman_hurt\.1)', 'kyles', CC0, FS + 'kyles/sounds/450830/'),
    (r'/(mobs_fireball|mobs_mc_cat_idle\.1|mobs_mc_llama\.|mobs_pig|mobs_pig_angry|mobs_sandmonster)', 'TenPlus1', MIT, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'/mobs_mc_spider_hurt', 'Darsycho', CC0, FS + 'Darsycho/sounds/505185/'),
    (r'/mobs_mc_spider_', 'columbia23', BY3, FS + 'columbia23/sounds/395395/'),
    (r'/mobs_mc_zombie_growl', 'Under7dude', CC0, FS + 'Under7dude/sounds/163445/'),
    (r'/mobs_mc_zombie_(death|hurt)', 'haratman', CC0, FS + 'haratman/sounds/393749/'),
    (r'/mcl_totems_totem', 'Spennnyyy', CC0, FS + 'Spennnyyy/sounds/323502/'),
    (r'/mobs_mc_skeleton_random', 'Baŝto and kantouth', BY3, OGA + 'walking-skeleton'),
    (r'/mobs_mc_skeleton_death', 'spookymodem', CC0, FS + 'spookymodem/sounds/202091/'),
    (r'/mobs_mc_skeleton_hurt', 'Cribbler', CC0, FS + 'Cribbler/sounds/381859/'),
    (r'/mobs_mc_horse_(random\.1|death)', 'GoodListener', BY3, FS + 'GoodListener/sounds/322454/'),
    (r'/mobs_mc_horse_random\.2', 'ERH', BY3, FS + 'ERH/sounds/32043/'),
    (r'/mobs_mc_donkey_random\.2', 'JarredGibb', CC0, FS + 'JarredGibb/sounds/233131/'),
    (r'/mobs_mc_donkey_', 'Garuda1982', BY3, FS + 'Garuda1982/sounds/539505/'),
    (r'/mobs_mc_creeper_death', 'j1987', CC0, FS + 'j1987/sounds/111325'),
    (r'/mobs_mc_bat_idle', 'suonho', BY3, FS + 'suonho/sounds/59344/'),
    (r'/mobs_mc_bat_', 'toefur', CC0, FS + 'toefur/sounds/288941/'),
    (r'/mobs_mc_cat_hiss', 'cmusounddesign', BY3, FS + 'cmusounddesign/sounds/71899/'),
    (r'/mobs_mc_cat_idle\.2', 'SelsRoyalNavy', CC0, FS + 'SelsRoyalNavy/sounds/427081/'),
    (r'/mobs_mc_ocelot_hurt', 'ebcrosby', BY3, FS + 'ebcrosby/sounds/332979/'),
    (r'/mobs_mc_wolf_take_bone', 'cliftonmcarlson', CC0, FS + 'cliftonmcarlson/sounds/392883/'),
    (r'/mobs_mc_wolf_', 'Hybrid Dog', CC0, 'https://github.com/HybridDog/dogblocks/'),
    (r'/mobs_mc_magma_cube_attack', 'kbnevel', CC0, FS + 'kbnevel/sounds/119863/'),
    (r'/mobs_mc_magma_cube_', 'LukeIRL', BY4, FS + 'LukeIRL/sounds/176123/'),
    (r'/mobs_mc_animal_eat_generic', 'InspectorJ', BY3, FS + 'InspectorJ/sounds/429591/'),
    (r'/mobs_mc_bear_(random|growl)', 'tbsounddesigns', BY3, FS + 'tbsounddesigns/sounds/416853/'),
    (r'/mobs_mc_bear_', 'YleArkisto', BY3, FS + 'YleArkisto/sounds/249441/'),
    (r'/mobs_mc_rabbit_random', 'Alshred', CC0, FS + 'Alshred/sounds/403773/'),
    (r'/mobs_mc_rabbit_', 'kessir', CC0, FS + 'kessir/sounds/372075/'),
    (r'/vl_witch_', 'DarkReaven and Herowl', CC0, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'/mobs_mc_guardian_random\.1', 'pointparkcinema', CC0, FS + 'pointparkcinema/sounds/407252/'),
    (r'/mobs_mc_guardian_(random|hurt)', 'nornalbion', BY3, FS + 'nornalbion/sounds/195733/'),
    (r'/mobs_mc_guardian_death', 'TheBuilder15', CC0, FS + 'TheBuilder15/'),
    (r'/mobs_mc_creeper_hurt', 'themightyglider', CC0, 'https://opengameart.org/users/themightyglider'),
    (r'/mcl_bells_bell_stroke', 'VoxeLibre contributors', CC0, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'/mobs_mc_(villager|pillager|vex|axolotl)', 'VoxeLibre contributors', CC0, 'https://github.com/VoxeLibre/VoxeLibre'),
    (r'^animalia/sounds/', 'ElCeejo (animalia)', MIT, 'https://github.com/ElCeejo/animalia'),
]
RULES = [(re.compile(p), a, l, u) for p, a, l, u in RULES]
# Left out on purpose, whatever else a line above says: share-alike or LGPL terms, terms not stated, or doubtful origin.
BANNED = re.compile(r'mobs_eerie|extra_mobs_hoglin|mobs_mc_silverfish|ender_dragon|mobs_mc_parrot|mcl_sounds_|pedology|lightning_thunder|weather_rain'
                    r'|equip_generic|dig_crumbly|dig_oddly|dug_node|grass_footstep|gravel_footstep|place_node\.|place_node_hard|wood_footstep|dirt_footstep|glass_footstep'
                    r'|xpanes_|7-ghast|pillager_sounds|5-pillager', re.I)


@functools.lru_cache(maxsize=None)
def table(root, repo):
    """OpenGameArt mirrors: author and page of each folder, from the README of the mirror."""
    import subprocess
    text = subprocess.run(['git', '-C', os.path.join(root, repo), 'show', 'HEAD:README.md'], capture_output=True, text=True, check=True).stdout
    return {f: (a, u) for f, a, u in re.findall(r'<a href="([^"/]+)">[^<]*</a></b><br><sub>by (.+?) · <a href="([^"]+)">source', text)}


def of(root, path):
    """(author, licence, licence page, source page) of a file, or a complaint."""
    if BANNED.search(path):
        raise SystemExit(f'not allowed: {path}')
    if path.startswith('z-opengameart-'):
        repo, folder = path.split('/')[:2]
        a, u = table(root, repo)[folder]
        return (re.sub('<[^>]+>', '', a), *CC0, u)
    for p, a, l, u in RULES:
        if p.search(path):
            return (a, *l, u)
    raise SystemExit(f'no licence known for {path}')
