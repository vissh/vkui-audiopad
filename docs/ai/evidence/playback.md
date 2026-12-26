# Chrome playback, recovery and queues

[Evidence index](../testing.md#dated-evidence) · [Current procedures](../testing.md)

These observations apply to the builds and scenarios recorded below.

## Direct MP3 recovery (December 26, 2026)

In a dedicated authenticated Firefox 162 profile, an extension tab built from the tree merged as `0fd6ea2` skipped a track in “Моя музыка”. Three accepted source commands each produced a native media error at zero played seconds. A separate Audio probe returned error code 4 and the media request returned HTTP 504. The website played the same recording. Both direct MP3 URLs in the matching legacy response advanced native playback independently.

With the updated service worker (SHA-256 prefix `3774ac5567be`), the first native source still failed. The next attempt played the selected recording through okcdn.ru. Time advanced to five seconds and the Media Session title matched. On a repeat run, immediate pause and resume preserved the playback ID and advanced from three to six seconds. Next selected another track and advanced to two seconds. Music was paused afterward. A longer pause in a separate check resulted in a new playback ID on resume. This run covered the Firefox extension tab with EQ off. Other browsers, toolbar popup behavior and long-pause position retention were outside its scope.

## Live run: November 3, 2026

Chrome DevTools MCP 1.12.0, Chrome/156.0.0.0, local working tree, extension 3.3.8. Loaded front assets/index-B-qD-COf.js matched the fresh build; offscreen was offscreen_assets/app-BNdBQXcL.js. This was an authenticated personal-session run, not offline e2e or proof of release readiness.

| Scenario | Observation |
|---|---|
| Install in a profile without extensions | Successful from the permitted system-temp copy; catalog loaded, no initial active track/current queue |
| Actual popup | Data displayed, screenshot inspected, JS bundle matched |
| Ordinary track | played=true, increasing currentTime, playbackError=null; continued after popup closure |
| Pause/resume | Position stayed at 87 seconds between reads; resume retained playbackId and advanced from that position |
| Next/previous | Selection changed both ways, new playbackId, time restarted |
| Tabs/search | Home, My music, Explore and Current playlist opened; search returned tracks, albums, playlists and lyric matches |
| Search playback | Replaced current selection and played; queue hydrated to 712 entries |
| Three rapid next commands | Three DOM clicks in one call selected expected index 3; playback continued without playbackError |
| Modals/theme | Settings/support opened and closed; Escape closed settings; light theme selected by keyboard |
| Same-path upgrade | Same ID; likeVersion/settingsVersion and localStorage.theme=light survived; activeTrack/currentPlaylist/audiosIds/playbackId/currentTime/played removed; popup showed an empty player |
| VK Mix | Start/next produced two different playing tracks with isVkMix=true, progressing time and no playback error |
| Layout | Popup and UI tab inspected; at 780x600, body/documentElement widths were both 780, with no whole-page horizontal overflow |

No SW error/warn messages were found after tested actions. Popup inline-handler CSP volume grew with requests. The separate UI tab recorded 794 such messages plus `Manifest: property 'icons' ignored, type array expected`. The warning's source remains uninvestigated; do not automatically add it to ignored errors.

Not checked: Firefox, volume, seek, shuffle/repeat, hotkeys, natural end, SW restart with live audio, offline/media failure and attempt-budget exhaustion. These remain T05/T14/T17 scenarios and offline coverage where implemented. System theme was restored and music paused afterward. Screenshots do not replace keyboard/accessibility validation.

## Live toggle follow-up: November 3, 2026

Fresh Chrome DevTools installation of the current toggle-intent implementation in an authenticated profile; tested the extension UI in a tab at 780x600, not a newly inspected popup. Loaded front assets/index-DghGlv3A.js matched the build; offscreen was offscreen_assets/app-ByLl9rtp.js. check and all 157 offline tests passed; Chrome/Firefox build output verified.

| Scenario | Observation |
|---|---|
| Fresh installation/catalog | Catalog loaded, initial player had no active runtime data; play action had an accessible name |
| Normal playback | requested=true, played=true, progressing time and no playbackError |
| Two header clicks in one JavaScript task from paused media | All 12 samples over 1.2 seconds had requested=false/played=false; position stayed at 12 and playbackId was unchanged |
| Three header clicks in one task | requested=true/played=true; same playbackId; position advanced from 12 to 13 |
| Select B while A plays, then immediately pause from the header | Old playbackId remained, requested=false/played=false; position stayed at 65 across a further 1.2-second interval |
| Resume cancelled selection | B, rather than A, became the selected playing track; time advanced and playbackError stayed null |
| Same-path installation/UPDATE | Extension ID unchanged; test volume 0.37 survived; playbackRequested and other runtime selection keys were removed; empty player did not request playback. Test volume was then removed to restore the prior missing-key default |
| UI | Screenshot of paused player inspected; expected play action visible |

The SW console had no errors/warnings in the tested flow. Page console retained the known inline-handler CSP messages and the previously recorded Web Manifest icons warning. Playback assertions above observe the SW snapshot/UI; they do not directly inspect the offscreen Audio element. Deliberately delayed network/storage, retry cancellation and cross-control/hotkey ordering are controlled offline tests. Firefox live playback, SW restart recovery, actual-popup layout and exhaustive media-failure handling were not checked in this follow-up. Music was paused before the upgrade and left stopped afterward.

## Startup/recovery follow-up: November 3, 2026

The core readiness/recovery implementation is covered offline, including the actual Chrome entrypoint, both snapshot transports, surviving playing/paused media, missing/mismatched sources, commands before restoration, initialization failure and events around the snapshot boundary. At this follow-up, check, all 176 tests in 24 files, both browser builds and verify:build passed. Do not treat the historical toggle run as restart evidence.

Chrome smoke of the startup implementation used the same staged extension ID and matched front assets/index-DKmobo-P.js and offscreen_assets/app-DagTXRMD.js. After same-path installation the catalog loaded and there was no autoplay; UPDATE cleanup removed runtime keys, including playbackInitialization, as designed. Starting a track produced played/requested=true and progress. A correlated GET_PLAYER_SNAPSHOT query returned the real Audio source identity with paused=false/playing=true and finite time/duration; after UI pause the same source reported paused=true/playing=false. The worker console had no errors/warnings. Music was left paused.

**Not verified live:** terminating only the SW while keeping offscreen Audio alive. The available Chrome DevTools MCP rejected navigation to chrome://serviceworker-internals/ (chrome: URLs are disallowed), so this run could not use its Stop control. No extension reload, synthetic storage write or popup closure is counted as a substitute. A future live check needs an allowed way to stop just the worker; compare playbackId, actual Audio position/flags, queued wake-up action and progressing time after recovery. Firefox remains offline-only. This startup-only run preceded T06 lifecycle coordination; see the later lifecycle follow-up for current evidence.

## Offscreen lifecycle follow-up: November 3, 2026

The T06 lifecycle build (front assets/index-DKmobo-P.js, offscreen_assets/app-B-FBo8HK.js) was installed over the same staged extension ID in the authenticated Chrome profile. Native Audio snapshots were queried without source URLs or personal metadata.

| Scenario | Observation |
|---|---|
| Close request during actual playback | Request rejected; document identity unchanged and Audio still playing |
| Real paused idle timer | At 305 seconds the document still existed; at 371 seconds it was absent and playbackId was null, both playback flags false and playbackError null |
| Play after idle reclamation | New offscreen existed, a new playbackId played, time advanced from the reloaded source; no playbackError |

After adding the HLS request/revision guards, the final build used offscreen_assets/app-DTg8u_2e.js (same front asset). Reinstalled that full build and rechecked actual playing/paused/requested flags, two header clicks in one task from paused media, and rejection of a close request for a recently active paused document. The same document/source survived; Audio ended paused=true/requested=false/playing=false at the same position after double toggle. SW had no errors/warnings. The suite passed all 196 tests in 26 files, check, both builds and verify:build. Music was left paused.

The six-minute timer was observed in the lifecycle build before the final HLS guard additions; it was not repeated for another six minutes in the final build. Close/API completion races and deliberately late HLS callbacks/rejected play promises are controlled offline regressions. A real HLS decoder/network matrix, Firefox live playback and isolated live SW termination/restart remain unverified. These checks do not establish the unrelated queue/delete/session/release roadmap acceptance.

## Queue follow-up: November 3–4, 2026

T07 fixes were checked with all 237 tests in 29 files, check, both browser builds and verify:build. Controlled cases include the five initially failing queue regressions, late hydration/URL/storage completions, shuffled restore order and actual page handlers with child controls adapted. Live evidence below uses the extension UI in a tab, not a fresh popup or Firefox run.

The initial queue smoke loaded front assets/index-D0xWMX5-.js and offscreen_assets/app-BqkIGr9t.js in the same authenticated Chrome profile. The home collection had only seven IDs, so it did not establish partial-queue behavior. Selecting from My music yielded 18 loaded TrackItems and 91 full IDs; current-playlist scrolling merged the next page to 68 loaded items while keeping the complete queue at 91.

| Scenario | Observation |
|---|---|
| Play-next on an existing non-active item | Moved immediately after the active ID in both collections; count preserved, one copy, playbackId unchanged |
| Enable/disable shuffle | ID membership/selection preserved, backup created, exact canonical order restored and media source unchanged |
| Real editor remove/apply | Draft did not write storage before apply; apply removed the item from metadata/full IDs, updated selection index and kept the paused media source |
| Real drag/apply | Corrected MCP targeting to the actual drag handle; draft changed before apply, stored/full order changed after apply and active index matched its ID |
| Source preservation during drag | The first long inspection outlasted idle reclamation; its null playbackId was not attributed to reordering. Recreated/paused Audio and repeated native drag/apply promptly: playbackId stayed unchanged, played=false and no playbackError |
| Layout/console | Paused current-playlist screenshot inspected; no worker errors/warnings in tested actions |

For VKUI 8, the AX text “Перенести ячейку” can identify a visually hidden span rather than the pointer target. Inspect the current DOM and drag the actual .vkuiCellDragger__host. In this run, temporary distinct role/button labels on the real handles exposed usable MCP UIDs; all temporary attributes were removed afterward. A tool's “successfully dragged” response alone did not prove reordering: verify the draft, then apply and check the stored order.

A final pagination review bound onSuccess to its mutation variables, not the hook's latest render, so a delayed page cannot relabel itself with a newer base offset. The final build loaded assets/index-DNAxkWTO.js (same offscreen asset). Reinstalled and rechecked real paging from 18 to 68 loaded items, retaining 91 full IDs with no loaded duplicates, playbackError or worker errors/warnings; Audio was paused. Delayed response/failure permutations remain controlled tests; the edit journal is not durable storage, and this smoke does not cover live worker restart or a full VK/Firefox matrix. Music was left paused and shuffle disabled.

## Playback recovery and feedback check (November 7, 2026)

The playback recovery task used an authenticated isolated Chrome profile and a staged full extension build. The real Audio/offscreen/SW path received a six-entry synthetic radio queue with invalid inline audio (no external media requests or VK library mutations). Observed exactly 15 distinct playbackIds: three source loads for each of the first five IDs, no sixth-track load, then played=false, playbackRequested=false, playbackId=null and the five-track error. Clicking “Попробовать снова” in the real card started another bounded 15-load operation from the selected track. The SW warning/error console was empty during that probe. This establishes native media-failure routing. A normal catalog selection subsequently reached played=true, advanced currentTime and cleared playbackError; it was explicitly paused after the check. This does not establish a failed live VK URL recovering successfully on a later retry or real HLS failure recovery.

The real extension tab and actual toolbar popup were checked at 780×600; light/dark cards fit without document overflow. At 1000×700, showing/removing the notice left navigation y=72, search y=124 and document height=1114 unchanged. The card stayed inside the player column with 16 px edge offsets. Initial feedback screenshots used a seeded safe playbackError; the later screenshot used the native synthetic-failure result. Screenshots are task artifacts, not committed personal catalog fixtures. The synthetic selection/queue was replaced by the normal catalog selection, verified to contain no probe IDs, and left paused; the original theme was restored. The current real queue was retained. Firefox build/offline transport checks remain separate evidence; this visual/media-failure probe covered Chrome only.
