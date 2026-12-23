"""The player: hands, body, food, fighting, armor, bows, experience; and the menus."""
import numpy as np
from dsp import SR, at, bell, fades, filt, mix, noise, resample, reverb, swell, tone
from recipe import E, group, same
from world import _file

group('player', 'player')

# ---- The body ----
# Java's hurt is a dull knock with a little crack in it, not a voice.
HURT = ['oc:FGHTImpt_PunchRegular_OS_0* r=1.35 d=.24 hp=90', 'og:thwack-sounds/thwack-0[267] g=-3 r=1.1 d=.2 lp=4000', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] g=-3 r=1.45 d=.18 lp=5000']
E('entity.player.hurt', 4, *HURT, d=0.3, L=-13, hp=130)
E('entity.player.death', 2, 'oc:FGHTImpt_PunchHarder_OS_0[14] r=1.05 d=.4 hp=80', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] g=-4 r=1.2 d=.3 lp=4500', d=0.5, f=0.2, L=-13)
E('entity.player.hurt_on_fire', 3, 'oc:FGHTImpt_PunchRegular_OS_0* r=1.35 d=.22 hp=90', 'mt:default_item_smoke g=-4 r=1.3 rj=.08 d=.35 lp=6500', d=0.42, f=0.18, L=-14)
E('entity.player.hurt_drown', 3, 'oc:FGHTImpt_PunchRegular_OS_0* r=1.1 d=.22 lp=1400', 'og:water-splash-and-sand-footsteps/drowning_0 #1-3 g=-3 r=1.2 d=.6', 'wt:bubble_0[12] g=-4 r=1.2', d=0.6, f=0.2, L=-14)
E('entity.player.hurt_sweet_berry_bush', 2, 'oc:VEGELeaf_MovementThroughBushes_OS_01 #1-2 d=.26 sh=3000,-9', 'og:thwack-sounds/thwack-0[25] g=-3 r=1.2 d=.18 lp=5000', d=0.32)
E('entity.player.small_fall', 3, 'oc:FEETHmn_ShoeWoodLand_OS_0* r=1.05 hp=80', 'og:dog-o-sfx/thump g=-4 r=1.1 rj=.08', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-3] g=-7 r=1.5 d=.14', d=0.28, hp=120)
E('entity.player.big_fall', 3, 'oc:FGHTImpt_PunchHarder_OS_0[1-4] r=1 d=.3 hp=70', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] g=-1 r=1.15 d=.34', 'oc:FEETHmn_ShoeWoodLand_OS_0* g=-3 r=.85', d=0.42, L=-13)
E('entity.player.burp', 3, 'oc:HMNBurp_Burp_OS_01 r=1.05 rj=.08', 'cr:burp_01 g=-7 r=1.1 d=.4', d=0.42, f=0.12, L=-15)
E('entity.generic.eat', 5, 'og:7-eating-crunches/crunch.[1-7] r=.85 rj=.05 d=.3 lp=4200', 'vl:mobs_mc_animal_eat_generic g=-8 r=.8 rj=.12 sh=3000,-12', d=0.3, f=0.1, L=-15)
E('entity.generic.drink', 4, lambda i: _gulp(i), 'og:squish-sounds-effects/squish_0[235] g=-13 r=.9 lp=2500 d=.16', d=0.3, f=0.1, L=-16)
E('item.honey_bottle.drink', 3, lambda i: resample(_gulp(i), .78), 'md:mud_1[0-4] g=-7 r=.85 lp=2000 d=.2', d=0.36, f=0.12, L=-16)


def _gulp(i):
    """A swallow: two drops of the voice of a bottle, the second lower (Helmholtz tones that slide)."""
    a = _file('og:bubble-sound-effects/bubbles-single%d' % (i % 3 + 1), 0, .3)
    b = _file('wt:bubble_0%d' % (i % 2 + 1), 0, .3)
    return mix(resample(a, [.85, .95, .8, 1][i]) * .8, at(filt(resample(b, [.75, .7, .85, .8][i]), 'low', 1800), .09) * .7)


