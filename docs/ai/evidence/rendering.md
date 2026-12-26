# Track rendering and repeated player interactions

[Evidence index](../testing.md#dated-evidence) · [Current procedures](../testing.md)

These observations apply to the builds and scenarios recorded below.

## Track rendering and responsiveness (November 14, 2026)

The repeated feedback describes delayed click/hover/tooltip feedback, seeking and roughly five-second opening after updates following 3.3.8 (0810db2). The optimization baseline is the fetched current origin/master, 4d94ebaf6c4c25fac9d444bea613e0c231f23c2c. The task branch started at that commit; another fetch before final validation found no newer base commits. This baseline already includes the November 9/10 [startup, queue](startup.md) and [animation](navigation.md#mix-motion-correction) improvements. These results do not assign the reported regression to a particular release or reproduce the full seconds-long freeze.

Normal rows now use a smaller native surface/title button and memoized decorative covers with VKUI typography, icons and theme tokens. The editor retains VKUI Cell and its drag machinery. Listening previews subscribe to their own track playback state, avoiding unrelated updates in retained hidden cards. Slider hover previews perform one geometry read/update per animation frame, with cancellation and a memoized range control. No startup requests, media protocol, background polling or critical data dependencies were added. [Rendering contracts](../ui-debugging.md#track-rendering) describe the boundaries.

### Controlled full-runtime production comparison

An isolated Chrome 156 automation profile ran the actual extension manifest, service worker, offscreen Audio document and ordinary production frontend at 780x600. The same extension installation retained a synthetic account, 1000-track radio queue and local silent WAV. HTTPS requests were rejected by the fixture, so VK authentication/network arrival and remote covers are outside these results. Frontend assets were overlaid and the UI reloaded without reinstalling/resetting the runtime. Baseline assets were index-C9qna2cq.js; candidate assets were index-Ba_OwavX.js. Builds/tests finished before accepted performance samples. The toolbar popup remained closed during tab benchmarks.

Fresh UI document samples used retained cache, a paused player and 10x frontend CPU slowdown. First rows is DOM arrival of playable controls, not a skeleton. The two-animation-frame observation after insertion is an approximation of a presentation opportunity, not a formal browser paint metric. Times are relative to document navigation. Each column below is the median of three runs.

| 1000-track queue, 10x CPU | Current master | Candidate |
|---|---:|---:|
| First track controls in DOM, ms | 637 | 644 |
| Two frames after first controls, ms | 677 | 678 |
| All loaded rows in DOM, ms | 3005 | 1709 |
| Largest observed JS long task, ms | 505 | 261 |
| Final DOM elements | 32463 | 18463 |

The first/all/largest individual samples were (637,3791,535), (620,2783,505), (765,3005,492) ms on master and (915,2111,268), (644,1709,261), (536,1457,250) ms on the candidate. Complete-list arrival improved by approximately 43% and the median largest JS task by 48%; first usable content stayed comparable. Full-list rendering still has a substantial blocking task under this stress throttle.

Ordinary production traces measured three marked 5.5-second windows during real local-WAV playback, resetting position to ten seconds and settling before each window. Playback remained active and time advanced from ten to sixteen seconds in every window. Events were attributed to the extension frame's process and CrRendererMain. RunTask totals describe renderer main-thread work, including rendering, rather than JavaScript-only long tasks or total operating-system CPU.

| Playing a loaded 1000-track queue | Current master samples, ms | Candidate samples, ms |
|---|---|---|
| Main-thread work per window, 10x CPU | 622 / 619 / 617 | 466 / 846 / 478 |
| Largest task per window, 10x CPU | 97 / 103 / 99 | 72 / 219 / 76 |
| Main-thread work per window, default CPU | 64 / 91 / 62 | 46 / 101 / 46 |
| Largest task per window, default CPU | 9.6 / 9.9 / 9.7 | 6.7 / 22.8 / 6.1 |

Median main-thread work fell approximately 23% under 10x slowdown and 27% at default CPU. The candidate's second window had an outlier at both rates; all samples are retained. Neither build had tasks over 50 ms in the default-CPU playback windows. These lab figures do not establish an equivalent reduction in total extension CPU, GPU cost or behavior on physical low-end hardware. An earlier trace collected concurrently with check was discarded and excluded.

A trusted pointer sequence paused, selected Next, selected Previous, sought at the timeline midpoint, then paused again. EventTiming click durations were 32/88/64/120/80 ms on master and 24/32/32/88/40 ms on the candidate, at 10x slowdown. The sequence median was 80 versus 32 ms; seeking was 120 versus 88 ms. These are individual interaction observations, not a field INP percentile. Both sequences ended paused near 62 seconds without playbackError. Handler processing itself remained short; input delay and presentation account for most of the measured latency.

### React recordings and behavior

Separate opt-in profiling builds replaced a one-track queue with the same 1000 tracks at 10x CPU. Master recorded eight commits, 1272 ms total render time and a largest render of 1186 ms. The candidate recorded seven commits, 636 ms total and a largest render of 593 ms. The largest candidate commit report attributed the tree to CurrentPlaylist, InfinityContent and List, including the track subtree. These render durations span React work and do not represent continuous production blocking. The profiling library retains cached durations for unchanged fibers: component totals/ancestors and componentsChanged must not be summed or interpreted as exclusive work or exact rerender counts.

The normal candidate preserved the original 58 px row, 48 px cover, 15/20 px regular title and 13/16 px subtitle in browser computed styles. Light/dark screenshots were inspected. All 1000 loaded playback buttons, including track 1000, appeared in Chrome's accessibility snapshot before scrolling. Focusing the last title scrolled it into view and prepared its action controls; metadata retained user-select text. An experimental content-visibility variant exposed only 20 playback buttons and was rejected. Render grouping and additional compositor/containment experiments did not show a reliable overall-work improvement and were removed.

The actual toolbar popup measured 780x600 with eight fixture tracks, no horizontal overflow and working focus on its final track. An eight-track queue entered the unchanged VKUI editor, moved its first track down and restored the original order on cancel. Native keyboard range changes emitted seek commands and Escape dismissed the preview without moving focus. The ordinary frontend had no profiling registration and no warning/error console entries after the final reload. Playback was paused, the temporary popup closed and emulation reset before closing the isolated browser.

[Render-isolation regressions](../../../tests/front/render-isolation.test.ts) verify zero preview renders for unrelated playback/time changes and only the affected previews after selection. [Slider regressions](../../../tests/front/player-slider.test.ts) cover latest-pointer coalescing, geometry reads, cancellation, native command behavior and preview isolation. [Cover regressions](../../../tests/front/track-image.test.ts) cover geometry, lazy loading, source/failure retirement and overlay/editor states. Existing selection, accessibility, deferred-action and queue suites remain in the full run. Validation passed npm run check, all 854 tests across 97 files, full Chrome/Firefox builds and verify:build. Firefox 160 smoke also passed temporary-addon startup, Audio snapshot, repeat and validated session reply checks; the first sandboxed MCP connection timed out, and the isolated retry outside the sandbox passed. Authenticated catalog timing, remote-cover loading, spoken assistive technology, long-session heap/GPU measurements and authenticated Firefox interaction timing remain unverified by this fixture.


## Repeated clicks and mode ordering (November 14, 2026)

This follow-up started from freshly fetched origin/master aaf5f3edf5451593159e174ad3dceece3f2757dc after PR 59 merged. Its source tree matches 4a6dfb3; the source/build comparison therefore includes the previous track-rendering optimization. A new dedicated task worktree retained that base. The user's stuck pause overlay was reproduced using the same shared TrackCell in a synthetic current queue.

### Reproduced defects and fixes

- A trusted double click on the cover SVG produced click details 1/2 and a noncollapsed Selection whose visible text was a newline while Range.toString() was empty. The first click sent TOGGLE_PLAYBACK; later clicks were suppressed by the row-wide text-selection guard. In an 18-click 1/2/3 burst, all 18 native events arrived but only one command was emitted, without long JS tasks. Blurring/clearing selection changed the symptom. This was command suppression, not a frozen media owner.
- Decorative covers are now nonselectable. The guard ignores empty/whitespace ranges and nontext targets, and intersects the actual clicked target. Merely ignoring empty ranges was insufficient: a genuine selected title or whole row also blocked cover activation. The final browser check retained the selected text and delivered all four cover commands. Text/row selection still suppresses accidental playback and artist navigation, while keyboard activation remains available.
- Repeat rendered a different Tooltip/IconButton subtree for each mode. A trusted Space press removed the focused button and left focus on BODY. One retained button now changes its label, icon, accent and description in place; focus survives every mode.
- Under 10x CPU and playback, 36 native shuffle clicks produced 36 writes with duplicate consecutive booleans and ended enabled after an even burst. The UI negated a delayed React/storage snapshot. Shuffle now sends TOGGLE_SHUFFLE, and SW calculates each boolean at the head of its existing serialized writer. REPEAT uses the same writer to avoid parallel mode calculations. Queue reordering retains its existing storage observer and supersession guard. No generic storage-atom behavior, media command ownership or request dependencies changed.

The new controlled regressions failed before their respective fixes: an empty cover range suppressed all four test clicks, repeat replaced the focused node, and 18 batched shuffle clicks ended enabled. [Selection tests](../../../tests/front/text-selection.test.ts), [player controls](../../../tests/front/playback-controls.test.ts) and [command transport tests](../../../tests/service-worker/playback-command-transport.test.ts) now cover real text/blank ranges, cover and keyboard activation, retained focus, every queued shuffle/repeat transition, a delayed first write, write-failure recovery and Chrome runtime/Firefox bridge routing.

### Ordinary production burst observations

Isolated Chrome 156 ran the full extension runtime at 780x600 with 1000 synthetic radio tracks, local covers and a local silent WAV. The fixture rejected HTTPS requests and used no VK login. The browser was driven with trusted native mouse events at fixed coordinates, including click counts 1/2/3, with requested 25/80 ms gaps or no inserted gap; event dispatch/rendering adds to the actual intervals. Both default CPU and 10x slowdown were exercised. Tests/builds finished before accepted performance recordings. CPU, renderer-main-thread work, JS long tasks and React render durations are distinct metrics.

Normal master assets were index-Ba_OwavX.js. Final frontend assets were index-BAmIQiH-.js, with the rebuilt common/SW runtime for ordered modes. Final stress bursts delivered all 36 cover toggles, all 36 shuffle commands (returning to disabled), all 18 repeat commands (returning to NONE), and 36 mute clicks (restoring volume 0.5), without playbackError. An additional cover click worked without blur. Selected title/whole-row cover activation and Enter also remained functional.

The baseline diagnostic trace exercised 18 clicks each on header play/pause, repeat, shuffle, Next, Previous, seek and volume at 10x CPU during playback. Main-thread work per burst was approximately 2195/3399/1319/4033/3225/2008/505 ms, respectively. Burst wall times differed because native dispatch waits on browser work, so these are per-command-series observations, not constant-duration CPU percentages. Next/Previous paid for repeated source replacement and UI updates, with approximately 501–566 ms layout and 213–244 ms paint per series; repeat also incurred repeated tooltip/button mounting. The renderer thread dominated the worker in the sampled trace, with visible GC and rendering work. These observations do not identify a network bottleneck or establish total OS/GPU CPU usage. Intermediate UI-only traces are diagnostic evidence, not final whole-application speedup claims.

A separate matched ordinary-production comparison measured three paused 18-click repeat bursts at 10x CPU, 80 ms requested gaps, all 1000 rows already mounted, repeat initially NONE and one second of settling after each series. Each column shows all samples; medians are calculated across three bursts.

| Repeat burst metric | Master samples | Final samples |
|---|---|---|
| Renderer main-thread work, ms | 2846 / 2919 / 2666 | 992 / 1066 / 1007 |
| Layout, ms | 290 / 260 / 280 | 132 / 136 / 132 |
| Paint, ms | 245 / 250 / 218 | 168 / 177 / 184 |
| Largest task, ms | 100 / 54 / 61 | 60 / 70 / 66 |

Median main-thread work fell from 2846 to 1007 ms (approximately 65%). Median largest-task time did not improve (61 versus 66 ms); this is a reduction in total repeated work, not elimination of every stress-throttled long task. At default CPU after pausing and settling, three approximately one-second no-input windows recorded 0.10/0.17/0.11 ms of renderer TaskDuration, with no JS/layout/style work in those metric samples. The burst did not leave an ongoing frontend loop in this fixture.

Separate React profiling of 18 repeat clicks at 10x CPU, with the queue mounted and neutral initial focus, recorded 184 commits/568 ms render time on master and 27 commits/115 ms after retaining the button. Largest render durations were 16.1 and 13.3 ms. The largest reports identified RepeatButton, TooltipIconButton and Tooltip; cached unchanged-fiber component durations must not be summed. A candidate recording that included initial queue mounting was discarded and repeated after waiting for all 1000 rows. A production setup with an unconfirmed paused state was likewise excluded from the matched paused comparison.

Final validation passed npm run check, all 864 tests across 97 files, full Chrome/Firefox builds and verify:build. Firefox 160 smoke passed startup, Audio snapshot, repeat, all 36 ordered shuffle transitions and validated session replies. The final remote refresh remained aaf5f3e.

The normal frontend was restored after profiling, test playback paused and isolated browsers closed. These checks establish the reproduced selection/focus/mode failures and the scoped burst results. They do not establish authenticated Home/catalog timing, remote-cover/network behavior, long-session heap/GPU bounds, screen-reader speech or timing on physical low-end hardware.


## Player interaction render isolation (November 14, 2026)

This task started from freshly fetched origin/master 4ab75c3d8250f8783ecd967f137b6c36ee41d5f9 after PR 60 merged, in a new dedicated worktree. Baseline normal/profile builds were saved before edits. The final remote check found the same base. Normal master frontend was index-BAmIQiH-.js; final frontend was index-DHOe3wmv.js with index-C943LVDR.css. No startup requests, media protocol, queue writers or background scheduling changed.

### Findings and implementation

Next/Previous already update the old/new active rows rather than rendering all 1000 rows. Calibrated profile observations and the existing row tests confirmed that distinction. Chrome also omits an unchanged currentPlaylist from storage change events, although SW still supplies full queue values to storage. A diagnostic that stripped those unchanged fixture values, plus inline/header containment experiments, did not establish a sufficient consistent whole-renderer improvement; none of those runtime/CSS experiments is retained.

Playback changes did rerender artist links and non-queue action subtrees inside the affected rows. Track now retains those element trees while track/user/library/restore inputs remain equal. Play-next availability follows selection separately. The header cover retains its Image subtree when the source is unchanged. Requested playback is one derived snapshot with a legacy played fallback; media acknowledgements do not rerender an unchanged explicit intent control.

VKUI IconButton still ran hover/press state machinery when hoverMode/activeMode were none. A controlled Profiler observed two redundant press commits, including the delayed reset, on both a transport button and a shared action button. The new regressions record zero commits for that press sequence. Shared controls disable the corresponding invisible state handlers; explicit custom modes retain their handlers. Next/Previous/Play keep VKUI buttons, accessible names and focus. Their immediate CSS :active feedback uses three small opacity overlays. A direct host-background experiment added paint work; paired tests supported the scoped overlay instead. No layer hint is applied to the track list.

Ordinary names no longer allocate HTML Documents through getText. Markup/entities and parser-normalized leading whitespace, CR and NUL still use the original inert parser. Nineteen decoder cases cover HTML, whitespace, Unicode and plain-name parsing avoidance. There is no global text cache. Row memoized values have the row's lifetime; mutation/account/restore inputs still invalidate them. Controlled tests failed before the artist/intent/press fixes and pass with them.

### Comparable production and React measurements

An isolated Chrome 156 profile ran the full unchanged SW/offscreen runtime, 780x600 viewport, a synthetic account, 1000 radio tracks with local covers and a local silent WAV. HTTPS requests were rejected; authenticated VK/network timing is outside these results. Builds/tests finished before accepted recordings. Profile assets were separate from ordinary builds.

A bounded React comparison started with all rows mounted, the same second track playing, 10x CPU slowdown, three trusted Next clicks at 200 ms requested intervals and one second of settling. Master recorded 11 commits and 172.5 ms total render time; the candidate recorded 10 commits and 110.9 ms, approximately 36% less render work. Largest renders were 47.5 versus 52.2 ms: the reduction is in total work, not the largest render. Cached unchanged-fiber durations in detailed reports were not summed. Earlier recordings bounded by separate tool round trips were excluded from this comparison.

A separate ordinary-build comparison reset to the same second track before each 18-click Next series, used 80 ms requested gaps, 10x CPU slowdown and one second of settling. CDP Performance metrics, without concurrent tracing/profiling, produced these three samples in milliseconds:

| Per-series metric | Master | Final |
|---|---|---|
| Renderer TaskDuration | 3048 / 3661 / 3385 | 3202 / 3417 / 3245 |
| ScriptDuration | 521 / 577 / 537 | 475 / 470 / 429 |
| LayoutDuration | 149 / 161 / 167 | 169 / 173 / 141 |

Median script work fell about 13%; median total renderer work fell about 4%, with overlapping ranges and no layout improvement. This does not establish a large whole-application CPU speedup. Earlier marked production traces also showed layout/paint/native media work beyond React. Input dispatch, source changes and rendering remain real work; a lower React duration is not a zero-latency media start.

A broader diagnostic matrix exercised 18 clicks each on header play/pause, Next, Previous, repeat, shuffle, seek, volume, mute, row cover and time format at default and 10x CPU. Costs varied by control and sample, so no universal improvement percentage is inferred. The final ordinary frontend then completed another 180 trusted clicks at default CPU, all ten controls receiving 18 events without playbackError. Recorded click-to-next-paint durations were at most 24 ms (EventTiming threshold 16 ms; shorter entries were not reported). This is a local click observation, not field INP, audible start latency or an OS CPU percentage. The inactive cover's first click selected its source and subsequent clicks toggled it correctly.

Fresh paused UI documents with retained cache at 10x CPU gave first-row samples of 387/350/358 ms on master and 590/414/380 ms on the candidate, and full-row samples of 2097/2073/2202 versus 2292/2012/2099 ms. Full completion stayed comparable; the candidate first-prefix median was later in these variable samples. No startup speedup is claimed. The two-frame observations were presentation opportunities rather than a formal browser paint metric. Existing startup data-source/ordering regressions remain unchanged.

### Behavior and validation

All 1000 playback buttons, including track 1000 before scrolling, remained in Chrome's accessibility tree. Dark/light screenshots and the held transport press were inspected. The pressed overlay had opacity 1 with the existing theme color, returned to 0 on release, and Tab/Shift+Tab preserved a visible VKUI focus outline; Enter activated Next. A row playlist dialog stayed open across a playback update, retained its trigger, closed with Escape and restored focus to that same node. An eight-track editor moved its first item down and restored the original order on cancel. The full fixture queue and ordinary assets were restored, playback paused, emulation reset and the isolated browser closed.

Validation passed npm run check, all 887 tests across 98 files, full Chrome/Firefox builds, verify:build and Firefox 160 smoke (startup, snapshot, ordered shuffle/repeat and session replies). The final style refinement also received the focused interaction/appearance checks. Physical low-end hardware, authenticated catalog/media timing, long-session heap/GPU usage and spoken assistive technology remain outside this fixture.
