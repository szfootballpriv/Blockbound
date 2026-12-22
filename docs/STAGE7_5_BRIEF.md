# BLOCKBOUND — STAGE 7.5: ONLINE MULTIPLAYER & SERVERS

Objective

Transform BLOCKBOUND from a single-player browser game into a genuinely online multiplayer game.

Implement real networking, persistent player identities, multiplayer worlds, server creation and management, player synchronisation, matchmaking and reliable connections.

This is a major infrastructure stage. Do not create fake multiplayer, simulated players or locally controlled copies of other players.

All multiplayer must work between separate devices connected over the internet.

Preserve every existing feature from Stages 1–7.

⸻

1. Mandatory Architecture Audit

Before implementation:

* Inspect the entire existing codebase.
* Understand the current world engine, player controller, inventory, entity system, combat, survival systems and save/load architecture.
* Identify systems that assume only one player exists.
* Identify which systems need to become server-authoritative.
* Design a multiplayer architecture that supports future expansion.
* Avoid rewriting working single-player systems unnecessarily.

Create a clear networking architecture before making major changes.

2. Real Multiplayer Networking

Implement genuine real-time online networking.

Requirements:

* Authoritative multiplayer server.
* Real-time network communication.
* WebSocket-based communication where appropriate.
* Player connection and disconnection handling.
* Player position and rotation synchronisation.
* Movement and animation synchronisation.
* Block placement and breaking synchronisation.
* Inventory and equipment synchronisation.
* Health, hunger and damage synchronisation.
* Mob and entity synchronisation.
* Item drops and pickups.
* Combat and projectile synchronisation.
* World changes synchronised between players.
* Reliable handling of latency and packet loss.
* Reconnection support.

Players must see each other’s actual movements and actions.

Do not simply broadcast player positions without validating gameplay actions on the server.

3. Server Authority and Fairness

The server must be authoritative over important gameplay.

The server should validate:

* Player movement.
* Block breaking and placement.
* Inventory changes.
* Item pickups.
* Crafting.
* Health and damage.
* Combat attacks.
* Projectile collisions.
* Mob interactions.
* XP and item rewards.
* World modifications.

Prevent clients from simply telling the server that they have won a fight, gained items or teleported.

Implement reasonable validation against:

* Impossible movement.
* Flying without permission.
* Abnormal movement speed.
* Invalid attack reach.
* Attacking through blocks.
* Duplicate item creation.
* Invalid inventory updates.
* Repeated or malformed requests.

Use server-side validation without making legitimate gameplay feel delayed or unresponsive.

4. Player Accounts and Gamer Tags

Implement persistent player identities.

Include:

* Account creation.
* Login and logout.
* Unique usernames.
* Gamer tags.
* Persistent player profiles.
* Player statistics.
* Last played information.
* Basic profile customisation.
* Secure session handling.
* Account data persistence.

Do not store plaintext passwords.

Do not expose authentication secrets to browser clients.

Do not require paid authentication services.

Avoid unnecessary collection of personal information.

5. Multiplayer Main Menu

Create a proper multiplayer section in the main menu.

Include:

* Multiplayer.
* Join Server.
* Create Server.
* Server Browser.
* Friends or player invitations where supported.
* Recently joined servers.
* Server information.
* Connection status.
* Loading and joining screens.
* Clear error messages.
* Return to menu.

Keep the existing single-player menu and worlds fully functional.

6. Server Creation and Management

Players should be able to create and manage multiplayer servers.

Implement:

* Public servers.
* Private servers.
* Password-protected servers.
* Server names.
* Server descriptions.
* Player capacity settings.
* World selection or world creation.
* Server owner and administrator permissions.
* Join and leave functionality.
* Server shutdown and restart where supported.
* Player kick and ban controls.
* Server access management.

Include useful server information:

* Server name.
* Online player count.
* Maximum player count.
* Server owner.
* Game mode.
* World name.
* Connection status.

Private servers must not be joinable without the appropriate invitation or password.

7. Shared Multiplayer Worlds

Implement genuinely shared persistent worlds.

Players on the same server must share:

* World terrain.
* Modified blocks.
* Structures.
* Chests and storage.
* Furnaces.
* Crafting-related world interactions.
* Mob populations.
* Dropped items.
* Day and night cycle.
* Weather.
* World progression.

World changes must be synchronised and saved by the server.

Ensure two players cannot independently overwrite the same block or duplicate the same item through conflicting requests.

Support multiple players exploring different chunks simultaneously.

World data must remain consistent after players disconnect and reconnect.

8. Multiplayer Survival

Integrate existing survival systems into multiplayer.

Include:

* Independent player health.
* Independent hunger.
* Independent inventories.
* Independent armour and equipment.
* Independent XP and levels.
* Independent status effects.
* Independent death and respawn.
* Player-to-player interactions.
* Shared mob encounters.
* Shared dropped items.
* Multiplayer-compatible crafting and furnaces.

One player’s death or inventory changes must not affect another player’s inventory or survival statistics.

Ensure existing single-player survival remains unchanged.

9. Multiplayer Combat

Integrate the existing Stage 6 and Stage 6.5 combat systems.

Support:

* Player-versus-player combat.
* Player-versus-mob combat.
* Multiplayer mob targeting.
* Swords and axes.
* Critical hits.
* Sprint attacks.
* Knockback.
* Shields and offhand equipment.
* Bows and crossbows.
* Arrows and snowballs.
* Potions and status effects from Stage 7.
* Armour and durability.
* Combat death and item drops.

The server must validate combat results.

Do not create a second combat system.

Use the existing combat calculations wherever possible.

Ensure combat remains responsive under normal network latency.