# ---- Picking up and experience ----
def pop(i, f=520, d=0.075):
    """The pop of a thing picked up: a drop's rising tone, very short."""
    n = int(d * SR)
    t = np.arange(n) / SR
    k = f * (1 + 1.4 * (t / d) ** 1.4) * (1 + 0.04 * i)
    x = np.sin(2 * np.pi * np.cumsum(k) / SR) * np.exp(-((t - d * 0.32) / (d * 0.3)) ** 2)
    return fades(x, 0.004, 0.02)


E('entity.item.pickup', 3, lambda i: pop(i), 'og:pop-sounds/pop[24689] g=-3 r=1.15 lp=5000', d=0.1, L=-15)
E('entity.experience_orb.pickup', 4, lambda i: mix(bell(1760 * [1, 1.06, .94, 1.12][i], .42, .5, .13), .5 * at(bell(2637 * [1, 1.06, .94, 1.12][i], .36, .4, .1), .035)), 'r2:sfx100v2_glass_0[14] g=-10 r=1.5 lp=8000 d=.14', d=0.45, f=0.2, L=-15)
E('entity.player.levelup', 1, lambda i: reverb(mix(*[at(bell(f, 1.5, .55, .5) * g, t) for f, t, g in ((784, 0, .8), (988, .07, .7), (1175, .14, .7), (1568, .21, .9), (1976, .33, .45), (2349, .40, .35))]), 1.3, .35), d=2.0, f=0.9, L=-14)
E('entity.item.break', 3, 'mt:default_tool_breaks.* sh=4000,-9 r=.95', 'mw:wood_breaking_0[12] g=-6 r=1.1 d=.3 sh=4000,-9', 'mw:metal_hit_0[356] g=-9 r=1.1 d=.16 lp=6000', d=0.45, f=0.15)

# ---- Fighting ----
SWISH = 'oc:SWSH_Swoosh_OS_0[1-6]'
E('entity.player.attack.strong', 4, 'oc:FGHTImpt_PunchRegular_OS_0* r=1.25 d=.22 hp=90', SWISH + ' g=-9 r=1.7 d=.28 lp=6000', 'og:thwack-sounds/thwack-0[267] g=-5 r=1 d=.18', d=0.3)
E('entity.player.attack.weak', 4, 'cb:SmallImpact_0[1-3]* r=1.2 lp=2500', SWISH + ' g=-6 r=1.9 d=.22 lp=4000', d=0.24, L=-17)
E('entity.player.attack.nodamage', 4, SWISH + ' r=1.75 d=.26 lp=3800', 'og:dog-o-sfx/thump g=-9 r=1.5 rj=.1', d=0.27, L=-18)
E('entity.player.attack.knockback', 4, 'oc:FGHTImpt_Kick_OS_0* r=1.15 d=.26 hp=80', 'oc:FGHTImpt_PunchRegular_OS_0* g=-3 r=1 d=.24', SWISH + ' g=-9 r=1.3 d=.3 lp=5000', d=0.34, L=-13)
E('entity.player.attack.crit', 3, 'oc:FGHTImpt_PunchRegular_OS_0* r=1.4 d=.2 hp=90', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] g=-3 r=1.7 d=.18', 'og:20-sword-sound-effects-attacks-and-clashes/sword.[346] g=-9 r=1.1 d=.25 sh=4000,-9', d=0.32, L=-13)
E('entity.player.attack.sweep', 6, SWISH + ' r=1.25 d=.42', 'kr:knifeSlice* g=-7 r=.85 rj=.08 d=.4 sh=3500,-12', 'oc:WHSH_WhooshMedium_OS_0* g=-4 r=.9', d=0.45, f=0.18)
E('item.shield.block', 5, 'og:10-impactshield-blocks/impact.[1-9] r=1.1 d=.34', 'mw:wood_slam_0[1-4] g=-3 r=1.05 d=.24', 'mw:metal_hit_0[356] g=-12 r=.8 d=.16 lp=5000', d=0.38, f=0.14, L=-13)
E('item.shield.break', 3, 'mw:wood_breaking_0[12] r=.85 sh=3500,-9 d=.5', 'og:10-impactshield-blocks/impact.[25] g=-3', 'mw:wood_falling_0[2-4] g=-6 at=.12 d=.4', d=0.65, f=0.2, L=-13)
E('item.shield.raise', 3, 'kr:handleSmallLeather* r=.9 rj=.06', 'mw:wood_misc_0[58] g=-7 r=1.2 d=.12 lp=4000', d=0.2, L=-21)
E('enchant.thorns.hit', 3, 'og:thwack-sounds/thwack-0[25] r=1.35 d=.16', 'mw:wood_cracking_0* g=-4 r=1.2 d=.16 sh=3500,-9', 'cb:SmallImpact_0[1-3]* g=-3 r=1.4', d=0.24)

