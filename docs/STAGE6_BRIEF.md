# Stage 6 brief (as given)

**Status: not started.** It waits for Stage 5 to be delivered and for the
go-ahead.

Added to the brief: the bot is a separate mode, with its own entry on the main
menu beside Singleplayer.

Also added: shields with all their Java Edition rules, for the player and the
bot alike. That means the short delay before a raised shield blocks, cover from
the front only, wear, and an axe hit disabling it for 5 seconds with the
cooldown shown. The bot uses an axe to break a guard and minds its own shield
against one, better at higher difficulties. The game has no shields yet, so
they are the first thing Stage 6 builds. Check each rule against the newest
version before building it.

### Match setup screen (added by the user)

Each option is a button that cycles through its choices.

| Option | Choices |
| --- | --- |
| Armor | none, then every armor in the game (leather, chainmail, iron, golden, diamond; turtle shell is a helmet only) |
| Sword | none, then every sword in the game (the user: "weapon as in sword") |
| Axe | none, then every axe (wooden, stone, iron, golden, diamond) |
| Shield | on / off |
| Food | none, steak, golden apples (gaps) |
| Gap amount | shown when gaps are picked: 10 to start with, then 16, 32, 64 |
| Webs | none, 10, then larger amounts like the gaps. **Cobwebs are not in the game yet**, so Stage 6 adds them |
| Water bucket | on / off |
| Lava bucket | on / off |
| Bow | on / off, with an arrow amount |
| Flint and steel | on / off |
| Rounds | first to 1, 3, 5 or 10 |

Rules that go with it:

- Nobody can leave the arena, and nothing in it can be damaged for good. What a
  player places (water, lava, webs) works normally during the round.
- Every new round starts with the arena exactly as it was and every kit full
  again: items, wear, health, hunger and effects.

Decided by the user:

- The bot **always** has the same kit as the player. There is no separate setup
  for it.
- A **kit editor**: the player arranges the kit's items in the inventory, the
  hotbar and the offhand, and the layout is kept for every round.
- There is an **offhand** slot, for a shield, gaps and so on.
- Natural healing is always on. It is not a setting.
- How smart the bot is depends on the difficulty level.
- Fire must not burn the arena or open a way out: arena blocks never burn, and
  fire goes out with the reset. Test this, along with escape by water, lava,
  webs and block edges.

Suggested, not yet confirmed: a choice of arenas, an optional round timer,
quick presets, several saved kits, and remembering the last setup.

The bot has to use whatever it is given: eat gaps at the right time, web and
bucket the player, and get itself out of webs, water and lava.

---

BLOCKBOUND PRO — STAGE 6

PvP BOT & COMBAT AI

This is a dedicated competitive PvP AI stage. The goal is to create intelligent, challenging and realistic PvP opponents that can fight the player in proper Minecraft Java Edition-inspired combat.

Take as much time as necessary. Do not sacrifice quality for speed.

1. Audit the existing combat system

Before implementation:

* Inspect the entire existing repository.
* Review the current player combat, weapons, damage, armour, knockback, movement and animations.
* Identify which combat mechanics already work.
* Preserve all existing Stage 1–5 functionality.
* Build on existing systems instead of duplicating them.
* Identify any combat bugs that need fixing.

Do not assume a mechanic works just because its code exists. Test it.

2. Create an intelligent PvP bot

Implement a fully functional AI opponent that can fight the player.

The bot must:

* Detect and track the player.
* Maintain appropriate combat distance.
* Approach and retreat intelligently.
* Aim accurately at the player.
* Attack at appropriate moments.
* React to incoming attacks.
* Use movement to avoid attacks.
* Sprint and reposition.
* Strafe left and right.
* Jump when strategically useful.
* Pursue fleeing opponents.
* Avoid walking into obstacles or falling off platforms.
* Recover from knockback.
* Make decisions based on the current combat situation.

The bot must not simply run directly toward the player and repeatedly attack.

3. Java-style PvP movement

Implement intelligent use of:

* Sprinting.
* Sprint resetting.
* Strafing.
* W-tapping.
* S-tapping.
* Jump resetting where appropriate.
* Spacing and distance control.
* Knockback management.
* Critical-hit opportunities.
* Combo creation and escape.

The bot should understand when these techniques are useful rather than performing them randomly.

4. Combat behaviour