10. Multiplayer Game Modes

Support the existing gameplay modes where appropriate:

* Survival.
* Creative.
* PvP practice and arena matches.

Players should be able to play together in shared survival worlds.

Creative permissions must be controlled by server permissions.

PvP should be configurable by server owners.

Do not allow creative players to exploit permissions in survival servers.

Keep PvP practice separate from persistent survival worlds.

11. Friends, Invitations and Parties

Implement a basic multiplayer social system.

Include:

* Adding and removing friends.
* Sending server invitations.
* Accepting and declining invitations.
* Joining a friend’s server where permitted.
* Party creation.
* Party invitations.
* Party members and status.
* Leaving a party.
* Handling offline friends.

Do not expose private account information.

12. Multiplayer Chat and Player Safety

Implement basic multiplayer communication.

Include:

* Server chat.
* Player messages.
* System messages.
* Join and leave notifications.
* Mute functionality.
* Block functionality.
* Report functionality.
* Basic inappropriate-language filtering.
* Server-owner chat moderation controls.

Provide privacy-conscious defaults.

Do not expose players’ personal contact information or account credentials.

13. Server Browser and Discovery

Create a functional server browser.

Include:

* Public server listings.
* Server name and description.
* Current player count.
* Maximum player count.
* Game mode.
* Connection status.
* Search.
* Sorting.
* Refresh.
* Join server.

Do not display fake server counts or fabricated online players.

If no public servers exist, show an appropriate empty state.

14. Persistence and Reliability

Multiplayer must survive normal interruptions.

Implement:

* Persistent account data.
* Persistent server configuration.
* Persistent world data.
* Automatic saving.
* Safe server shutdown.
* Recovery after unexpected disconnection.
* Player reconnection.
* World recovery after server restart.
* Protection against duplicate item transfers.
* Protection against duplicated entities.
* Correct handling of simultaneous player actions.

A disconnected player must not leave their inventory, entities or world state corrupted.

15. Performance and Scalability

Design the server architecture to support multiple players exploring and interacting simultaneously.

Measure:

* Server tick duration.
* Network update frequency.
* Bandwidth per connected player.
* Memory per player.
* Chunk synchronisation costs.
* Entity synchronisation costs.
* Save/load performance.
* Behaviour as player count increases.

Use chunk-based updates and only send relevant world information to each player.

Avoid broadcasting every world update to every connected player unnecessarily.

Do not claim scalability beyond what has actually been tested.

16. Desktop and Mobile Compatibility

Multiplayer must work on:

* Desktop keyboard and mouse.
* Mobile landscape touch controls.

Players on desktop and mobile must be able to join the same server.

Preserve existing controls.

Ensure mobile players can:

* Move and look around.
* Break and place blocks.
* Open inventories.
* Interact with chests and crafting.
* Fight mobs and players.
* Communicate.
* Join and leave servers.

17. Hosting and Deployment

This is particularly important.

The project currently uses a browser-based deployment workflow.

Investigate the existing deployment setup and determine how to host a real authoritative multiplayer server.

Requirements:

* Prioritise free-tier hosting.
* Do not purchase hosting or activate paid services.
* Do not require a paid database or subscription.
* Do not expose server secrets.
* Do not pretend a static website alone provides persistent multiplayer servers.
* If the existing hosting platform cannot support the required server runtime, identify a suitable free alternative.
* Clearly explain any free-tier limits, sleeping behaviour, connection limits or persistence restrictions.
* Do not silently introduce a service that will start charging money.

Separate the frontend deployment from the multiplayer server deployment if necessary.

Provide clear setup and deployment instructions.

18. Testing

Test actual networking between separate browser instances and, where possible, separate devices.

At minimum verify:

* Two players joining the same server.
* Players seeing each other move.
* Both players modifying the same world.
* Inventory isolation.
* Shared chest interactions.
* Shared mob combat.
* Player-versus-player combat.
* Disconnect and reconnect.
* Server restart and world persistence.
* Private server access.
* Password protection.
* Player permissions.
* Desktop-to-mobile multiplayer.
* Simultaneous block modifications.
* Simultaneous item pickups.
* Latency and disconnection handling.
* Regression across Stages 1–7.

Use automated tests and real network integration tests.

Do not claim that multiplayer works simply because two simulated players exist in one process.

Clearly distinguish:

* Unit tests.
* Browser tests.
* Separate-client network tests.
* Real deployed-server tests.

19. Strict Stage Boundaries

Do NOT begin:

* Nether dimension implementation.
* End dimension implementation.
* Stage 8.5 audio overhaul.
* Redstone and command systems.
* BedWars, SkyWars, One Block, Parkour or Dropper minigames.
* The complete remaining Java Edition parity audit.

Those belong to later stages.

Do not remove, simplify or break existing single-player functionality.

20. Final Report

Provide a detailed report containing:

1. Networking architecture.
2. Authentication and account implementation.
3. Server creation and management.
4. Multiplayer world synchronisation.
5. Survival and combat integration.
6. Friends, invitations and chat.
7. Server browser.
8. Hosting and deployment setup.
9. Actual simultaneous-player tests.
10. Desktop and mobile results.
11. Performance and scalability measurements.
12. Bugs found and fixed.
13. Known limitations.
14. Any features that remain incomplete.

Be completely honest about what was tested on separate devices and what was only simulated.

Completion requirement: Stage 7.5 must deliver genuine, persistent online multiplayer between separate clients, with authoritative servers and shared worlds. A local multiplayer simulation or interface-only implementation does not count as completion.

Preserve all previous stages.

Do not begin Stage 8 until I approve Stage 7.5 as complete.