# ---- Bows, crossbows, things thrown ----
E('entity.arrow.shoot', 4, 'vl:mcl_bows_bow_shoot r=1 rj=.08 sh=4500,-7', 'oc:WHSH_WhooshSmall_OS_0* g=-3 r=.95', lambda i: _twang(110 * (1 + .05 * i), .16), d=0.32, f=0.12)
E('entity.arrow.hit', 4, 'vl:mcl_bows_hit_other r=1.15 rj=.1 d=.26 hp=80', 'mw:wood_hit_0[78] g=-3 r=1.5 d=.12', lambda i: _twang(210 * (1 + .08 * i), .2) * .5, d=0.32, f=0.12)
E('entity.arrow.hit_player', 1, lambda i: bell(1318, .5, .35, .16), 'ki:pluck_002 g=-9', d=0.5, f=0.25, L=-15)
E('item.crossbow.loading_start', 3, 'kr:creak3 r=.95 rj=.06 lp=5000', 'og:tree-creaking/tree_creak_0 #1-3 g=-3 r=1.5 d=.35', 'rp:lock_0* g=-9 r=.9 d=.2 lp=5000', d=0.42, f=0.12)
E('item.crossbow.loading_middle', 3, 'og:clock-wind-sounds/multiwind1 r=.9 rj=.06 d=.45 lp=5500 hp=350', 'kr:creak3 g=-5 r=1.15 rj=.06 lp=5000', d=0.42, f=0.12)
E('item.crossbow.loading_end', 3, 'rp:lock_0* r=.85 sh=3500,-9', 'mw:wood_misc_02 g=-3 r=.9 lp=5000', 'ku:click4 g=-3 r=.8 at=.09', d=0.36, f=0.1)
E('item.crossbow.quick_charge', 3, 'og:clock-wind-sounds/multiwind1 r=1.25 rj=.06 d=.3 lp=5500', 'rp:lock_0* g=-4 r=1.1 at=.1 sh=3500,-9', d=0.36, f=0.1)
E('item.crossbow.shoot', 4, 'vl:mcl_bows_bow_shoot r=.82 rj=.07 sh=4000,-9', 'mw:wood_slam_0[24] g=-4 r=1.25 d=.16', lambda i: _twang(82 * (1 + .05 * i), .2), 'oc:WHSH_WhooshMedium_OS_0* g=-7', d=0.36, f=0.14)
E('item.crossbow.hit', 3, 'vl:mcl_bows_hit_other r=.95 rj=.08 d=.3 hp=80', 'mw:wood_hit_0[78] g=-2 r=1.2 d=.14', d=0.32)
E('entity.snowball.throw', 3, 'vl:mcl_bows_bow_shoot r=.72 rj=.08 lp=3500 hp=200 d=.22', 'oc:WHSH_WhooshSmall_OS_0* g=-1 r=1 hp=250', d=0.24, L=-17)
E('entity.snowball.hit', 3, 'vl:mcl_throwing_snowball_impact_hard r=1.2 rj=.08 d=.3 lp=5000', 'oc:FEETHmn_ShoeSnowRun_OS_0* g=-5 d=.2', d=0.32, L=-17)
same('entity.egg.throw', 'entity.snowball.throw', 1.05)
E('entity.egg.crack', 3, 'vl:mcl_throwing_egg_impact r=1.05 rj=.08 d=.4 sh=3500,-9', 'og:squish-sounds-effects/squish_0[24] g=-8 r=1.2', d=0.42, f=0.15, L=-16)
same('entity.ender_pearl.throw', 'entity.snowball.throw', 0.92)
same('entity.splash_potion.throw', 'entity.snowball.throw', 0.85)
same('entity.experience_bottle.throw', 'entity.snowball.throw', 0.85)
E('entity.splash_potion.break', 3, 'oc:GLASBrk_GlassBottleBreak_OS_01 r=.98 rj=.06 d=.7 sh=3500,-14', 'mt:default_break_glass.* g=-5 r=1 d=.4 sh=3500,-14', 'wt:splash_0[68] g=-7 r=1.2 lp=5000', d=0.75, f=0.3)
E('entity.fishing_bobber.throw', 3, 'oc:SWSH_Swoosh_OS_0[1-3] r=1.6 d=.3 lp=5500', 'og:clock-wind-sounds/singlewind[1-3] g=-9 r=1.4 at=.05', d=0.36, L=-17)
E('entity.fishing_bobber.retrieve', 3, 'vl:reel r=1.3 rj=.08 d=.5 sh=4000,-9', 'wt:bubble_0[12] g=-8 r=1.4', d=0.5, f=0.15, L=-17)
E('entity.fishing_bobber.splash', 3, 'vl:watersplash r=1.1 rj=.08 d=.7 lp=7000', 'vl:bloop g=-7 r=1.5 rj=.08 d=.4', d=0.75, f=0.3)
E('item.spear.use', 3, 'kr:handleSmallLeather2 r=.9 rj=.07', 'og:20-sword-sound-effects-attacks-and-clashes/sword.[46] g=-9 r=.95 d=.3 sh=3500,-12', d=0.34, L=-17)
E('item.spear.attack', 4, 'oc:SWSH_Swoosh_OS_0[1-6] r=1.55 d=.26', 'kr:knifeSlice2 g=-9 r=1.1 rj=.1 d=.25 sh=3500,-12', d=0.28)
E('item.spear.hit', 4, 'og:thwack-sounds/thwack-0[267] r=.95 d=.2 lp=4500', 'oc:FGHTImpt_PunchRegular_OS_0* g=-2 r=1.2 d=.2 hp=90', 'mw:metal_hit_0[356] g=-9 r=1.1 d=.14 lp=6000', d=0.3)
E('item.spear.lunge', 3, 'oc:SWSH_Swoosh_OS_0[2-5] r=.95 d=.6', 'oc:WHSH_WhooshMedium_OS_0* g=-3 r=.7', d=0.6, f=0.25)