The bot must understand the existing combat mechanics.

Implement intelligent use of:

* Attack timing.
* Weapon cooldowns.
* Attack strength.
* Critical hits.
* Knockback.
* Sprint attacks.
* Blocking with shields where supported.
* Weapon selection.
* Defensive positioning.
* Recovery after being hit.

Do not bypass the actual combat system to artificially damage the player.

All attacks must use the same legitimate combat calculations as normal players.

5. Difficulty levels

Create several genuinely different difficulty levels.

Easy

* Slower reactions.
* Less accurate positioning.
* Basic attacks.
* Occasional tactical mistakes.

Normal

* Competent movement.
* Reasonable attack timing.
* Basic combos and strafing.
* Can defend itself.

Hard

* Better spacing and positioning.
* More accurate attacks.
* Intelligent sprint resetting.
* Better knockback management.
* Reacts effectively to player strategies.

Expert

* Highly capable PvP opponent.
* Advanced movement techniques.
* Strong combo management.
* Excellent timing and positioning.
* Adapts to the player’s behaviour.
* Makes fewer mistakes.

Difficulty must change actual AI decision-making, not simply increase the bot’s health or damage.

6. Bot loadouts and equipment

Allow the bot to use equipment already implemented in the game.

Include appropriate combinations of:

* Swords.
* Axes.
* Shields.
* Armour.
* Food.
* Existing combat items.

The bot must understand its equipment and use it intelligently.

Do not implement the entire remaining equipment catalogue in this stage. That belongs to Stage 6.5 and later stages.

7. PvP arenas and practice

Create a dedicated PvP practice environment.

Include:

* A suitable practice arena.
* A way to spawn a bot.
* Difficulty selection.
* Bot equipment selection.
* Match start and end.
* Player and bot health.
* Proper victory and defeat screens.
* Rematch functionality.
* Reset functionality.

Keep the interface clean and consistent with BLOCKBOUND’s existing design.

Do not overwrite or replace the normal survival world.

8. Bot intelligence and fairness

The bot must:

* Have the same legitimate movement and combat limitations as a player.
* Respect attack cooldowns.
* Respect line of sight where applicable.
* Avoid attacking through solid blocks.
* Avoid teleporting or snapping unnaturally.
* Avoid impossible reaction speeds.
* Avoid knowing the player’s position when it has no legitimate way to detect them.
* Avoid receiving artificial damage or movement advantages.

It should feel like fighting another skilled player, not fighting a cheating computer.

9. Performance and stability

Optimise the AI so it does not unnecessarily consume resources.

Test:

* AI update performance.
* Pathfinding.
* Combat responsiveness.
* Memory usage.
* Multiple bots if supported.
* Long practice sessions.
* Desktop and mobile performance.

Do not claim real-device performance without testing on real devices.

10. Testing

Create automated tests and browser-based gameplay tests.

Test:

* Bot detection.
* Navigation.
* Strafing.
* Sprint resetting.
* Attack timing.
* Critical hits.
* Knockback.
* Shield usage.
* Weapon selection.
* Difficulty differences.
* Bot death.
* Player death.
* Victory and defeat.
* Rematches.
* Arena resets.
* Existing survival combat.
* Regression across Stages 1–5.

Test actual fights against the bot, not just isolated AI functions.

Fix discovered bugs before completion.

11. Development rules

* Preserve every working feature from Stages 1–5.
* Do not replace existing combat systems unnecessarily.
* Do not introduce fake AI.
* Do not make the bot artificially powerful.
* Do not implement online multiplayer yet.
* Do not implement the full Stage 6.5 equipment expansion yet.
* Do not rush.
* Keep the code modular and maintainable.
* Update documentation and the project roadmap.
* Commit completed work with clear descriptions.

12. Completion report

At the end, provide:

1. Existing combat systems audited.
2. PvP bot features implemented.
3. AI decision-making and movement.
4. Difficulty-level differences.
5. Available equipment and loadouts.
6. Practice arena features.
7. Automated test results.
8. Actual gameplay test results.
9. Performance measurements.
10. Known limitations.
11. Files and systems changed.

Clearly distinguish completed, partially completed and unimplemented features.

Do not begin Stage 6.5 until Stage 6 is complete, tested and reported.

The priority is to create an opponent that genuinely feels like fighting a skilled Minecraft Java PvP player.
