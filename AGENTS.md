# AGENTS.md

Notes for AI agents (and people) working on this project. Read this file, then `PORTING.md`, before you change code. Last updated: 2026-12-26.

## What this is

A translation of the C and C++ sources of a Counter-Strike 1.6 client to plain ES5 JavaScript:

- the engine: xash3d-fwgs (`~/Downloads/GitHub/xash3d-fwgs`), with its filesystem library and its OpenGL renderer (`ref/gl`);
- the client game library: cs16-client (`~/Downloads/GitHub/cs16-client`);
- the server game library, with the bots: ReGameDLL_CS (`cs16-client/3rdparty/ReGameDLL_CS/regamedll`);
- the menu: mainui_cpp (`cs16-client/3rdparty/mainui_cpp`).

The result:

- Plays in a browser. `CounterStrike.htm` is opened straight from disk (`file://`): no server, no WebAssembly, no modules, no libraries, no dependencies, offline. The player clicks the button of the page, picks a zip with the `valve` and `cstrike` folders of the game (`valve.zip`), and plays against bots: main menu, Multiplayer, LAN game, pick a map, OK.
- Human readable. All the code is in one file, `CounterStrike.js`, which the page loads: one section per C/C++ file, named by the path of its C file (`server/dlls/player.js` is the section of ReGameDLL_CS's `dlls/player.cpp`), with the same names, the same order and the original comments (see "Layout"). In comments and docs, a path like `engine/common/cmd.js` means that section.
- Faithful. The C code runs as it is: the engine with its loopback network, the server game library with the bots of ReGameDLL_CS, the client game library with its HUD, mainui with its menus. Every intended difference has a `// JS:` comment and is listed in `PORTING.md`, "Changes in behaviour".
- No game data. Nothing of Valve's is in the project, and nothing is downloaded: the player brings the zip. The only pictures and files the port adds are made by its own code (`filesystem/extras.js`).

Status (2026-12-22): it plays. The page reaches the main menu, a LAN game with 9 bots runs (tested on de_dust2, cs_italy, de_nuke; 5 minutes of de_dust2 with no errors), the HUD, radar, scoreboard, team and buy menus work, rounds restart. Tested in headless Chrome only; the user tests by hand in their browser.

Review (2026-12-22): at the user's request 10 agents compared the port with the C sources, function by function (read only, told every intended change). Their 10 findings were checked and fixed the same day: the zip reader with stored files over 2 KB (`memfs.js`), the main menu after Disconnect (`Main.js`), the client's `PM_Move` with a `qboolean`, the floats of the bot profiles and of the client's weapon timers, `cl_min_t`/`cl_min_ct`, parse pointers tested for truth instead of `null` (see `PORTING.md`, "Strings"), the tracer counter, the server's `Q_atoi`/`Q_atof` (C `atoi`/`atof`). Not reached by them: imagelib, soundlib, most bot states, `mod_studio`, `gl_alias`, `gl2_shim`, some menu controls.

Speed (2026-12-22): the user reported choppy sound ("very evident on de_aztec"), a slow render, and a one second freeze at the first click on LAN game, and asked for 10 agents to fix them. On de_aztec with 9 bots (Chrome, Mac M4 Pro) it went from 9 to 60 frames a second, from about 17 to about 4 ms of JavaScript a frame, with no gaps in the sound; the first LAN game click went from about 0.5 s to one normal frame (at the user's choice, the list of maps has only the names of the files: C opened and inflated every map to read its title). Nothing the C code computes changed (each agent compared its results with the old code: traces, network messages, pixels, MD5 digests, inflated bytes). See `PORTING.md`, "Speed", and in "Browser" the frame pacing, the sound and the WebGL layer.

Long tasks (2026-12-22): the user saw in Chrome's console, at the start and at the first map, "[Violation] 'setTimeout' handler took 650ms" and three "'requestAnimationFrame' handler took 950ms / 722ms / 51ms". The game was perfect and had to stay so ("the user must notice no difference, unless the loading gets shorter"). The user asked for 10 agents to find how to avoid them; two of them then had a second round.

The work was:

- the start and the map load in several tasks, the same C calls in the same order;
- the WADs inflated before `Host_Main`, in 25 ms tasks;
- the files of the map load inflated while the menu shows;
- a memfs cache of 256 MB, so the WADs are no longer inflated twice;
- faster inflate, CRC32, MD5, texture averages, studio bounds, BMP, WAV and fonts.

Each agent proved the results identical with base (bytes, digests, glyphs, texture uploads, console, state dumps, packets, screenshots).

Result on de_dust2 (Mac M4 Pro, real GPU): from those 4 messages to 1, "'requestAnimationFrame' handler took 126ms". It is ReGameDLL's `CWorld::Precache`, one call into the game library. The start and the map load take no longer than before. Memory: about 40 MB more of inflated files. See `PORTING.md`, "Browser" (Long tasks), "Files" and "Speed".

Asked whether to try to remove that last one, the user said "no, it's fine" (2026-12-22). The two ways would change how the engine loads: the textures of the models uploaded later (it would still take about 75 ms), or a continuation through `SV_LoadFromFile`, `DispatchSpawn` and the C++ of the precaches. So it stays. Do not work on it unless the user asks. The work was committed as "Split the long tasks of the start and the map load".

Keep it so: new code that runs at the start or at a map load must not make a task of the page longer than 50 ms. Measure with Chrome's messages (see "Testing", "Speed").

Memory (2026-12-22): the user asked for 10 agents to make the port use less RAM, with exactly the same speed and smoothness ("the user must notice no change, unless the loading gets shorter"). Each agent took one part (the memfs cache, the zip, sound, the GPU, the renderer, models and BSP, entity states, big generic arrays, the browser's own memory, partial reads of the WADs). On de_dust2 with 9 bots (Mac M4 Pro, real GPU):

- the tab of the game, as Chrome's Task Manager shows it (the number the user asked for): 661 → 497 MB at the menu, 914 → 648 MB in the game, about 29% less; after a forced garbage collection 586 → 462 and 823 → 566 MB;
- the JavaScript heap: 120 → 62 MB in the game;
- the GPU process: unchanged.

The frames, the start, the first map load and the one remaining violation (`CWorld::Precache`, 121–129 ms) stayed the same. A deterministic run gives the same network packets, console and state as before, and the menu screens the same pixels. One thing is slower: a map load with no menu, console or intermission before it (a `map` bound to a key) takes about 100 ms more, because the cache drops its files while the game plays. Two ideas were left out because they made loads longer: partial reads of the WADs, and one WebGL texture for textures with the same bytes (48 MB less on the GPU, 9 ms more in `CWorld::Precache`). The page changed too: it drops its reference to the zip (`filereader = null`). See `PORTING.md`, "Memory", "Files" and "Structs".

After the memory work:

- The user was offered the shared textures (48 MB less in the GPU process, 9 ms more in `CWorld::Precache`) and did not take them up: do not add them unless the user asks. The agent's code was in the scratchpad (`mem/B5/patch.diff`).
- The user asked whether `filereader = null` saves memory, and asked for it in Quake3JS's page (`~/Downloads/GitHub/Quake3JS/Quake3.htm`, another project of the user). It saves memory here only because the port reads a smaller copy of the zip (`memfs_compact`); there the game reads the pk3 buffers it was given for the whole session (`FS_AddSourceFile` makes a view, not a copy), and `cbStarted` does not hold its `FileReader`, so that page was not changed.

Cleaner (2026-12-22): the user asked for 10 agents to find the files of `valve.zip` the port never needs, and for a page that removes them from a zip and compresses the rest as much as possible: `Cleaner.htm`. 283.1 → 159.9 MB, with the same game (see "Cleaner.htm", and "Testing", "Cleaner").

Memory, second round (2026-12-23): "The port works perfectly now, fast and smooth. Launch 20 agents to make the port use less RAM. Nothing must change for the user (except that the loading times may get shorter)." Each agent took one part: the WADs, the zip and memfs, studio models, the BSP, sound, images, the bots, entity states, client entities, server edicts, generic arrays, the module load, the WebGL layer, the GPU process, the garbage of the loads, the garbage while playing, text, movement and weapons, the network, Chrome's own memory. 18 patches were joined (text gave nothing; the WebGL layer's 0.24 MB was left out, as it changed the same code as the GPU agent). On de_dust2 with 9 bots (Mac M4 Pro, real GPU, the Cleaner's zip), the tab without a forced collection:

- 376–394 → 323 MB at the menu, 521–523 → 452–460 MB in the game, and 506 → 418 MB as the mean of 60 s of play;
- after a forced collection, 332 → 288 MB and 451 → 382 MB;
- the GPU process has 16 MB less of textures in the game;
- all the processes of Chrome: 747–765 → 696–699 MB at the menu, 1055 → 906–972 MB in the game.

The most came from the WebGL layer: a new `subarray` per batch, which Chrome kept until a full collection (about 60 MB while playing). After it: the menu without per-frame garbage (about 50 MB after 20 s at the menu), the WADs without the mip levels no one reads (23 MB), studio models without copies (12 MB), the network buffers (14 MB). The frames, the start, the loads and the one violation (`CWorld::Precache`, 122 ms) stayed the same. The deterministic run gives the same packets and state, and the pixels of 120 frames of play and 5 menu screens are the same. See `PORTING.md`, "Memory" (the list of changes, the rules for new code, what was left out), "Structs", "Files" and "Browser".

Memory, third round (2026-12-23): "again, this CounterStrike port works perfectly, it plays smoothly and everything is perfect. Now launch 20 agents to see if it can be made to use less RAM; the user's experience must be exactly the same (unless the change makes the waiting/loading time shorter)." Each agent took one part: the zip and memfs, the WADs, Chrome's partition of small `ArrayBuffer`s, the other live `ArrayBuffer`s, sound, the form of the vectors in V8, the garbage of the server, of the client, of the engine's client, of the engine's server and of the renderer while playing, the garbage of the loads and the menu, the script and V8's code, the fonts, the WebGL layer, the GPU process, the BSP, the nav mesh, studio models, structs. 14 patches were joined. Four were left out: one made each map load 1.5–2 ms longer (the user: "no, the loading must not get longer"), and so, by the same rule, the three that added 1–2 ms of work to a load (shared sound samples, WebGL flushes, shared BSP arrays); two agents gave no patch. On de_dust2 with 9 bots (Mac M4 Pro, real GPU, the Cleaner's zip), the tab without a forced collection:

- in the game, 436–442 → 290–297 MB, and 391–399 → 277–289 MB as the mean of 60 s of play (the page with its minified file: before the user's, now the one of `tools/minify.js`);
- at the menu (`CounterStrike.js`), 333 → 297 MB from 7 s after it shows, 304–307 → 268 MB from 21 s on; but about 20 MB more for its first 6 s (345 MB), until V8 collects the WADs of before the trim;
- after a forced collection, 285 → 252 MB at the menu and 377 → 286 MB in the game.

The most came from the garbage of the game, 46 → about 6 MB a second, so V8 no longer keeps its young generation at its largest (about 112 → 50 MB of heap while playing): the vectors are Arrays of doubles, the per-frame temporaries are made once, the bones are typed. Then Chrome's partition of small `ArrayBuffer`s after a load (77 → 22 MB), the textures of the WADs no map names (33 MB), and the textures the GPU process kept apart (up to 72 MB there). The frames, the start, the loads and the one violation (`CWorld::Precache`) stayed the same. The deterministic run gives the same packets, console and state; the pixels of 760 frames of play, of the menu screens, and every texture and WebGL upload are the same.

While the agents worked the user asked for a minifier in `tools/` whose output runs as well as `CounterStrike.js`: `tools/minify.js` (see "Layout"). The minified file the user had made with Terser's default options made about 18 MB more garbage a second in a match, and Chrome kept its text as two-byte (7.4 MB): with the new code, 342–351 MB as the mean of 60 s of play instead of 277–289. See `PORTING.md`, "Memory", "Vectors", "Studio models", "Files", "Browser" and "Tools".

Memory, fourth round (2026-12-23): "again, this Counter-Strike port works perfectly, it plays smoothly and everything is perfect. Now launch 20 agents to see whether it can be made to use less RAM; the user's experience must be exactly the same (unless the change makes the waiting/loading time shorter)." Each agent took one part: the zip kept on the disk, the WADs, the menu fonts, the buffers of the loads, `malloc` after a map load, sound, the garbage of the server, of the client, of the engine and of the renderer, what V8 keeps, the BSP, entity states and the network, the server's objects (the nav mesh, the bots), the client's objects, the script and V8's code, studio models, the menu, the WebGL layer, the GPU process. 14 patches were joined; R01, R11 and R16 gave studies, no patch. Left out: the zip read from the disk while playing (73 MB less, but a `map` bound to a key would wait 25–50 ms for its bytes, and the zip would have to stay on the disk unchanged), the model sharing of the menu's cache (24 MB more for the first 8 s at the menu, with the other changes), the font atlases in `ALPHA` with a new shader (a one-time compile of 145 ms on each machine), the server's shared `weapon_data_t` (0.45 MB, more time a frame), and a second patch for the silent sound blocks (the same idea as the one joined). On de_dust2 with 9 bots (Mac M4 Pro, real GPU, the Cleaner's zip), the tab without a forced collection:

- in the game (`CounterStrike.min.js`), the mean of 60 s of play 278–282 → 255–258 MB, its highest sample 294–301 → 264–267 MB;
- at the menu (`CounterStrike.js`), 341 → 327 MB for the first 8 s, 294 → 282 MB until about 22 s, then 259 → 250 MB;
- after a forced collection, 247 → 236 MB at the menu and 286 → 255 MB in the game; the GPU process 309–311 → 303–304 MB while playing;
- the start about 50 ms shorter (the menu fonts), the first map load about 35 ms shorter (the WAD lumps, the bounds of the studio models, the hulls of the BSP).

The most came from the buffers of the loads (Chrome kept 21 MB of the pages of freed `ArrayBuffer`s in the game, now 6.5), the garbage of the game (5.1 → 3.3 MB a second: `Q_FLOAT0` for the floats of the server, which halved the optimized code V8 threw away), the animations of the studio models shared sequence by sequence (13.6 → 9.3 MB), and the menu fonts made first only up to U+00FF (10 MB of Chrome's font caches at the menu). Also a leak: the nav mesh of a map stayed alive after the next one, through a static of the third round. The frames and the one violation (`CWorld::Precache`) stayed the same. The deterministic run gives the same packets, console and state; the pixels of 759 frames of play and every texture level on 4 maps are the same, except the font atlases, made later, and the white sprites, stored as `ALPHA`. See `PORTING.md`, "Memory" (the list, the new rules for new code, what was left out), "Structs", "Studio models", "Brush models", "Files" and "Browser".

Two bugs (2026-12-24): the user reported "the tic-tac of the bomb's detonator keeps sounding for a few seconds after the round ends, and during the next round (it should not)" and "the Desert Eagle sometimes gets stuck open and reloads without the animation", and asked for 20 agents to find, check and fix them. Both are the original C behaviour:

- The bomb: after a Terrorist win by killing every CT, `CleanUpMap` removes the planted C4 at the restart, but its last beep (`c4_beep1.wav` to `c4_beep5.wav`, 1.5 s each, on `CHAN_VOICE`) played on for up to about 1.4 s into the new round; after a defuse, ReGameDLL stops only `c4_beep5` on `CHAN_STATIC`, which misses it. Now `CHalfLifeMultiplay::CleanUpMap` and `CGrenade::DefuseBombEnd` stop the five names on `CHAN_VOICE`. The 5 s of ticking before the restart stay, as in C (the bomb can still explode then): the user wanted it to stop as soon as the next round starts.
- The reloads: with `cl_lw 1`, the server sometimes begins a reload one command before the client's prediction (a `m_flNextPrimaryAttack` a hair below 0, which the delta sends as 0, or ammo bought with the gun empty), and cs16-client forces the server's animation only when its number differs from the last one sent, so the view kept the slide back while the clip filled. Every weapon that reloads with `DefaultReload` had it, not only the Deagle (the USP, the FAMAS, the AUG, the SG552, the G3SG1 and the SG550 the most). `HUD_WeaponsPostThink` now also forces the server's animation when the weapon comes reloading to a command run with `g_runfuncs` that does not switch weapons, and the last such command saw no reload (the static `HUD_WeaponsPostThink_inreload`; a command with no weapon to predict counts as one that saw a reload).

Then the user asked three times for 10 agents to check the fixes (2026-12-24 and 25). The first round found that `cl_lw 0`, then `cl_lw 1` during a reload, restarted its animation (fixed: the command with no weapon). The second found that a weapon switch right after such a reload sent the new weapon's draw twice in one frame, with nothing different on screen; the user asked for the fix anyway (the switch condition). The third checked that change, with 20 minutes and 3 Chrome runs per agent (the user: "don't let them take 99999 hours"). Results, old build against fixed:

- the tick in the real page, with the real audio output, after the restart or the defuse: 0.7–1.4 s → within the 0.1 s the mixer had already queued; in deterministic runs, 18 of 33 restarts and every defuse → none;
- reloads with no animation: 90 of 695 → 0 (22 weapons, 60 to 240 Hz), and 14 of 54 → 0 in the real page with real input;
- no animation lost or added beyond the missing reloads; the deterministic run gives the same packets, console and state.

See `PORTING.md`, "Changes in behaviour", and "Known limitations" for what the agents found and was left as it is.

Licenses (2026-12-26): the user asked about "a conflict with Valve's license" in the repository. `CounterStrike.js` joins in one program code under the GPL (xash3d-fwgs and mainui_cpp, version 3 or later; cs16-client, version 2 or later) and the code of the Half-Life 1 SDK, whose notice allows only non-commercial use with Valve's games ("All other use, distribution, or modification is prohibited without written permission from Valve LLC"). The GPL allows no further restrictions on the work as a whole, so the two cannot both be met in one file; in the C projects the engine and the game libraries are separate programs. Offered four ways (correct the notices; the client in a file of its own, as the DLLs; rewrite the parts of Valve; ask FWGS for an exception), the user chose to correct the notices:

- 53 sections got back the notice of their C file: the sections of `shared/sdk/` generated from the headers of xash3d-fwgs (27 with Valve's notice, the others GPL or public domain), the ones made from several headers (`defs.js`, `enums.js`, `macros.js`, `game_common.js`, which list their headers by notice), and `server/game_shared/counter.h.js`. The other sections had kept theirs (checked file by file against the five repositories).
- The header of `CounterStrike.js`, the notice of `CounterStrike.min.js` (`NOTICE` in `tools/minify.js`) and `LICENSE-OTHERS.TXT` say that the file is a combined work, which parts are under which license, that Valve's terms are not compatible with the GPL, and that the file may only be given free of charge, for non-commercial use, with no game data.
- `LICENSE-OTHERS.TXT` has the notice of the SDK files and the text of Valve's own `LICENSE` (https://github.com/ValveSoftware/halflife): the copy of cs16-client had "?" for its quotes and named the Source engine. Also a note that the files of ReGameDLL_CS still carry its earlier GPL notice (it moved to the MIT license in July 2025).
- The code did not change: the minified file is the same, byte for byte, but for its first line.

The conflict itself stays (see "Known limitations").

The bomb's explosion (2026-12-26): the user reported "the explosion of the bomb goes on when the second round starts" (a bug "very similar" to the beep). A planted bomb can still blow up in the 5 s before the restart, after the Terrorists won by killing every CT: `c4_explode1.wav` (3.7 s, `CHAN_WEAPON`) and a debris sound (up to 2.7 s, `CHAN_VOICE`) played on into the new round, as in C. Now `CGrenade::Explode2` keeps the bomb's edict (`m_pentBlownBomb`, JS only, in the game rules) and `CHalfLifeMultiplay::CleanUpMap` stops the four names on it. The bomb has usually been removed by then (`Smoke2`, 0.85 s after it blows up), and xash sends no sound for a freed edict, so the engine now sends a stop of a freed edict too (`SV_WebFreedEdictStop`, `engine/server/sv_game.js`). Checked in headless Chrome with a bomb that blew up 1 s before the restart: with the old code `c4_explode1.wav` still played 2 s into the new round, with the new one the channels end at the restart.

Then the user asked for 10 agents to check the bug and the fix, 20 minutes each. A loss of the network stopped 8 of them after about 6 minutes; they were resumed with what they had done, and the user asked for the whole 20 minutes again. All 10 found it fixed, with no regression:

- the user's path (a real Terrorist win by elimination), blasts from 0.45 to 4.5 s before the restart (the bomb still there, and already freed), the bomb's edict reused by another entity, `sv_restart 1`, a map change, `--es5`;
- the audio the page plays: the old code kept the explosion up to 2.96 s into the new round, the new one is silent from 0.17 s after the restart (the mixer's lead);
- a round ended by the blast still plays the whole explosion; the beep and the defuse work as before; the only freed-edict stops the engine sends are the bomb's four, and no other sound is cut at a restart.

One agent offered a guard (the edict's `serialnumber`) for a case never seen: an HE grenade that takes the freed bomb's edict and blows up in the last 2.7 s before the restart would lose its debris sound, which uses the same names. The user said to leave it as it is: do not add it unless the user asks.

## The user

- Writes in Spanish (rioplatense); answer in Spanish, plain and short. Gets angry when something does not work ("IT DOES NOT SHOW A DAMN THING!!!!" when the page showed nothing): then answer short and direct, fix it, and show that it works. Everything in the project is in English: code, comments, `PORTING.md`, this file. The quotes of the user in this file are translated from Spanish.
- Asked for (2026-12-21): convert xash3d-fwgs to pure ES5 JS (no libraries, no dependencies) to make a Counter-Strike 1.6 client, 100% offline and local; the player only picks `valve.zip` and plays. The model is the user's Doom port (see "References").
- Chose (asked with options, 2026-12-21): port the open source game code too (cs16-client, ReGameDLL_CS, mainui_cpp), and use several agents in parallel (21 agents ported it, into a folder `src/` of one file per C file). On 2026-12-22 the user asked for 10 agents to check the port, then said "wait, stop all the agents" before any ran: launch agents only when the user asks in that message.
- Asked for `src/` first, one folder per module and one file per C file, and the single `.js` file "when I order it". On 2026-12-22 the page showed nothing because `CounterStrike.js` did not exist yet, and the user ordered: "make CounterStrike.htm load your port"; from then on `tools/build.js` joined `src/` into `CounterStrike.js` after every change. At the end of that day the user asked to leave it as DoomJS: `src/` (700 files, and the `order-*.txt` files that set their order) and `tools/build.js` were removed, and `CounterStrike.js` is the source (the notes of the order files are comments at the start of each module). Do not split it into files again. Check every change with the real page, not only with the test page of `tools/chrome.js`.
- The user tries every change in their browser and reports what they see, often with a screenshot in `~/Downloads` (`Screenshot <date> at <time>.png`): read it. When they say "I tried it, it works", the change is done.
- Game settings go "officially", in `cstrike/autoexec.cfg` (commands of the console), "without changing the code of the C port" (the user's words). See "The port's own files".
- The look and feel the user asked for, all on 2026-12-22 (keep them; do not bring back what was taken out): see `PORTING.md`, "Changes in behaviour", which lists each one with its section. In short: 800x600 stretched to the whole window, no black bars; no player name dialog; fewer menu items; no version texts; no minimize/close buttons; no buzz at the ends of a list; Video Modes shows the current mode and has no vertical sync; Video Options without its six checkboxes; Customize without Game options, Adv. Options, Crosshair and the voice controls; no hints (Auto help off); the mouse pointer visible over the game while not captured; bots without voice; crouch with C; readable menu titles; letters with descenders (y, g, p) not cut; no "Rain with index 0 already exists!" in the console; LAN game lists only the map names, with no Title column, in a list that ends right below its last row and opens with its first item selected (2026-12-23); dead bodies on the floor that no longer glow when someone shoots (2026-12-23, `R_StudioEntityLight`); the Desert Eagle, and every weapon that reloads, shows its reload when the server begins it before the prediction (2026-12-24, `HUD_WeaponsPostThink`); the beep of the C4 stops when the bomb is removed at the next round or defused (2026-12-24), and its explosion at the next round (2026-12-26); Max. Players shows 32, not "32.", Server name is "Counter Strike", not "Half-Life", and Adv. Options' Valid teams starts empty (not "robo;hgrunt"); falling damage on (the zip's `valve/settings.scr` set `mp_falldamage` 0, which turns it off in ReGameDLL); the spectator camera's label shows the real health of the player it shows (ReGameDLL showed 0, or the killer's health under the dead player's name); the scoreboard shows "Terrorists - N players" and "Counter-Terrorists - N players", with "HP", "Money", "Score", "Deaths", "Latency" as headings and "D. Kit" for the defuse kit when the zip has no strings for them, its heading line centered between the top of the box and the line under it (the lines of the teams stay as in C: the user asked to center them too, then said "no, leave it").
- The favicon of `CounterStrike.htm` is a red C (`#b9180b`) on a transparent background, a 16x16 PNG drawn like the letters of the user's other ports (2026-12-22).
- The page must remember nothing between visits: never use `localStorage`, `sessionStorage`, IndexedDB or cookies. Files the engine writes (`config.cfg`) live in memory while the page is open.
- The console of the browser must stay clean: no errors, no warnings, no deprecation notices.
- Commit or push only when the user asks. The user commits by themself, after trying a change, and asks for the message ("commit message?"): read `git log`, `git status` and `git diff` first (the user may have committed part of the work, or changed files themself), and write it for what is not committed yet, in English: a short title, a plain body, and the `Co-Authored-By: Claude` line only when an agent wrote the change. Leave Doom and DoomJS out of it (the user asked for a message without them, 2026-12-22). Commits of 2026-12-22: the whole port (`src/` was never committed), the spinner, the zip button in the page, the favicon, Ctrl+F calling the full screen function directly, the docs, the long tasks split, the memory work, the minified build (the user's own change). The user deleted the old Emscripten build of the repository (`README.md`, `SCREENSHOT.jpg` and the old `CounterStrike.js`, which came from another project) before asking for this port: do not bring them back. On 2026-12-22 the user put back a `README.md` of their own, for this port: it is the user's, do not change it unless asked (at the user's request, "Based on the work of" lists the repositories that were ported: xash3d-fwgs, cs16-client, the ReGameDLL_CS of its submodule, mainui_cpp and its miniutl). `.DS_Store` is the Mac's, not the project's.

## Files of the user that are read only

- `~/Downloads/Counter Strike.zip`: the game data for the tests (160 MB, 1,217 entries, `valve/` and `cstrike/` at its root; `cstrike` has 25 maps, their `.nav` files and `BotProfile.db`): the output of `Cleaner.htm` from `valve.zip`, plus the user's own `cstrike/autoexec.cfg` (the port's settings and his name, 2026-12-23). Read only: never copy it into the project, never change it unless the user asks. The user deleted `valve.zip` (283 MB, 5423 files) on 2026-12-22; it is named in this file where it was used. `tools/chrome.js` still defaults to `~/Downloads/valve.zip`: give it `--zip`. The digests of the deterministic run in this file and in `PORTING.md` were taken on the zip without that `autoexec.cfg`; compare two versions of the code on the same zip.
- The C sources: `~/Downloads/GitHub/xash3d-fwgs`, `~/Downloads/GitHub/cs16-client` (with its submodules). Read them, never write to them. They were cloned again on 2026-12-24, at the user's request, at the commits that were ported: xash3d-fwgs at 0e95b21f (the last commit before 2026-12-21), cs16-client at 95d69f0 with ReGameDLL_CS 2959452, mainui_cpp 6d1691e and miniutl 261460a (yapb not fetched). The second copy of ReGameDLL_CS that was in `~/Downloads/GitHub` is gone (it was not used: the submodule is the one ported). The user deleted them again, and on 2026-12-26 asked to clone them again, at the same commits, to check the licenses.
- `~/Downloads/GitHub/DoomJS`: the user's Doom port, the model of this one (its `AGENTS.md` and `PORTING.md`); its `tools/` has the originals of `prettier.js`, `eslint.js` and `es5only.js`. Read only: never run Prettier `fix` or anything that writes there.
- `~/emsdk`: never touch it.
- Never download game data.

## Layout

```
CounterStrike.htm   the page: zip button, spinner, embedCounterStrike, Ctrl+F (Cmd+F) for full screen, Ctrl+3 (Cmd+3) for the sound
CounterStrike.js    all the code: 700 sections, one per C/C++ file (~417,000 lines, ~12 MB)
CounterStrike.min.js  CounterStrike.js minified (the license notice and one line, ~3.9 MB), made by tools/minify.js: the script the page loads
Cleaner.htm         removes from a game zip the files the port never reads, deflates the rest again
README.md           the user's
PORTING.md          how C and C++ are translated, the interfaces, the changes in behaviour
AGENTS.md           this file
LICENSE.TXT         GPL v3, the license of xash3d-fwgs (version 3 or later)
LICENSE-OTHERS.TXT  what the combined work allows; the licenses of cs16-client (with Valve's notice and license of the Half-Life SDK), ReGameDLL_CS and miniutl
tools/check.js      ES5 and style checks of CounterStrike.js and the page (needs acorn)
tools/chrome.js     runs the port in headless Chrome (debug copy, test page, steps, screenshots; --es5)
tools/es5only.js    removes from a page everything ES5 does not have (chrome.js --es5)
tools/prettier.js   the user's Prettier (3.5.3) with the project's settings
tools/eslint.js     the user's ESLint (eslint4b 6.7.2) with the project's rules
tools/minify.js     makes CounterStrike.min.js (Terser, through npx)
tools/package.json  acorn, for check.js; the version of Terser, for minify.js
```

`tools/prettier.js`, `tools/eslint.js` and `tools/es5only.js` were copied unchanged from `~/Downloads/GitHub/DoomJS/tools/` at the user's request (2026-12-22). The first two are the user's own scripts: never change them; their settings (`prettierConfig`, `lintConfig`) are the user's.

Since the commit "Load a minified build of the port" (2026-12-22) the page loads `CounterStrike.min.js`, a minified copy of `CounterStrike.js`. The user made the first ones; since 2026-12-23 `node tools/minify.js` makes it (the user asked for a minifier in `tools/`, with `package.json`, whose output runs as well as the normal file). `CounterStrike.js` is still the source: every change goes there, and `node tools/minify.js` must be run after it, or the page runs the old code. Do not change `CounterStrike.min.js` by hand. Since 2026-12-25, at the user's request, `tools/minify.js` puts the license notice (`NOTICE`) before the code, since Terser takes out the comments; since 2026-12-26 it says that the file is a combined work, with parts of the Half-Life SDK under Valve's license (see "Licenses" at the top).

`tools/minify.js` runs Terser, at the version of `tools/package.json` (`devDependencies`, 5.36.0), through npx: npx keeps it in its own cache (`~/.npm/_npx`), so the project gets no `node_modules` folder, which `tools/prettier.js` and `tools/eslint.js` would read (they read every file under the folder they run in; checked). Do not run `npm install` in `tools/` for it. Its options: `--compress reduce_funcs=false --mangle --format ascii_only=true,wrap_func_args=false`. With Terser's default compression (the user's earlier file), functions called from one place are inlined as function expressions, which make a closure at each call (the studio code, every frame): about 18 MB more garbage a second in a match, and about 60 MB more of the tab while playing; and the `\u` escapes became characters above U+00FF, which made Chrome keep the 3.9 MB of text as two-byte (7.4 MB). Measured in the real page against `CounterStrike.js`: the same frames and the one violation, 8 MB less at the menu (the shorter text), and the same packets and console in the deterministic run. The tools read `CounterStrike.js` itself (`check.js`, `chrome.js`). To try a change in the real page before the user makes the minified file again, copy `CounterStrike.htm` to the scratchpad with `CounterStrike.js` next to it, its script tag pointing to `CounterStrike.js`.

`CounterStrike.js` is a header comment, `"use strict"`, then `;(function () { ... })()`, which holds the sections. Each section starts with a line `//### <path> ###...` (79 characters, indented as the code around it): the path of its C file, under the folder of its module (the port's own code, such as `filesystem/memfs.js`, has a path of its own). A search for `### server/dlls/player.js` finds a section. A `.h.js` section holds a header alone; many headers are in the section of their `.c` or `.cpp`. The folders:

- `shared/`: at the top level of the function, seen by every module: `globals.js` (origin check, `globals`, `CS_GetLibrary`, `Q_WhenDone`), `libc.js` (the C library, `getenv`/`setenv`), `inflate.js`, `vector.js`, `sdk/` (structs and constants of the shared headers), `public/` (crtlib, mathlib, matrixlib, crclib, utflib). From xash3d-fwgs `public/`, `common/`, `engine/*.h`, `pm_shared/`.
- `filesystem/`: the function of the module `CS_filesystem` (filesystem_stdio, from xash3d-fwgs `filesystem/`), plus `memfs.js` (the zip as a file system) and `extras.js` (the port's own files).
- `ref/`: `CS_ref` (ref_gl, from xash3d-fwgs `ref/gl` and `ref/common`), plus `gl/webgl/` (OpenGL 1.x over WebGL 1).
- `menu/`: `CS_menu` (mainui, from mainui_cpp), plus `font/CanvasFont.js`.
- `client/`: `CS_client` (client.dll, from cs16-client `cl_dll/`, `pm_shared/`, `dlls/wpn_shared/`, `game_shared/`).
- `server/`: `CS_server` (mp.dll / cs.so with the bots, from ReGameDLL_CS `regamedll/`).
- `engine/`: `CS_engine` (the engine, from xash3d-fwgs `engine/`), plus `platform/browser/` (the page, main loop, video, input, sound).

Each module is a function after a line `//#### MODULE <name> ###...`. A section may only use, while the module loads, what the sections before it define: a comment at the start of each module says the order of its parts (see `PORTING.md`, "Load time"). A new section goes after the ones it needs at load time.

## Rules that must not be broken

1. ES5 only, in the user's style: see `PORTING.md`, "Language rules". `node tools/check.js` must report 0 problems, and the user's Prettier must change nothing (see "Testing").
2. C names, C order, the original comments. A difference gets a `// JS:` comment that says why; a change of behaviour also goes to `PORTING.md`, "Changes in behaviour".
3. Modules meet only through the function tables of the C headers (`PORTING.md`, "Modules"). Never reach into another module's names.
4. All the code is in `CounterStrike.js`: change it there, in the section of the C file. Do not split it into files again.
5. Game settings in `cstrike/autoexec.cfg` (`EXTRAS_GAME_FILES` in `filesystem/extras.js`), not in the ported code.
6. No game data in the project; the zip is only read. No storage APIs. No Promise made by the port (`Q_WhenDone` is the only `.then`). No AudioWorklet, no ScriptProcessorNode. Everything works from `file://`.
7. Headless Chrome always with `--mute-audio` and its own scratch profile (`--user-data-dir`), never the user's.

## How it works

### The page and the start

1. `CounterStrike.htm` is made as DoomJS's `Doom.htm` (at the user's request, 2026-12-22): the button that picks the zip (`#file-selector`, the upload icon), its hidden file input and the spinner (`.pleasewait`) are in its HTML, with `#game` (the whole window). The player clicks the button and picks the zip; the page checks the `.zip` extension, reads it with `FileReader` and calls `embedCounterStrike({ container: "game", gameFile, cbStarted })`, then drops its `FileReader` (`filereader = null`: the closure of `cbStarted` kept the 283 MB of the zip alive). Ctrl+F (Cmd+F) calls `requestEmulatorFullscreenCounterStrike()` directly (the user took out the `typeof` check, 2026-12-22: before the game, it does nothing). Ctrl+3 (Cmd+3) calls `toggleSoundCounterStrike()`, which turns all the sound of the game off, or back on (asked for by the user as DoomJS's Ctrl+3, 2026-12-22); the page stops that key (`stopPropagation`: the page listens on `document`, the engine on `window`), so the engine does not see the 3. The `keydown` listener of these keys is added in the page's `load` handler, inside its `window.top === window.self` check, as in DoomJS's page (the user's request, 2026-12-22). These three names are the only ones the port gives the page (`globals.window[...]` in `engine/platform/browser/main_browser.js`). In `cbStarted` the page also calls `startWakeLock()`, which keeps the screen on while the game runs, with the same code as the user's other pages (the user's request, 2026-12-23): it asks for a screen wake lock (`navigator.wakeLock.request("screen")`, only where the browser has `navigator.wakeLock`; a refused request is ignored), asks for it again when the lock is released, and when the page shows again (`visibilitychange`: the browser releases the lock while the page is hidden). Its `.then` and `.catch` are the page's, on a Promise of the browser: the port still makes none.
2. `CounterStrike.js` is a header comment, `"use strict"`, then `;(function () { ... })()`: the shared sections at its top level, then one function per module (`CS_filesystem`, `CS_ref`, `CS_menu`, `CS_client`, `CS_server`, `CS_engine`), registered in `CS_LIBRARIES`; `CS_engine()` runs last. The first statement is the origin check (`shared/globals.js`): the file refuses to run in a page of another origin.
3. `embedCounterStrike` needs the zip (`gameFile`, as `embedDoom` needs the IWAD) and shows nothing of its own before the game: `Sys_ZipData` holds the zip. The spinner of the page is under `#game`, whose element is transparent until the canvas shows (`main_browser.js`), so the button covers it before the pick and the game after; `cbStarted` hides it. The audio starts when the engine starts, as the player already clicked the page (`navigator.userActivation.hasBeenActive`, `SNDDMA_Init`), or at the next click or key. The engine starts with `BROWSER_ARGS` (`main_browser.js`): `-game cstrike -width 800 -height 600 -fullscreen +_vgui_menus 0 +hostname localhost +bot_quota 9 +bot_difficulty 1 +bot_join_after_player 2 +bot_auto_vacate 1 +mp_autoteambalance 1 +mp_limitteams 0 +gl_check_errors 0 +developer 0`.
4. The engine loads the other libraries by their C file names (`COM_LoadLibrary`, `CS_GetLibrary`): each module function runs once and returns its exports, as a DLL would.
   - First `Browser_Preload` (`main_browser.js`) mounts the zip and inflates its WADs, in `setTimeout` tasks of 25 ms.
   - Then `Host_Main` runs in `setTimeout` steps (`Host_StartNext`, `Host_WebContinue`), each of the 9 menu fonts a step, in the C order.
   - No task takes more than 50 ms, so Chrome prints no "[Violation]" (see `PORTING.md`, "Browser", Long tasks).
   - The page's events are ignored until the start ends.
5. Each `requestAnimationFrame` runs one pass of the C main loop (`engine/platform/browser/host_browser.js`); the engine's own timing (`fps_max`) decides when a frame runs, on the clock of the `requestAnimationFrame` timestamps (a refresh more than 1 ms early is skipped: 60 even frames a second on a 120 Hz screen). The game and its sound pause while the window has no focus or the page is hidden.

### The file system

- `filesystem/memfs.js` is the operating system of the filesystem library: a tree made from the zip's central directory (the folder that holds `valve/` is the root, wherever it is in the zip), deflated files inflated on read (`shared/inflate.js`), written files kept in memory. Case sensitive, as Linux; xash's case-insensitive emulation runs over it.
- The search order of xash: `cstrike/` before `valve/`; the port's `extras.pk3` last (lowest priority).
- Inflated files stay in a cache of 256 MB (`MEMFS_CACHE_LIMIT`), the least recently used dropped first. With 128 MB, the WADs were inflated again at each map load.
- The inflated WADs become files in memory, and memfs then reads a smaller copy of the zip without them (`memfs_pin`, `memfs_compact`: 283 → 200 MB).
- While the game plays, the cache keeps only the WADs (`Host_WebRelease`, 2 s after the play starts). While the menu, the console or the intermission shows, it inflates again what the last map load read (`Host_WebSoon`, `memfs_prefetchagain`). Sounds leave the cache once loaded (`Sound_WebUncache`).
- Files are inflated ahead in slices of time (`Q_InflateStep`, `memfs_prefetchstep`; the JS-only `WebPreload`, `WebPrefetch`, `WebPrefetchStep` of `fs_api_t`):
  - the 32 WADs before `Host_Main`;
  - while the menu shows, 4 ms a frame, the files that every map load reads (`HOST_WEB_PREFETCH`, `host_browser.js`: 940 files, 59 MB, done in less than a second), after the files of the start leave the cache;
  - then, in the same slices (about a second), the pinned WADs drop the textures that no map of the zip names (`memfs_trimstep`; the names of `decals.wad` stay): 74.5 → 41.6 MB. The old copies leave the memory at V8's next major collection, about 7 s after the menu shows.

### The port's own files (`filesystem/extras.js`)

- `extras.pk3`, a stored zip made at start in memory and put in the root of the file system: the pictures of the menu controls that xash takes from its own `extras.pk3` (check boxes, arrows, slider, close/minimize, sort arrows, the gamma test card), drawn by the port's code as 24-bit TGA (the user chose "draw the controls with your own code": xash's art has unclear licenses). `Browser_Init` sets `XASH3D_EXTRAS_PAK1=extras.pk3` (`getenv`/`setenv` of `libc.js`), and `FS_Rescan` mounts it.
- `cstrike/autoexec.cfg`, added only when the zip has none (`EXTRAS_GAME_FILES`):
  ```
  exec config.cfg
  name "Player"
  bot_chatter "off"
  bind "c" "+duck"
  scr_drawversion "0"
  setinfo "_ah" "0"
  ```
  The `exec config.cfg` comes first because of the order in which xash runs the scripts: `valve.rc` (from the zip) runs `language.cfg`, `joystick.cfg`, `autoexec.cfg` and `stuffcmds`; only then does the engine run `config.cfg`, unless an `exec config.cfg` already ran (`host.config_executed`). The zip's `cstrike/config.cfg` starts with `unbindall` and binds C to `radio3`, so it would undo the binds of `autoexec.cfg` if it ran after it. Command line `+` arguments run last (`stuffcmds`). `valve/autoexec.cfg` of the zip is not run (`cstrike/` is searched first).
  - A setting added here does not reach the user's own zip, which has its own `autoexec.cfg`: tell the user, or add it there when the user asks.
  - The name of the player is set here, after `exec config.cfg` (whose "Shinji" makes Multiplayer ask for a name), and not on the command line (it was `+name Player` until 2026-12-23): the command line runs after every config file, so a zip could not give its own name. A zip with its own `cstrike/autoexec.cfg` runs that one instead of the port's, and must then give the port's settings too: the user's own copy of the zip has one with his name (2026-12-23).
  - A new setting the user asks for is one more line here (with a comment), and one more item in `PORTING.md`, "Files". Check the cvar's name and values in the C source (`bot_chatter` takes `off`, `radio`, `minimal`, `normal`).

### Video

- The canvas is 800x600 pixels (`-width 800 -height 600 -fullscreen`), stretched by CSS to the whole element of the page, without keeping proportions (`VID_WebLayout`, `engine/platform/browser/vid_browser.js`). The mouse maps CSS pixels to canvas pixels through `getBoundingClientRect`, separately for x and y (`in_browser.js`).
- The video modes the menu lists (`R_GetVideoMode`) are: the size of the element, the size of the screen, and the modes of `VID_WEB_MODES` that fit the screen, sorted (`VID_WebCompareModes`). `vid_mode` (only storage in xash, an index of that list) is kept on the mode of the window by `VID_WebStoreModeIndex`, so Video Modes shows 800x600 selected.
- The renderer (`ref/gl/`, ported as it is) calls OpenGL 1.x (`pglBegin`, `pglTexEnvi`, matrices...); `ref/gl/webgl/` gives it those functions over WebGL 1, as xash's `gl2_shim` does over GLES 2 (immediate mode batched into vertex arrays, the fixed pipeline as shader programs, textures with their base formats).
- WebGL 1 has no `GL_ARB_texture_non_power_of_two`, so ref_gl rounds textures to powers of two. Textures without mipmaps and with clamp (`TF_NOMIPMAP | TF_CLAMP`, which includes `TF_IMAGE`, the menu pictures) keep their real size (`GL_SetTextureDimensions`, `ref/gl/gl_image.js`): WebGL 1 draws those. Without this, the 256x88 tiles of the bottom row of the menu background became 64 high and left a black strip.

### Sound

The engine mixes as in C into its DMA ring (`s_mix.js`, `s_dsp.js`); `engine/platform/browser/s_browser.js` copies each mixed block into an `AudioBuffer` played by an `AudioBufferSourceNode` started at its time on the audio clock. MP3 music is decoded by the browser (`decodeAudioData`, callback form). Audio starts after the first click or key (browser rule). The audio context runs at 44100 (the engine's rate), so the blocks join on exact samples; the engine mixes further ahead when frames come slowly (`SNDDMA_ExtraLead`). See the comment at the top of `s_browser.js` and `PORTING.md`, "Browser".

Ctrl+3 in the page turns all the sound off, or back on (`toggleSoundCounterStrike`, `SNDDMA_WebToggleSound`): the gain of the `GainNode` that every block plays through goes to 0 or 1. The engine goes on mixing, so the sounds and the music come back where they would be, and the volumes of the game do not change. Pressed before the audio context exists, it is remembered.

### Input

`KeyboardEvent.code` gives the engine's key numbers (by the place of the key, as SDL scancodes); text (console, chat, fields) comes from `KeyboardEvent.key` while the engine asks for text. The mouse: the canvas position for the menu cursor, Pointer Lock and `movementX`/`movementY` in the game. Events are queued and handed to the engine at the start of a frame (`in_browser.js`, `host_browser.js`).

### Menu

- mainui draws its text with a custom font renderer: `menu/font/CanvasFont.js` (JS only) draws each glyph with a 2D canvas (`fillText`, "Trebuchet MS" and "Tahoma", or the browser's sans-serif), reads it back, and gives it to mainui's atlas code (`BaseFontBackend.js`). The atlas copies `height - 1` rows of each glyph (as the C++), so `m_iHeight` is the ascent, plus the descent of the real glyphs ("gjpqy..."), rounded up, plus 1; otherwise the bottoms of y, g, p are cut.
- valve.zip has no banners (`gfx/shell/head_*`), picture buttons (`btns_main`, `btn_*`) nor `splash`: mainui draws text for them, as C does when they are missing. The buttons are drawn with the blur fonts (heavy blur blended, light blur additive when focused); the menu titles (the banner text, `Framework.js`) the same way at the user's request (in C its heavy blur is additive, which made it unreadable).
- The background is the zip's `resource/BackgroundLayout.txt` (12 TGA tiles, 800x600).

## Cleaner.htm

The user asked (2026-12-22) for 10 agents to find which files of `valve.zip` the port does not need, and then for a page, `Cleaner.htm` (ES5, no dependencies), that opens a zip the player picks, removes those files and downloads a zip "with the highest compression possible".

The list (`CLEANER_REMOVE` in the page):

- Paths from the folder that holds `valve/` and `cstrike/`, in lower case; one that ends with `/` is a whole folder (a folder all of whose files go). 1,313 rules for 4,089 files of `valve.zip`: 111.9 MB of its 282.3 MB (compressed), 4,207 entries with the folders.
- How it was found: 9 agents took one part of the zip each (root files and binaries, WADs, maps and overviews, models, `cstrike/sound`, the voices of Half-Life, the other sounds of `valve/`, gfx and resource, sprites) and read `CounterStrike.js`, the entities of the 25 maps, the models (texture and sequence files, animation events), `sentences.txt`, `hud.txt`, `de_storm.res`... A 10th ran the port on the 25 maps and the menus and logged every path the filesystem looked up (`trace.js`).
- What goes, in short: the libraries (`dlls/`, `cl_dlls/`: the port has its own), the files of `valve/` that one of `cstrike/` with the same path hides, Half-Life content (maps, monsters, their voices, `vox`, `fvox`, music, skies, sprites), the VGUI files (`+_vgui_menus 0`), the 320 HUD sprites (the HUD is always 640), the overviews of Half-Life maps, the sky sides in `.bmp`, the `.res` layouts, 9 WADs no map takes a texture from, the bot voices of `radio/bot/`.
- Kept on purpose: everything any of the 25 maps, the server, the client, the engine or the menu reads, checks or lists in a way the player could notice. Two kinds are touched but not heard or seen, and go: the bot voices (`BotPhraseManager::Initialize` checks each file `BotChatter.db` names at each map start, but with `bot_chatter "off"` none plays) and 9 Half-Life player models (Customize lists them for a control that `nomodels "1"` never adds; it writes back the same `model "gordon"`).
- Checked and still removed, though the trace agent suggested keeping them: `cstrike/sound/weapons/generic_shot_reload.wav` (the client plays it for a `ReloadSound` message with 0, which only `DefaultReload` sends, and the shotguns reload with `DefaultShotgunReload`) and the 320 HUD sprites (`m_iRes` is always 640 in cs16-client). `valve/sound/items/cliprelease1.wav` stays: the draw animation of the MAC-10 plays it.
- The list holds for the port as it is: the settings it depends on are `bot_chatter "off"`, `+_vgui_menus 0`, the 640 HUD, `nomodels "1"`, `r_detailtextures 0` (the zip's `config.cfg`), the 25 maps. A change of one of them (or new code that reads files) means the list must be checked again (see "Testing", Cleaner).

The page:

- Its look, as the user asked (2026-12-22): a white page with the title "Counter-Strike ZIP Cleaner" (in the tab and as its heading), a line that says what it does ("Select your ZIP file..."), a file input, a "Generate Counter Strike.zip" button (enabled once a file is picked), a log of the steps (`#log`: the reading with its percent, the cleaning with its percent, then the entries removed and kept and the new size, or an `ERROR:` line), and a green link that appears at the end and downloads the new zip as `Counter Strike.zip` (`CLEANER_OUTPUT`; `↓ Download Counter Strike.zip (159.9 MB)`). The input and the button are disabled while it works. No spinner, no upload button.
- It reads the zip (`FileReader`), finds the root as `memfs_mount` does, and keeps every entry that is not on the list, a file outside the root, and each folder that still holds a file (an empty folder of the zip stays).
- Each file that stays is inflated and checked (CRC-32), deflated again in workers (`navigator.hardwareConcurrency - 1`, at most 16, made from a `Blob` URL of the page's own functions: they work from `file://`), in pieces of 1 MB, each with the 32 KB before it as dictionary and joined by empty stored blocks. The new data is inflated again and checked, and the smallest of the new data, the old data and the file stored goes into the zip. A file that is damaged, encrypted or of another method is copied as it is. Without workers, the page deflates a piece per task. No ZIP64 (the port does not read it either).
- The deflater (`CleanerCodec`): every match of each position (hash chains), an optimal parse of each block (the shortest path for the costs of the block's own Huffman codes, up to 8 passes), blocks split where the data changes, the run length symbols of the header chosen for the fewest bits, and per block the smallest of dynamic, fixed and stored. On the game files it gives 4 to 12% less than zlib at level 9.
- On `valve.zip` (Chrome, Mac M4 Pro, 11 workers): 283.1 MB → 159.9 MB in about 30 seconds; the files that stay take 6.2% less than in the original zip. The game then uses less memory too: the tab 496 → 379 MB at the menu, 646 → 526 MB in a match (`mem.js` with `NOGC=1`).

## Changing the menu: what was learned

- To take a control out of a mainui screen, prefer `AddItem(item)` then `item.Hide()` (`QMF_HIDDEN`: not drawn, no input). An item never added has no parent (`m_pParent` null), and code that reaches the menu through it crashes: `VideoModes` crashed in `GetRendererConfig` ("Cannot read properties of null (reading 'renderersModel')") when Renderer and Window mode were left out. Leaving an item out is fine only when nothing calls it (Main's Readme, Previews, Minimize, Close; Audio's DSP and vibration controls, whose values are still read and written back). After such a change, press the screen's buttons (Apply, Done, OK, Cancel) in the real page.
- Buttons that are removed leave their positions to the others: recompute the coordinates of the following buttons (`Main.js`, `VidInit2`), and the click positions of the tests change (see "Testing").
- C code that the port turns off stays as code, behind a JS flag set to false and named in a `// JS only:` comment (`PlayerSetup_web_gamebuttons` in `PlayerSetup.js`, `Cmd_CheckMapsList_readmaps` in `con_utils.js`), not as commented-out lines: commented out, the C constants and functions it uses become unused, three new ESLint problems in `CounterStrike.js` (found and fixed on 2026-12-22).
- The in-game menu (Escape in a match) is the same `CMenuMain` with Console, Disconnect and Resume game added.

## Testing

### Checks of the source

- `NODE_PATH=<folder with acorn> node tools/check.js` (or `npm install` in `tools/`): must say `0 problems reported`. It parses `CounterStrike.js` and the script of `CounterStrike.htm` with acorn, `ecmaVersion: 5`, and reports each problem by line of `CounterStrike.js` and section (`--file engine/common/cmd.js` or `--module server` for one section or module).
- `node tools/prettier` (from the project folder): must say "All matched files use Prettier code style!" (on 2026-12-22 it did, for every file). Since the page loads `CounterStrike.min.js`, it reports that file (one line, not in Prettier's format), and only it: that is expected. It reads every `.js`, `.htm` and `.md` file under the folder it runs in, `CounterStrike.js` too (about 10 seconds); `node tools/prettier fix` rewrites them. Write new code and text already in its format. Its settings: 2 spaces, no semicolons, `printWidth` 85, `trailingComma` es5, `arrowParens` always, Markdown `proseWrap` preserve (one line per paragraph and per list item; wide tables get padded, so prefer lists).
- `node tools/eslint` (from the project folder): the user's rules (see `PORTING.md`, "Tools"). It reports many problems, which the user chose to leave (see "ESLint" below): new code must not add any (keep the port's own tools at none), but do not fix the old ones.
- `node tools/chrome.js --es5 ...`: the port in a page without anything later than ES5 (`tools/es5only.js`); on 2026-12-22 a match on de_dust2 ran so with no error, and at the end of that day a match on cs_assault with the scoreboard and the spectator camera after a death, and one on de_dust2 after `src/` was removed. The real page can be tried so too: give `require("tools/es5only.js").source` to `Page.addScriptToEvaluateOnNewDocument` before `Page.navigate` (on 2026-12-22, the button, the menu and a match ran with no error).
- Write changes of `CounterStrike.js` already in Prettier's format: the sections of a module are indented by 4 spaces, the shared ones by 2, and a line has at most 85 characters with its indentation.
- Node prints a `MODULE_TYPELESS_PACKAGE_JSON` warning before `prettier.js` and `eslint.js` (ES modules in `.js` files; `tools/package.json` has no `"type"`, which the other tools need). It is harmless.

### ESLint

First run, 2026-12-22, right after `tools/eslint.js` was copied: 100,120 problems in all.

- `tools/`: none (the 8 it found in the port's own tools were fixed).
- `CounterStrike.js`: 4,932. 3,830 `no-unused-vars` (definitions of the C code that the port never uses: constants, functions, parameters), 741 tab characters (inside the original C comments, kept as they are), 339 `no-shadow` (C names that hide another one), 22 `one-var`.
- `src/`, file by file: about 95,000, nearly all `no-undef`: a file used the names of the other files of its module and of `shared/`, which ESLint does not see when it reads one file at a time. They went away with `src/`.
- `CounterStrike.htm`: 2 `no-undef` (`embedCounterStrike`, `requestEmulatorFullscreenCounterStrike`, which `CounterStrike.js` gives the page).

Last run, at the end of 2026-12-22, after `src/` was removed: 4,934 in all. `CounterStrike.js` has the same 4,932 problems as the first run, message for message (compare the messages without the line numbers, which moved); `CounterStrike.htm` the same 2; `tools/` none.

After the memory work, `CounterStrike.js` has 4,931 (an unused constant went away). Ctrl+3 added a third `no-undef` to `CounterStrike.htm` (`toggleSoundCounterStrike`, which `CounterStrike.js` gives the page). Since the page loads `CounterStrike.min.js`, ESLint reads that file too: 63,240 problems there (68,174 in all), which are not the port's; 63,786 (68,720 in all) in the file of `tools/minify.js` (2026-12-23), which adds none (`tools/` has none). To compare `CounterStrike.js` alone, run ESLint in a scratch folder that holds only a copy of it.

Asked whether to fix them as in DoomJS (an `// eslint-disable-next-line no-unused-vars` before each unused C definition, `no-shadow` before each C name that hides another, spaces for the tabs of the comments), the user said "no, leave it" (2026-12-22). So they stay: do not add those comments, do not change the C comments, unless the user asks. Code written from now on follows the rules (see `PORTING.md`, "Language rules"), so that it adds no new problem.

### Headless Chrome

- `node tools/chrome.js --seconds 60 --args "+maxplayers 12 +map de_dust2" --steps "9:key:2;;11:key:5;;30:shot:round"`: makes a debug copy of `CounterStrike.js` with an eval hook in each module, makes a test page that loads the zip without the picker, and runs it. See the comment at the top of `tools/chrome.js` (steps, `--eval` inside a module with `ref|`, `client|`, `server|`, `menu|`, `--hang`). Add `+developer 2` to see the engine's messages.
- The real page must be tested too: open `CounterStrike.htm` through the DevTools protocol (`--remote-debugging-port`), give the zip to its file input with `DOM.setFileInputFiles`, wait about 20 seconds for the main menu, then click and screenshot (`Input.dispatchMouseEvent`, `Page.captureScreenshot`; a `clip` with `scale` zooms into small text). A mouse wheel event needs a `mouseMoved` over the target first.
- Click positions in a 1024x681 page (window 1024x768): main menu Options (160,547), Multiplayer (183,590), Quit (140,632); Multiplayer: LAN game (135,221); LAN game: de_dust2 in the list (617,511), OK (94,265); Options: Audio (110,265), Video (110,309); Video: Video modes (150,265); Apply/Done about (108,221). In a match: `2` then `5` (Counter-Terrorists, auto-select).
- Headless Chrome's screen is 800x600, which changes the list of video modes: emulate a real screen with `Emulation.setDeviceMetricsOverride` (`screenWidth`, `screenHeight`).
- Look at the screenshots: most of the user's reports are about what the screen shows.
- The spectator camera after a death: an eval in the server kills the player from an enemy bot (`server|UTIL_PlayerByIndex(1).TakeDamage(bot.pev, bot.pev, 500, DMG_BULLET)`, with a bot whose `m_iTeam` is `TERRORIST`), then print the label (`client|gHUD.m_SpectatorGui.label.m_szNameAndHealth`) next to the real health of the player the camera shows (`server|` the `pev.health` of `UTIL_PlayerByIndex(UTIL_PlayerByIndex(1).pev.iuser2)`), every half second, through the death cam (the camera shows the dead player for about 4 seconds) and after it. Hurt the killer during the death cam too: the user's report was about what the label shows in each moment.

### Speed

- Measure with a real GPU (`--use-angle=metal --enable-gpu --ignore-gpu-blocklist`): SwiftShader hides the GPU stalls the user sees and adds others. Count the frames, the time of each `requestAnimationFrame` callback, the intervals between them, and the gaps between the starts of the `AudioBufferSourceNode`s (wrap `requestAnimationFrame` and `AudioBufferSourceNode.prototype.start` in the page).
- The CPU profiler (`Profiler.start`) blocks the page for about 0.35 s when it starts (the 12 MB script): a false stall and a false gap in the sound. Measure stalls without it; use it only to see where the time goes.
- "GPU stall due to ReadPixels" in headless Chrome comes from the test (the screenshots of `Page.captureScreenshot`; `chrome.js` without the real GPU shows a few during the start too, with the code of before as well), not from a change of the port.
- The scratchpad of the session that made it faster had the measuring scripts (`perf/prof.js`, `perf/P10/prof2.js` with `NOPROF=1`) and each agent's tests (`perf/P*/`); a reboot clears it.

### Memory

- Measure the real page with the real GPU at three points (page loaded, menu + 4 s, in game + 10 s): `Runtime.getHeapUsage` (`usedSize`, and `backingStorageSize` for the `ArrayBuffer`s) and the footprint of the renderer and GPU processes (`footprint -p PID` on the Mac). Measure after `HeapProfiler.collectGarbage` and without it (the player sees the second); Chrome keeps freed `ArrayBuffer` pages for a while (up to 1/8 of what it holds), so the footprint moves by about 15 MB from run to run.
- A deterministic run proves a change keeps the results: the clock advancing 1/60 s per `requestAnimationFrame`, `Date` and `Math.random` fixed, the player joining the CTs, `map cs_italy` at frame 1500; it records every loopback packet (`NET_SendLoopPacket`), every console line and a dump of the client and server state at the end. Two runs of the same code give the same digests.
- The session of the memory work had these in its scratchpad (`mem/mem.js` with `NOGC=1`, `TRACE=1`, `STOP=menu`, `MENUCLICKS`; `mem/B8/tools/det.js` and `load.js`; `mem/INT/` with the integration, `compose.js` and `verify.js`); a reboot clears it.
- The second round (2026-12-23) had its tools in the scratchpad (`ram2/`: `mem.js` with `DUMP=1` for Chrome's memory-infra dumps of every process, `viol.js`, `dettools/det.js` and `state.js`, `slot.js` to run at most 4 Chromes at once, `fmtcheck.js` and `lintcmp.js` for Prettier and new ESLint problems, each agent's `R<nn>/` with its tools, and the integration in `INT/`; a reboot clears it). Tools that pick a random DevTools port collide when several run at once (one run connected to another agent's Chrome): give Chrome `--remote-debugging-port=0` and read the port from `DevToolsActivePort` in its profile. A state dump must pad the arrays made at first use as base has them (zero structs), or its digest differs.
- The third round (2026-12-23) had its tools in the scratchpad (`ram3/`; a reboot clears it): `memmean.js` (the real page, then the mean of 60 s of play, a sample every 2 s), `INT/v/memmenu.js` (the menu every second for 30 s), `INT/v/loadj.js` (the JavaScript time of each load: the sum of the `requestAnimationFrame` callbacks from the `map` command to the game), `R13/tools/mem13.js` (the garbage a second at the menu and while playing), `R13/tools/det13.js` with `MINIFY="terser options"` (the deterministic run of a minified build), and the agents' pixel checks: `R11/tools/detx.js` (`PIXFROM`, `PIXTO`, `PIXSTEP`; `FIRE` for the player firing), `R04/tools/detpix.js` (every WebGL upload), `R03/tools/dettex.js` (texture uploads), `R02/tools/det2.js` (through the menu into two maps), `INT2/tools/pixdet.js` (menu screens). What it learned:
  - One snapshot in the game falls in one of two groups about 50 MB apart, decided by V8's memory reducer (it collects only when the game allocates less than about 35 KB a millisecond): compare means of a minute of play.
  - The footprint at the menu moves with the moment of V8's next major collection: sample it every second.
  - The time of a load varies by about 50 ms from run to run and moves by whole frames (more with another session's Chromes on the machine): compare the JavaScript time of the load, and for 1 or 2 ms trust a timer of the changed code.
  - An agent's `pkill -f` stopped other agents' runs: stop only your own processes, by PID.
- The fourth round (2026-12-23) had its tools in the scratchpad (`ram4/`; a reboot clears it): those of the third round (`memmean.js`, `memmenu.js`, `loadj.js`, `viol.js`, `mem.js`, `alloc.js`, `slot.js`, `lintcmp.js`), `INT/dettools/det.js` with the `state.js` that reads the flat `cl_entity_t.ph` (`unflatPh`), `R09/tools/detalloc.js` and `an2.js` (the garbage of a deterministic run, by module and function), `R10/tools/detx.js` (pixels), `R19/tools/dettex.js` (every texture level), `INT/v/det2.js` (the menu, de_dust2, the console, cs_italy), `R03/tools/startj.js` (the time of the start), and each agent's `REPORT.md`. What it learned:
  - A field made as `0` that later holds a fraction makes V8 drop its maps and the optimized code built on them; `node --trace-generalization` and Chrome's `--log-maps` show where.
  - Chrome keeps about 3 KB of font caches for each glyph and size a canvas measures or draws, and never frees them.
  - A shader whose text changes costs a one-time compile in Metal on each machine (a frame of about 145 ms): a change of the WebGL layer that the player must not notice keeps the shaders as they are.
- The work on the two bugs (2026-12-24 and 25) had its tools in the scratchpad (a reboot clears it):
  - `bd/`, the 20 agents. `C01/tools/bomb.js` plants a bomb and ends the round every way, with a log of every sound and mixer channel a frame. `C07/tools/aud.js` measures the audio output. `D01/tools/run.sh` with `analyze.py` runs the reload cycles at the paces `ms15`, `60`, `r120` and `jit`. `D02/tools/dd.js` buys ammo with the gun empty. `slot.js` runs at most N Chromes at once (`SLOTS=6`).
  - `verify/`, `verify2/` and `verify3/`, the three rounds. `V09/tools/wpn.js` runs every weapon, with `TURBO=1` for frames back to back (byte-identical, about 4 times faster). `W07/tools/v7.js` and `cmp2.js` compare the `CL_WeaponAnim` calls of two builds. `V05` and `W03` run the real page with conditional breakpoints placed by a source map of the minified file. `W10/tools/rp10.js` plays the real page with real input. `W05/tools/w5.js` runs natural matches with bots.
- What that work learned:
  - xash ignores userinfo changes that come too fast, and the penalty grows: from about the 5th `cl_lw` toggle on, the server never saw it. A test that toggles `cl_lw` needs `+sv_userinfo_enable_penalty 0`.
  - With 10 agents and 6 Chrome slots, agents waited 15 to 60 minutes for a slot. Give each agent few runs: in the third round, 3 runs and 20 minutes each, all ten were done in about 18 minutes.
  - In the loopback game each command is predicted once with `runfuncs`, from the server's last frame (no replays).
- Chrome's "[Violation]" messages (a task over 50 ms; an event handler over 150 ms): `Log.enable` and `Log.startViolationsReport` (`config: [{ name: "longTask", threshold: 50 }, ...]`) send them to the DevTools protocol as `Log.entryAdded` with `source` "violation". The session of the long tasks used `viol.js` in its scratchpad (`viol/`): the real page with the real GPU, the zip, Multiplayer > LAN game > de_dust2 > OK, the CTs, 8 s of play; it printed the violations, and with the profiler on (`PROF=1`) every stretch of JS over 50 ms with its functions. Its profile joins tasks that follow each other with no idle time: trust Chrome's messages for what a task is. Measure the messages with the profiler off (`PROF=0`).

### Cleaner

How `Cleaner.htm` and its list were checked (2026-12-22), and how to check them again after a change of the port that reads files:

- The page in headless Chrome: `DOM.setFileInputFiles` on `#picker`, a click on `#clean`, wait for `#download`, click it with `Browser.setDownloadBehavior` set. Then, with Python's `zipfile`: `testzip()` passes, every file that stays has the same bytes and metadata as in the original, nothing is removed that the list does not name, no file is bigger than before. Run it with `es5only.js` and with `window.Worker` undefined too (and on a small zip whose root is inside a folder, with a file outside it).
- Two runs of the same page give the same zip, byte for byte. The port's own `Q_Inflate` inflates every entry of it.
- The deterministic run of "Memory" on the original zip and on the cleaned one gives the same packets and the same state; the console differs only by the "Adding WAD" lines (with `+developer 2`) of the 9 WADs removed.
- A trace of the port (every path the filesystem looks up: the menus, the 25 maps, a few seconds of play on each) on the cleaned zip: no new missing file the game asks for, beyond the removed ones it only checks or lists: the bot voices, the 9 player models, and 3 WADs that de_airstrip, de_aztec, de_inferno and de_vertigo name in their `wad` key but take no texture from (`Mod_LoadEntities` skips a missing WAD silently; each texture of the 25 maps comes from the same WAD as before). The console differs only by what changes from match to match (kills, bots kicked).
- The real page with the cleaned zip: menu, LAN game, de_dust2, a match at 60 frames a second.
- The scratchpad of that session (`clean/`) had the agents' brief and reports (`out/A1`…`A10`, `trace.js` in `A10`), the integration (`int/integrate.py`, `rules.json`), the page's pieces and tests (`cleaner/`: `build.py`, `runpage2.js`, `verify.py`); a reboot clears it.

## Known limitations

- Not ported (see `PORTING.md`, "What is not ported"): network play, voice, demos, VGUI (the HUD's own team and buy menus are used, `+_vgui_menus 0`), videos, touch, gamepads, the software renderer, yapb.
- Untranslated `StringsList_194`: valve.zip lacks the files that hold it (cs16-client and xash extras), not a bug of the port. `#Cstrike_HEALTH`, `#Cstrike_ACCOUNT` and `#Cstrike_DEFUSE_KIT` (the same case) get "HP", "Money" and "D. Kit" from the client (`LOCALIZE_PORT_STRINGS`, `vgui_parser.js`) when no file gives them.
- Player models dark in the shadows of de_dust2's CT spawn: xash's own lighting with the zip's `config.cfg` (`brightness 1`, `gl_overbright 0`), checked against the BSP.
- "You have the bomb! ..." still shows at the start of a round with `setinfo "_ah" "0"`, and so do "You are the VIP", the defuse kit, "Only CT can move hostages", the team killer warning and `#Spec_Duck`: ReGameDLL sends them with `bOverride` (`CBasePlayer::GiveC4`, `HintMessageEx`), which skips the player's Auto help, as in the original game. No cvar turns them off; the user was told and left them (2026-12-22).
- "Fire in the hole!" still plays when someone throws a grenade: it is the grenade code, not `bot_chatter`. With C crouching, `radio3` has no key; Ctrl still crouches.
- DDS, KTX2, Ogg Vorbis and Opus files are not loaded; QBSP2 maps, sequence groups above 0, bone weights and chrome textures were never exercised (no test data).
- Found by the agents of the two bugs (2026-12-24) and left as C has them: with attack held through the end of a reload the client sometimes predicts two shots; in one run CT bots began a defuse and gave it up 8 times of 9 (`mp_freezetime 1`); after a defuse the radio's "Bomb has been defused" cuts "Counter-Terrorists win" at its start.
- Edge cases ported as C has them: `msprite_t.radius` read as an int (huge), `func_tank` spread index off by one, a division by zero in `trigger_changelevel` gives 0 where C traps.
- The licenses: `CounterStrike.js` is one program with code under the GPL and code of the Half-Life 1 SDK under Valve's terms (free, non-commercial use with Valve's games), which the GPL does not allow to add. The notices say so (see "Licenses" at the top); the conflict itself would need the client in a file of its own, a rewrite of the parts of Valve, or an exception from the authors of xash3d-fwgs.
- Chrome prints one "[Violation] 'requestAnimationFrame' handler took ~125ms" at each map load. It is ReGameDLL's `CWorld::Precache`, one call into the game library, and the user chose to leave it (2026-12-22, see "Long tasks" at the top).
- These still run in one task, as in C, and were not measured: a changelevel (`mp_timelimit`) and a load game.
- A map load with no menu, console or intermission before it (a `map` or `changelevel` bound to a key) takes about 100 ms more than before, with a task of about 165 ms: the cache of inflated files is dropped while the game plays (see "The file system").

## References

- `~/Downloads/GitHub/DoomJS` (read only): the user's finished Doom port; its `AGENTS.md` ("The user", "Rules that must not be broken") holds the user's general preferences, which this port follows.
- Claude's memory of this project: `~/.claude/projects/-Users-lrusso-Downloads-GitHub-CounterStrike/memory/`.
- The scratchpad of the session that made the port (`/private/tmp/claude-501/s/471877534231/scratchpad`) had the cleaned C sources (`csrc/`, made with `unifdef`), the agents' briefs (`briefs/`) and notes (`notes/<agent>.md`: interface decisions, open questions), an acorn install (`node/node_modules`), the test scripts of the real page (`realpage/`), and a copy of the last `src/` and `tools/build.js` (`backup-src/`). A reboot clears it: what matters is in this file and in `PORTING.md`.