def _twang(f, tau):
    """A bowstring let go: a low string, dull, gone at once."""
    t = np.arange(int(.3 * SR)) / SR
    return sum(np.sin(2 * np.pi * f * k * t * (1 - .06 * np.minimum(t / .1, 1))) * np.exp(-t * k / tau * 1.5) / k ** 0.8 for k in range(1, 9)) * .1


# ---- Armor and other things put on ----
E('item.armor.equip_generic', 3, 'kr:cloth[124] r=1 d=.35', 'kr:handleSmallLeather* g=-4', d=0.36)
E('item.armor.equip_leather', 4, 'kr:handleSmallLeather* r=.9 rj=.06', 'kr:clothBelt* g=-4 r=.95 d=.4 sh=3000,-12', 'kr:dropLeather g=-3 r=1.1', d=0.42, f=0.14)
E('item.armor.equip_chain', 4, 'rp:chain_0* sh=2800,-15 d=.45 lp=8000 r=.92', 'oc:CLOTHMvmt_MovementWithGear_OS_0* g=0 d=.45 lp=5000', d=0.5, f=0.16)
E('item.armor.equip_iron', 4, 'vl:mcl_armor_equip_iron r=.95 rj=.07 sh=3500,-10', 'oc:CLOTHMvmt_MovementWithGear_OS_0* g=-4 d=.4 lp=6000', 'og:metal-impact-sounds/clink[1-3]* g=-6 r=.8', d=0.48, f=0.16)
E('item.armor.equip_gold', 4, 'og:metal-impact-sounds/clink[1-3]* r=1.05 rj=.05', 'rp:item_coins_0[13] g=-6 r=.9 d=.35 sh=3500,-9', 'oc:CLOTHMvmt_MovementWithGear_OS_0* g=-5 d=.4 lp=6000', d=0.46, f=0.16)
E('item.armor.equip_diamond', 4, 'vl:mcl_armor_equip_diamond r=.95 rj=.06 sh=4500,-9', 'r2:sfx100v2_glass_0[1246] g=-6 r=1.2 d=.22 lp=7000', 'oc:CLOTHMvmt_MovementWithGear_OS_0* g=-7 d=.4 lp=6000', d=0.46, f=0.16)
E('item.armor.equip_netherite', 4, 'og:metal-impact-sounds/thud[23] r=.9 rj=.06', 'vl:mcl_armor_equip_iron g=-3 r=.7 rj=.06 lp=4500', 'oc:CLOTHMvmt_MovementWithGear_OS_0* g=-3 r=.8 d=.5 lp=4000', d=0.52, f=0.18)
E('item.armor.equip_turtle', 3, 'og:10-impactshield-blocks/impact.[25] r=1.4 d=.24', 'wt:bubble_0[12] g=-9 r=1.3', d=0.32)
E('item.saddle.equip', 3, 'kr:dropLeather r=.85 rj=.05', 'kr:beltHandle* g=-3 r=.9 d=.4 sh=3000,-12', 'kr:handleSmallLeather* g=-3 r=.8', d=0.5, f=0.16)
E('item.lead.tied', 3, 'kr:clothBelt* r=1.15 d=.3 sh=3000,-12', 'og:dog-o-sfx/thump g=-9 r=1.5 rj=.1', d=0.32, L=-17)
E('item.lead.untied', 3, 'kr:clothBelt* r=1.35 d=.26 sh=3000,-12', d=0.28, L=-18)
E('item.lead.break', 2, 'og:thwack-sounds/thwack-0[27] r=1.4 d=.16', 'kr:clothBelt* g=-3 r=1.5 d=.2 sh=3000,-10', d=0.26)

