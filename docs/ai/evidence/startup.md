# Catalog startup, scrolling and large queues

[Evidence index](../testing.md#dated-evidence) · [Current procedures](../testing.md)

These observations apply to the builds and scenarios recorded below.

## Startup and interaction performance, November 8, 2026

Before/after React MCP recordings used the actual authenticated 780×600 Chrome action popup, the same 278-track queue, default CPU/network settings and a cold UI reload with browser cache retained. The official profiling build records instrumented React render durations. These timings are separate from production paint measurements below.

| Initial route | React render total before / after, ms | DOM elements before / after |
|---|---|---|
| Home | 197.1 / 58.8 | 19,943 / 2,806 |
| My music | 195.0 / 55.6 | 19,109 / 2,291 |
| Explore | 219.7 / 81.3 | 21,588 / 4,741 |
| Radio | 187.0 / 53.6 | 18,423 / 1,576 |
| Current playlist | 164.8 / 151.9 | 17,015 / 16,783 |

Previously the hidden queue mounted on every initial route and consumed 82–117 ms of React time. First-visit page mounting removes that work from other routes and retains already visited pages. The initial 278-row queue mount remains the most expensive route.

| Interaction | Before | After |
|---|---|---|
| Queue play plus approximately 5.5 seconds of clock updates | 103.3 ms React total, 95.9 ms largest commit | 12.0 ms total, 1.5 ms largest commit |
| Four quick returns between loaded Home and Radio | 555 ms React total, 4 catalog reads | 5.7 ms total, 0 catalog reads |
| Explore, twenty 350 px scroll steps | 87.5 ms React total, 31.9 ms largest commit | 41.8 ms total, 29.1 ms largest commit |
| Cold Home request count | 8 | 2 |

Explore continued from 2955 to 4731 px through one continuation read, with lower groups and friends present. DOM counts from differently visited page histories were excluded from the scroll comparison. After 30-second freshness expired, returning Home issued one catalog read with cached content retained and approximately 10 ms total React rendering. Scrolling Home's first listening cards into view started three missing-preview reads. The other three cards remained unloaded. All six cards retained 336 px height before/after preview loading.

A separate ordinary production trace compared published c790d58's index-CDQ3I7MA.js with index-Clvvi5ED.js in the same real popup, same queue and retained browser cache, with CPU slowed fourfold and default network settings. First paint changed from 676 to 224 ms, FCP from 2400 to 784 ms and LCP from 2397 to 782 ms. CLS stayed 0. DOM elements changed from 19,951 to 2,806 and track rows from 304 to 26. Forced-reflow insight totals were 145 and 128 ms. These representative local runs establish the observed change under those conditions. Catalog network completion varied independently. The ordinary build had no React DevTools hook, and CPU emulation was restored afterward.

[Render-isolation tests](../../../tests/front/render-isolation.test.ts) cover retained drafts, playback changes affecting only relevant rows, changed local track IDs and restore expiry after navigation, including late delete completion. [Catalog tests](../../../tests/front/home-catalog.test.ts) cover freshness, invalidation and expired-data refresh. [Listening tests](../../../tests/front/listening-catalog.test.ts) control visibility and verify deferred preview loading. Check, all 735 tests across 80 files, both full builds, verify:build and the isolated Firefox 159.0 runtime smoke passed. The offscreen asset remains app-9b69GbSr.js.

The final production extension tab also retained queue edit mode across a Radio visit, cancelled the draft, switched through My music and Explore, and kept playback paused without document overflow. Explore again grew from 2955 to 4731 px and loaded friends. No JavaScript errors appeared. Chrome retained the external-manifest icons warning and the previously observed external-resource CORB issue. Instrumented heap observations varied with garbage collection, so no production memory reduction is inferred. The scoped CSS containment experiment produced inconsistent rendering benefits and was excluded from the implementation.

## Additional performance and design audit (November 9, 2026)

The audit used the authenticated production extension tab at 780×600 with the same paused 278-track queue. Each route received a fresh UI document with HTTP cache retained and normal networking. CPU was slowed fourfold for the following single observations. A MutationObserver recorded the first non-hero music-control insertion. That DOM timestamp precedes paint and is a content-arrival proxy. It is separate from LCP and interaction readiness. Counts contain only aggregate data.

| Initial route | First paint, ms | First music control in DOM, ms | Longest task, ms | DOM elements | Fetch/XHR reads |
|---|---|---|---|---|---|
| Home | 88 | 2514 | 188 | 2880 | 1 |
| My music | 68 | 1370 | 154 | 2413 | 3 |
| Explore | 72 | 1552 | 319 | 4813 | 2 |
| Radio | 72 | 920 | 109 | 1594 | 1 |
| Current playlist | 120 | 1040 | 936 | 17073 | 0 |

All five observations had zero recorded layout shift and no document-width overflow. Home used one catalog.getAudio read. Its response took 1735 ms in this sample, so network time dominated content arrival. No hidden queue rows mounted on the other initial routes. These samples characterize current costs and support no speedup percentage.

### Remaining performance work

The initial queue remains the highest-priority rendering cost. A separate normal-production trace at 4× CPU reported LCP 2093 ms, CLS 0, approximately 17,067 DOM elements and 247 ms of forced layout. The queue contained 1359 action buttons. The Chrome DOM insight highlighted a 90 ms layout affecting approximately 20,305 layout nodes and 76–79 ms style recalculations.

In the separate instrumented React build at default CPU, first visiting Current playlist from loaded Home recorded five commits, 141.1 ms total render time and a 110.1 ms largest commit. That commit reported 33.6 ms layout-effect work. Clickable and Tooltip accounted for approximately 28.7 and 22.2 ms aggregated self time in its component report. Instrumented React durations and the production browser trace have different costs.

A prospective queue-rendering change must retain full queue identity, existing metadata paging, keyboard traversal, screen-reader discovery, editable drafts and pending mutation/focus lifetimes. Measure bounded rendering or scheduling with those scenarios before choosing the implementation.

After all five pages were loaded, one rapid five-tab cycle recorded 14 React commits, 11.0 ms total render time, a 2.9 ms largest commit and zero new fetch/XHR reads. Retained pages grew the document to 28,211 elements. This is a memory/layout tradeoff to measure over longer sessions. No heap-leak conclusion was drawn. Explore scrolling recorded 20 commits, 63.8 ms total render time and a 32.9 ms largest commit. Its production feed grew from 10 to 18 groups and from 2956 to 4717 px, including friends. No persistent duplicate continuation indicator or document overflow appeared.

### Design findings and corrections

The review inspected dark/light production views, scrolled library/Explore groups, long player metadata, hover controls and the current queue. Transport/mode glyph intervals measured [12,12,12,12] px, and player track-action intervals [12,12,12] px. Hovered rows remained 58 px high with 28×32 px action targets. Repeated synthetic long title/artist strings ellipsized at 780 px without overlap or document overflow. UI reload restored the real metadata.

The elapsed-time rule targeted an absent vkuiHeadline__host class, leaving the text at 15 px. CurrentTimeButton now supplies a local class for its 11 px text and 14 px line height. A controlled DOM/CSS regression fails with the previous selector. This corrects the earlier typography claim recorded under the November 8 glyph-spacing evidence.

An unavailable friend avatar left an empty circle after an ORB-blocked photo response. Friends and related artists now use Avatar.fallbackIcon with the standard 28 px user glyph inside the existing 48 px avatar. Controlled failure regressions preserve the named clickable cell. The Web Manifest warning was reproduced with a manifest request from the HTML link. Removing that link eliminated the request and warning on a normal UI reload. The HTML-entry regression fails against the preceding source.

The final normal frontend index-B8_4xDRd.js was restored to the stable stage. The real Chrome toolbar popup was identified through extension.getViews and measured 780×600 CSS pixels. Both dark and light checks reported 11 px time with a 14 px line height, zero document overflow and the neutral failed-avatar glyph. The UI tab and actual popup had no warning/error console entries, no rel=manifest link and no manifest network request after reload. A 1216×700 tab was also inspected.

Final checks passed npm run check, all 778 tests across 84 files, full Chrome/Firefox builds, verify:build and the isolated Firefox 159.0 runtime smoke. The added entrypoint test and the rendered typography test distinguish their prior faulty sources. Default theme, Radio route and emulation were restored, the temporary popup closed and the original 278-track queue stayed paused. The remaining spoken-AT, default-palette contrast and browser-version acceptance limits still apply.

## Deferred track actions and scroll (November 9, 2026)

This comparison used a separate headless Chrome MCP session rooted in the task worktree and a temporary unpacked extension stage. The browser profile had no VK login. A synthetic 278-track queue used empty media/image URLs, stable track IDs and a signed-out account. Front networking was offline and the isolated service worker's fetch adapter rejected requests, preserving the queue during session verification. These measurements isolate rendering cost. Authenticated Home/My music/Explore/Radio response latency and playback were outside this run.

Normal production documents used a 780×600 viewport, 4× CPU slowdown and retained HTTP cache. Each of three runs started with a fresh document on Current playlist and the same full queue. A MutationObserver recorded the first track's DOM insertion. This timestamp precedes paint. The initial production asset was index-DhETkcln.js. The final production asset index-CJNyQ4az.js used deferred action preparation and layout/style containment.

| Metric | Before, three samples | After, three samples |
|---|---|---|
| First track DOM insertion, ms | 995.5 / 887.7 / 886.3 | 532.5 / 543.3 / 548.2 |
| First contentful paint, ms | 1108 / 1028 / 1008 | 608 / 616 / 624 |
| Longest task, ms | 869 / 756 / 757 | 401 / 398 / 401 |
| Initial DOM elements | 14370 | 9278 |
| Loaded track rows | 278 | 278 |
| Initially prepared action buttons | 834 | 30 |

Median first-track insertion fell from 887.7 to 543.3 ms in this fixture. The action count reflects three eligible controls per signed-out synthetic track. Authenticated tracks can expose additional actions. Titles, artists and playback controls remain mounted across all loaded rows.

Rapid scrolling advanced through the entire queue in 30 requestAnimationFrame steps. Baseline maximum frame intervals were 23.4 / 20.4 / 23.0 ms, with total sampled intervals of 483.9 / 474.8 / 476.0 ms. Final cold-pass intervals were 21.1 / 31.3 / 18.6 ms, with totals of 473.6 / 497.9 / 482.7 ms. Every final pass retained all 278 rows, prepared only the nearby action subtrees and recorded zero intervals over 50 ms. These scripted frame samples describe this browser workload.

An intermediate implementation prepared every intersecting action subtree immediately. It improved opening but increased scrolling work. The final callback-only observer schedules preparation after 150 ms of continuous proximity and cancels rows that pass through quickly. Pointer entry/down and focus bypass that wait. The [nine controlled regressions](../../../tests/front/deferred-track-actions.test.ts) cover viewport preparation, cancelled preparation, synchronous pointer/keyboard access, retained state/focus, eager editor/restore controls and observer/timer teardown.

Separate instrumented React recordings at default CPU measured the first visit from loaded Radio to Current playlist. The baseline recorded two commits, 128.6 ms total render time, a 101.0 ms largest commit and 31.0 ms layout effects in that commit. The final recording included deferred preparation and recorded eight commits, 47.9 ms total render time, a 41.7 ms largest commit and 19.3 ms layout effects in that commit. Clickable, host elements, TrackCell, Tappable and SvgIconRoot led the final aggregated self-time report. A final first-pass scroll recording, including the settled rows' deferred actions, contained six commits, 11.3 ms total render time and a 5.9 ms largest commit. React instrumentation and production browser timings have separate costs.

Separate normal-production traces with 4× CPU recorded LCP of 2352 ms before and 1352 ms after. Both recorded CLS 0.13 in this offline error-banner fixture. Trace-event totals for Layout fell from 88.0 to 59.2 ms and UpdateLayoutTree from 253.6 to 180.5 ms. Paint totals were 24.3 and 30.7 ms. These single traces supplement the repeated document/scroll samples.

An intermediate content-visibility experiment omitted distant playback buttons from Chrome's accessibility snapshot. Final CSS uses layout/style containment and preserves the complete loaded playback list in that snapshot. The smaller experimental opening times are excluded from the final table.

The actual action popup was identified through extension.getViews and retained 780×600 CSS pixels. Focusing the initially unprepared last row synchronously exposed its three eligible actions. Its height stayed 58 px. The final production accessibility snapshot exposed all 278 loaded playback buttons, including track 278 before scrolling to it. Contained scrolling reached scrollTop 15895. Entering the queue editor preserved all 278 rows and removed containment from every editable row. Cancel retained the stored 278-track queue, with zero document-width overflow. Normal production assets were restored after profiling. This is synthetic UI evidence. Authenticated dialog mutations, spoken assistive technology and personalized catalog startup retain their separate acceptance requirements.

Final npm run check, all 793 offline tests across 86 files with npm test -- --testTimeout=20000, full Chrome/Firefox builds, verify:build and the isolated Firefox 159.0 runtime smoke passed. The final smoke used npm_config_offline=true to start its cached MCP package after an online MCP initialization timeout. Six Git-based release fixtures exceeded the default five-second limit in both full and isolated local runs. Their assertions passed with the 20-second verification override. The signed-out UI console contained the expected offline resource error.

## Home startup comparison with release 3.3.9 (November 9, 2026)

The comparison built the exact bf64ccb2c72919b8c98f6b4e7aa42d323442ab52 release in its own worktree and compared it with master at 667ae32 and the progressive Home change. Separate unpacked installations used the same authenticated Chrome 156 automation profile. Fresh Home documents used 780×600 CSS pixels, normal CPU/network and retained HTTP cache. A MutationObserver recorded first track insertion, which precedes paint. Only aggregate timing, geometry and component observations were retained.

| Build | First track insertion in three runs, ms | Median, ms |
|---|---|---|
| Release 3.3.9 at bf64ccb | 676.4 / 1024.1 / 992.0 | 992.0 |
| Master at 667ae32 | 1724.2 / 1566.5 / 1787.7 | 1724.2 |
| Progressive Home, index-Dme9OgPH.js | 630.2 / 657.8 / 604.9 | 630.2 |

The old release used the legacy section read immediately. Master waited for catalog.getAudio and started legacy data only after a token failure. In three separate concurrent read-only source probes, legacy response plus parsing took 669.7 / 559.6 / 570.9 ms, while token response plus parsing took 1050.7 / 1238.4 / 1020.1 ms. Every first legacy block matched the first token block and contained nine tracks in this account. The final implementation starts both sources together, so the early legacy read can render before token session verification/catalog latency finishes. Live service latency varies.

In the final three documents, legacy network reads began at 67.4 / 69.9 / 61.7 ms and completed at 595.7 / 622.6 / 569.9 ms. The richer token catalog completed at 1374.4 / 1362.3 / 1561.7 ms and its category tiles appeared at 1411.3 / 1398.6 / 1597.9 ms. The first track retained its DOM identity, document position and 58 px height through the later response in every final run. All 27 track rows were eventually present. The loader below the first block supports scrolling while the second source is pending.

Frame sampling reproduced the Mix Play flash in master. One button instance first appeared with black text on white, then animated to white on rgb(25,25,26) over approximately 150 ms. It generated 17–19 distinct sampled style states. The old release mounted its hero after the legacy response and first exposed the settled dark palette. The progressive build exposes the dark button at 73.8 / 75.5 / 68.1 ms with one sampled palette state and one button instance per opening. Application now resolves the system scheme synchronously before ConfigProvider mounts. Explicit preferences and later system changes have controlled coverage.

Comparable foreground React MCP recordings began on a fresh Radio document and recorded the first visit to Home through data arrival plus 2.5 seconds. Master recorded 23 commits, 55.0 ms total render time and a 19.3 ms largest commit. The progressive candidate recorded 38 commits, 65.3 ms total render time and an 18.4 ms largest commit. Largest-commit layout effects were 0.3 and 0.2 ms. Clickable, Tooltip, host image/button nodes and ImageBase led the final report. This splits useful work into an earlier first result and later enrichment, with additional total React work. A preliminary background-document recording was excluded because visibility affected image/intersection work. Instrumented and normal-production timings have separate costs.

Normal-production traces recorded LCP/CLS of 1113 ms/0.00 for 3.3.9, 187 ms/0.00 for master and 151 ms/0.00 for the progressive build. The current static Mix hero can become LCP before any music arrives, so these LCP values do not measure first usable catalog latency. A profiling-build trace was excluded from the production comparison.

[Nine source-order regressions](../../../tests/front/home-progressive.test.ts) cover the fast block and loader, retained DOM/focus/layout, token-first order, failure/retry, inactive/fresh returns, account changes, empty responses and ID collisions across different block types. [Three first-commit appearance regressions](../../../tests/front/application-theme.test.ts) cover system startup, system updates, cleanup and explicit preferences through the actual Application/ConfigProvider tree. Existing accessibility coverage now expects both initial Home sources and one token continuation owner.

The final real action popup independently measured 780×600 CSS pixels, first tracks at 598.4 ms and rich category tiles at 1334.1 ms. Scrolling its contained root to 600 immediately after the first rows appeared exposed the pending loader. After enrichment, scrollTop remained 600 and the first row retained its DOM identity and document position. The Mix button had one instance and one palette throughout. The popup had zero document-width overflow and its warning/error console was empty. Its normal production asset was verified and the profiling hook was absent.

The light-mode popup also exposed its final black-on-white button palette from the first sampled frame, with one button instance. Dark and light screenshots were inspected. Normal production assets were restored after profiling, appearance emulation was reset and the temporary 3.3.9 installation was removed after comparison.

Final verification passed npm run check, the standard npm test with all 805 tests across 88 files, full Chrome/Firefox builds, verify:build and the isolated Firefox 159.0 runtime smoke. The Firefox MCP package was started from its local cache with npm_config_offline=true. These live reads and UI observations cover this authenticated account and browser profile. Network latency, other personalized catalogs and spoken assistive-technology behavior require their own measurements.

### My music and Explore progressive startup (November 9, 2026)

Compared master d660288 after PR #51 with the progressive My music/Explore change in an authenticated dedicated Chrome 156.0.8078.74 automation profile. Used visible 780×600 extension documents, ordinary production assets, a fresh query client per reload, warm browser resources, CPU 1× and no network throttling. MutationObserver recorded first loaded playback rows and server-library tiles independently of skeletons. Three samples per condition follow, in milliseconds from document navigation.

| Arrival | Master samples | Progressive samples | Median before → after |
|---|---|---|---|
| My music first track | 1585, 1453, 1782 | 891, 954, 802 | 1585 → 891 |
| My music library tile | 1722, 1686, 1920 | 580, 617, 387 | 1722 → 580 |
| Explore first track | 1418, 1496, 1209 | 1183, 1184, 962 | 1418 → 1183 |

The original library read started at 1478–1791 ms, after catalog readiness. The final build started it at 258–365 ms alongside catalog.getAudio after shared session-token acquisition. The legacy section started at 58–79 ms and delivered its first useful rows before the token catalog, whose responses finished at 1154–1937 ms in the final My music samples. No additional initial source was introduced. Explore now exposes its fast titled track group while richer token groups load below it. Its untitled legacy promotional banner is kept out of the pinned position. Nonbreaking-space normalization removes the matching token track group.

Separate ordinary production traces reported My music LCP 1643 → 808 ms and rounded CLS 0.00 for both. Explore LCP was 1256 → 1484 ms with rounded CLS 0.00, so this run establishes earlier playable rows rather than an Explore LCP improvement. Upstream VK latency varies. These samples establish this profile's observed first-content timing and request dependencies.

Comparable React MCP recordings started from a fresh Radio document, profiled activation of the target tab through first tracks plus 2.5 seconds, and retained aggregate timing and component names only. My music recorded 108 → 31 commits, total render work 59.3 → 59.8 ms and largest commit 16.7 → 20.4 ms. Explore recorded 63 → 34 commits, total 47.8 → 67.4 ms and largest 24.2 → 21.5 ms. Largest-commit reports identified Clickable, Tooltip, ImageBase, RootComponent and image/SVG nodes. Earlier content overlaps background enrichment, so total render work did not decrease in these recordings. The production first-content samples above establish the latency change.

[Controlled startup regressions](../../../tests/front/catalog-progressive.test.ts) exercise actual My music/Explore entrypoints with independently deferred sources. They cover concurrent catalog/library starts, library-first and token-first availability, stable controls/focus, exactly one library, partial failure and retry, inactive/fresh/invalidated returns, account retirement, nonbreaking-space deduplication and one token continuation owner. Replacing the feed with its master implementation makes the immediate-library-start regression fail before any response is resolved. The suite remains part of the normal npm test CI run. [Startup review](../ui-debugging.md#startup-performance-review) records the required performance review and explicit approval for new blocking dependencies.

The actual 780×600 action popup was checked separately with a temporary frontend probe delaying catalog delivery by five seconds. Loaded library tiles appeared while the music skeleton and lower catalog spinner were still visible. An early scroll reached the unfinished region. After both catalog sources completed, the same library button retained focus, the library remained unique and all 27 music rows were present. The reserved leading group differed by 2 px from its populated height in this profile. A screenshot confirmed the early library and lower loader. The create-playlist dialog opened from the retained tile and closed with Escape. Popup warning/error console messages were empty. Ordinary production assets were restored after the probe.

The restored production UI also loaded 100 Radio stations, reused My music/Explore/Radio on quick returns with zero catalog/library reads, and scrolled Explore through one continuation from 54 to 72 track rows with the friends group present. A horizontal rail advanced 400 px and the document had no horizontal overflow. The isolated Firefox 159.0 runtime smoke passed startup, Audio snapshot, repeat modes and validated session replies. Authenticated Firefox UI latency was outside this comparison.

Final verification passed npm run check, all 819 tests across 89 files with npm test -- --maxWorkers=4, full Chrome/Firefox builds, verify:build and smoke:firefox. An initial unbounded-worker run hit existing five-second UI timeouts during concurrent browser profiling. The bounded run retained default test timeouts. The [startup approval requirement](../../../AGENTS.md#startup-performance) applies to future changes across all tabs.


## Selectable metadata and large queues (November 10, 2026)

[Selection regressions](../../../tests/front/text-selection.test.ts) cover artist search, structured main/featured artists, the real Player, track-title/row clicks, unrelated selections and keyboard activation. All four tests fail against the previous click handlers. Artist/button selectors explicitly override VKUI's button.vkuiClickable__realClickable selection rule. Chrome computed styles and native pointer drags confirmed selection in the player and both artist formats in rows, with no navigation or playback commands.

[Queue regressions](../../../tests/front/queue-editor.test.ts) cover cooperative row creation, preserved row DOM/input/focus, pause on inactive pages, cleanup, timer fallback, queue-scope replacement and metadata-pagination gating. The first 12 rows mount immediately; eight more are scheduled per idle callback. Existing rows stay mounted. Source queue IDs, metadata and save/playback snapshots are unchanged. Ordinary TrackCell uses content-visibility: auto with an intrinsic block size of 58 px; editable cells opt out. Chrome focused the last of 300 offscreen rows and scrolled it into view. Both metadata buttons and title buttons computed user-select: text, with zero document overflow.

The browser checks used a separate headless Chrome profile at 780x600 and the actual extension origin. A temporary bootstrap supplied synthetic track data and validated-shaped session replies and intercepted all runtime commands/network reads. These are frontend checks, without VK authentication, real playback or library mutations. Normal production traces and instrumented React recordings are separate measurements. CPU throttling emulates less available processing time; it does not reproduce a particular low-end CPU, GPU or memory capacity.

Three production reloads with 300 tracks and 4x CPU showed median combined style/layout work of 395.5 ms before containment and 60.3 ms afterward. This isolates the CSS change; it predates cooperative queue rendering. Queue size, viewport, retained HTTP cache and offline bootstrap were held constant.

A separate 1000-track, 10x CPU stress run exposed the initial whole-queue mount. The following are single lab observations, not FPS or field-user measurements:

| Production configuration | LCP, ms | Largest main-thread task, ms |
|---|---:|---:|
| Whole queue, containment disabled | 21363 | 17334 |
| Whole queue, containment enabled | 17473 | 14726 |
| Cooperative queue, containment enabled | 3451 | 2130 |

The last row's largest task is initial application work. Later row-creation tasks were mostly much smaller, with the largest remaining listed tasks at 733 and 145 ms. Completing every row took approximately 83 seconds in this deliberately severe throttled run. Cooperative scheduling prioritizes useful initial content and input opportunities; it can increase total completion time and repeated layout work. It does not bound final DOM size or memory. Page search and discovery of the final rows require those rows to have been created.

At default CPU, comparable React recordings mounted the same 1000 synthetic tracks from an empty queue. The original build recorded two commits, 443.7 ms total render time and a 320.3 ms largest commit. The cooperative build recorded 250 commits, 475.6 ms total and a 5.7 ms largest commit. Component reports include CurrentPlaylist, Tooltip and Clickable. Reused fiber timings must not be summed as fresh work for every component in a batch. This is a reduction in individual render blocks, not total React work. Separate five-step playback/time updates on the 300-track intermediate build recorded ten commits, 10.8 ms total and a 3.3 ms largest render.

The final ordinary frontend was restored and its profiling registration was absent. With all 1000 rows mounted and CPU slowed 10x, twenty synthetic active-track/time storage updates took 68.4 ms median and 139.2 ms maximum from dispatch through two animation frames. This includes storage delivery and frame waiting; it is not a playback-start or input-latency measure. Focusing Track 1000 scrolled its existing control into view. The actual toolbar popup reported 780x600, 1000 rows, user-select: text and no document-width overflow. A final screenshot of the production tab was inspected, and its warning/error console was empty before the intentional offline artist-search check. An ordinary artist click updated the search route.

Final npm run check, all 790 tests across 86 files, both full extension builds and verify:build passed. Authenticated playback, Firefox pointer selection, spoken assistive technology, minimum-browser versions, sustained memory use and the reporting user's exact hardware/session remain outside this evidence.