# ---- Effects ----
E('entity.player.teleport', 2, 'vl:mcl_portals_teleport r=1.25 rj=.05 d=.9 lp=6000', lambda i: fades(tone(300, .7, 'tri', 2.4) * swell(.7, .2) * .25, .02, .4), d=1.0, f=0.5)

# ---- Menus ----
group('player', 'ui')
# Java's button: one dry click of wood on wood.
E('ui.button.click', 1, 'ku:click4 r=.72', 'mw:wood_hit_08 g=-4 r=1.7 d=.06', 'ku:switch12 g=-8 r=.7', d=0.075, f=0.02, L=-15, hp=160)
E('ui.slider.tick', 1, 'ku:click4 r=.95 lp=5000', d=0.04, f=0.015, L=-22)
E('ui.screen.open', 3, 'kr:cloth4 r=1.15 rj=.06 d=.2', 'oc:OBJBag_KnapsackNylonOpen_OS_01 g=-8 r=1.3 d=.2 lp=4000', d=0.2, f=0.08, L=-22)
E('ui.screen.close', 3, 'kr:cloth[13] r=1.35 rj=.05 d=.18', d=0.18, f=0.07, L=-22)
E('ui.item.pick', 4, 'kr:cloth[24] r=1.7 rj=.08 d=.1', 'og:pop-sounds/pop[29] g=-3 r=1.2 rj=.06', d=0.09, f=0.03, L=-22)
E('ui.item.place', 4, 'og:pop-sounds/pop[29] r=.85 rj=.08', 'mw:wood_hit_0[789] g=-5 r=1.7 d=.06 lp=4000', d=0.09, f=0.03, L=-21)
E('ui.item.move', 3, 'oc:WHSH_WhooshSmall_OS_0* r=1.4 d=.12', 'og:pop-sounds/pop[29] g=-3 at=.05', d=0.15, f=0.05, L=-22)
E('ui.item.drop', 3, 'oc:WHSH_WhooshSmall_OS_0* r=1.1 d=.16', d=0.17, f=0.06, L=-21)
E('ui.hotbar.select', 1, 'ku:click4 r=1.15 lp=5500', d=0.03, f=0.012, L=-26, hp=300)
E('ui.craft', 4, 'mw:wood_hammer_0* r=1.15 rj=.06 d=.14', 'kr:bookPlace[1-3] g=-4 r=1.3 d=.16', 'og:pop-sounds/pop[29] g=-6 at=.07', d=0.24, f=0.08, L=-17)
E('ui.smelted', 2, 'mt:default_item_smoke r=1.5 rj=.06 d=.2 lp=5000', 'og:metal-impact-sounds/clink[12]* g=-6 r=1.1', d=0.28, f=0.1, L=-21)
E('ui.toast.in', 1, 'oc:SWSH_Swoosh_OS_06 r=1.15 d=.4 lp=5000', d=0.42, a=0.02, f=0.18, L=-20)
E('ui.chat.message', 1, 'og:pop-sounds/pop3 r=1.35', lambda i: bell(1175, .16, .25, .05) * .35, d=0.16, f=0.06, L=-21)
E('ui.chat.mention', 1, lambda i: mix(bell(988, .5, .3, .12), at(bell(1319, .5, .3, .14), .09)), d=0.55, f=0.25, L=-18)
E('ui.server.join', 1, lambda i: mix(bell(587, .6, .25, .16), at(bell(880, .6, .25, .18), .1)), 'og:pop-sounds/pop1 g=-6', d=0.65, f=0.3, L=-19)
E('ui.server.leave', 1, lambda i: mix(bell(784, .6, .25, .14), at(bell(523, .6, .25, .18), .1)), 'og:pop-sounds/pop1 g=-6 r=.8', d=0.65, f=0.3, L=-19)
E('ui.world.enter', 1, 'oc:SWSH_Swoosh_OS_03 r=.7 d=1 lp=3500 a=.1', lambda i: reverb(mix(bell(392, 1.1, .3, .4), at(bell(587, 1, .3, .4), .12)), 1.1, .5) * .7, d=1.7, a=0.02, f=0.8, L=-19)
E('ui.error', 1, 'mw:wood_hit_08 r=.8', lambda i: mix(fades(tone(196, .14, 'tri'), .004, .05), at(fades(tone(156, .2, 'tri'), .004, .1), .13)) * .6, d=0.36, f=0.1, L=-18)
E('match.countdown', 1, lambda i: bell(740, .22, .2, .07), 'mw:wood_hit_08 g=-6 r=1.4', d=0.24, f=0.1, L=-17)
E('match.start', 1, lambda i: mix(bell(1109, .8, .35, .25), bell(1480, .7, .25, .2) * .5), 'og:metal-impact-sounds/bing1 g=-9 r=1.4', d=0.85, f=0.4, L=-15)
E('match.round_won', 1, lambda i: _fanfare(((659, 0), (988, .12)), .9), d=1.3, f=0.6, L=-16)
E('match.round_lost', 1, lambda i: _fanfare(((523, 0), (392, .16)), .9), d=1.3, f=0.6, L=-17)
E('match.victory', 1, lambda i: _fanfare(((523, 0), (659, .13), (784, .26), (1047, .42), (784, .56), (1047, .7)), 1.6), d=2.8, f=1.1, L=-15)
E('match.defeat', 1, lambda i: _fanfare(((523, 0), (466, .22), (392, .44), (311, .7)), 1.5, .8), d=2.8, f=1.2, L=-16)


def _fanfare(notes, d, bright=1.0):
    """A small tune on a wooden and a glass bar together, in a room."""
    def note(f):
        t = np.arange(int(d * SR)) / SR
        wood = np.sin(2 * np.pi * f * t) * np.exp(-t / .22) + .35 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t / .06)
        return wood * .7 + bell(f, d, .3 * bright, .5) * .45
    return reverb(mix(*[at(note(f), t) for f, t in notes]), 1.1, .3)
