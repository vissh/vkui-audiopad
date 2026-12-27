# UI debugging and profiling

Use this workflow for popup startup, tab mounting, catalogs, scroll loading, hover/focus, dialogs and render-performance changes. [Product behavior](../product/behavior.md) owns expected results. [Testing](testing.md) links to dated observations and the offline harness. [MCP setup](mcp.md) owns shared server configuration.

## React MCP setup

The front workspace pins `react-devtools-cdt-mcp` 0.1.0. Chrome DevTools MCP 1.12.0 enables `--categoryExperimentalThirdParty=true` in .mcp.json. Regenerate client settings with `npm run mcp:sync` after source changes and restart the MCP client to load the flag. React registers its tools inside the inspected page. The Chrome server discovers them. The package README under node_modules/react-devtools-cdt-mcp describes the discovery event and callable tools. [React integration](https://react.dev/reference/dev-tools/react-devtools-cdt-mcp) documents the supported setup.

Build the extension runtime and the opt-in profiling frontend from the repository root.

```bash
./build.sh
npm run verify:build
npm run build:profile
```

The profiling build writes packages/front/dist-profile. It registers the hook before React initializes, uses react-dom/profiling, retains component names and emits source maps. Normal frontend output stays in packages/front/dist. Browser distributions in dist/ retain their normal frontend. This separation prevents a later partial runtime build from copying profiling output into a release candidate. [Configuration regression](../../scripts/front-profile.test.ts) checks that boundary.

Overlay the profiling frontend onto the same permitted temporary extension stage that already contains the full runtime and browser-specific environment.json. Refresh index.html to pick up frontend changes. Installing/reloading the extension can run UPDATE migration and media reconciliation; it is not isolated worker termination. Reserve that operation for an explicit update scenario. A UI-only iteration uses page reload and preserves the installed runtime.

After opening the profiling page, use list_3p_developer_tools and execute_3p_developer_tool. Discover schemas from the connected server. The React group includes component search/tree, owner/source inspection, start/stop profiling, trace overview and commit reports. A running client that predates the flag can use evaluate_script to dispatch the documented devtoolstooldiscovery event and call the returned execute functions. Reloading invalidates component UIDs. Verify that tools return components and timing values before reporting a working integration.

When finished, overlay the ordinary frontend from dist/<browser>_extension back onto the stage and reload the UI. Restore CPU/network/cache/theme overrides and leave playback paused. Verify the loaded asset identity and absence of the profiling registration.

## Required comparison

For a performance-sensitive UI change, capture the affected scenarios before and after with the same browser, viewport, data size, initial route, cache state and CPU/network settings.

Choose the acceptance metrics before editing. Measure first useful content, the longest blocking task and completion of all results separately. Also observe total main-thread work and final DOM size when rendering is spread across batches. An idle callback can shorten one blocking interval while adding repeated rendering/layout and delaying the complete result. Report each affected metric and retain an experiment only when its measured tradeoff fits the intended interaction. Compare against the fetched current target branch as well as any older task baseline. Repeat normal-build measurements after integrating upstream changes. [Search evidence](evidence/navigation.md#navigation-search-and-mix-follow-up-november-10-2026)

- Cold opening on Home, My music, Explore, Radio and Current playlist. Separate the fixed-size startup skeleton, account hydration, first usable response and later catalog data.
- Warm tab returns. Retained pages should preserve drafts and reuse fresh data while inactive pages stay hidden/inert.
- Scroll every affected vertical feed and horizontal rail. Observe IntersectionObserver callbacks, cursor progress, preview requests and friends/curator groups. Confirm document visibility when lazy loading stalls.
- Open and close the affected dialogs by pointer and keyboard. Inspect focus restoration, tooltip disappearance, row actions, duration restoration and background scroll position.
- Exercise playback updates with a representative loaded queue. Record which rows rerender after selection/time/metadata changes and whether queue drafts survive navigation.

Start React profiling before the interaction and stop it afterward. Record commit count, total/largest render durations, affected component names and the relevant commit report. Review library semantics before interpreting counters such as componentsChanged. State exactly which interaction and build were measured. Component props/hooks and raw traces can contain account data, credentials and signed media URLs. Persist aggregate counts, names and timings with sanitized observations.

Repeat the affected interaction in the normal production build using Chrome performance traces. Record paint/interaction/layout metrics, long tasks and request timing independently of React timings. Instrumentation changes execution cost. Use comparable repeated runs to substantiate speedup claims. Heap deltas require repeated controlled collection and equivalent state.

Build/type/lint checks, behavioral tests, React profiling and production browser checks establish different properties. A component can preserve its command behavior while becoming slower or developing visible motion defects. Acceptance for a performance or animation change therefore includes the actual interaction and its user-visible result in the ordinary build. The Mix timing-curve defect was discovered through browser observation after passing tests. [Mix motion evidence](evidence/navigation.md#mix-motion-correction)

## Startup performance review

Fast startup is a product priority. A new critical-path request, an additional awaited dependency, optional enrichment made blocking, or replacement of a fast source by a slower one requires written justification, comparable production measurements and explicit user approval before implementation. Link that approval and the measurements in the PR. An unrelated feature request does not approve slower startup.

Review changes to application imports/providers, session readiness, page queries, catalog composition and initial loading conditions for added dependencies before the first useful render. Record the previous and proposed request graph and first playable track, playlist or station timing. Keep first frame/skeleton and first usable music measurements separate. Compare fresh popup documents and warm tab returns with matching profile, viewport, foreground visibility, cache and throttling settings. React recordings identify render work, while ordinary production traces and repeated first-content samples establish user-visible latency.

The normal CI suite runs [Home source-order tests](../../tests/front/home-progressive.test.ts) and [My music/Explore startup tests](../../tests/front/catalog-progressive.test.ts). They hold slower reads unresolved and assert immediate request starts, independent visible results, stable DOM/focus, account isolation, freshness, failure/retry and one continuation owner. Preserve these invariants when adding a feature. Run the affected browser comparison for request/source or render-boundary changes. Offline tests control ordering, while the dated browser evidence records actual upstream latency.

My music mounts its library with the initial feed. Check library-first, legacy-first and token-first completion. The stable library slot follows the first music group, whose skeleton reserves its space until data arrives. Token/legacy library groups must not add another library or replace its DOM. Verify the create/edit/open/play/follow controls and show-all destination after enrichment. Explore pins its first titled legacy block, skipping untitled promotional banners when a titled block is available. Normalize whitespace when checking duplicate titles, including VK's nonbreaking spaces. Keep the fast block ahead of error feedback and later groups, including after failure and retry.

## Passive startup work

Unopened main pages already stay unmounted. Preserve their existing activation/request graph. Measure a proposed deferred dialog boundary in the real toolbar popup as well as the index.html tab: the rejected host-import experiment was fast in the tab but delayed first settings activation in the popup. Closed dialog managers therefore remain eager.
LoadingPlaceholder is a passive, theme-token span matching Skeleton's inline geometry. Track/album placeholders use noninteractive containers and VKUI typography. They deliberately omit shimmer, per-rectangle ResizeObserver/position reads and synchronization timers. Even VKUI Skeleton's noAnimation mode still measures position. Preserve dimensions, loading status/inert boundaries and pending-to-content focus while optimizing these trees. The [timer/render regression](../../tests/front/loading-placeholders.test.ts) guards the passive budget.

The existing usage counter starts after window.load, scheduled through requestIdleCallback with a timer fallback. Keep its image out of the initial HTML so an optional external response cannot hold document loading open. Check document load and first usable music separately with a delayed counter; a faster load event alone does not establish faster catalog arrival. [Dated evidence](evidence/popup.md#popup-startup-work-november-14-2026) records the controlled delay, production/React comparison and browser-access limits.

## Track rendering

TrackCell keeps loaded track text and playback controls in the DOM. Normal rows use native title and artist buttons, VKUI typography tokens and layout/style containment. Compare the compact and regular line heights when changing tokens. The queue editor retains VKUI Cell and disables containment to preserve drag geometry. A normal row reserves 48 px for its decorative cover until it approaches the viewport. TrackImage then uses native lazy loading, VKUI icon/color tokens and CSS overlays. Preserve image failure and source replacement, both themes and the playing, paused, disabled and editor appearances.

Only the controls and decorative images depend on viewport visibility. [Row visibility](../../packages/front/src/entities/track/model/observe-track-row.ts) uses IntersectionObserver on galleries and small lists. Once a vertical list reaches 128 elements, newly attached rows share a single viewport calculation. A binary search over the ordered DOM finds the first row within the 300 px margin, then a scan stops at the far edge. A scroll, resize or reordering schedules at most one check per animation frame. Keep the direct children in vertical order. Use actual row coordinates to accommodate density and font changes. The first prefix can retain its original observers.

On long lists the shared window keeps 128 recently visited passive rows for short reversals. Older rows release their covers, overlays and passive controls. Selected and directly engaged rows retain their controls as appropriate. The original titles, artist buttons and focus targets remain mounted. Check a jump to the end, a jump back, a same-length reorder and a hidden page becoming active. Count mounted image nodes after returning to the start and verify detached lists stop responding to scroll events. Check long and multi-artist names with keyboard focus. Idle labels use clipping, and a focused artist can still scroll horizontally.

The current queue and its editor each start with 12 tracks. The first deferred batch uses an idle callback with a timeout. Later batches start as transitions on animation frames with up to 1,024 ordinary rows or 224 editable rows. Inactive pages suspend appends. Vertical playlist and gallery lists also batch large cached results, while small additions of up to 128 tracks can commit immediately. [TrackRows](../../packages/front/src/widgets/track-list/ui/TrackRows.tsx) reuses a matching prefix of keyed elements. The flat list preserves focus across batch boundaries. Verify that a click during loading uses the complete committed playlist, and that changing source, metadata or radio mode updates the relevant rows.

On return to an already populated queue, measure the time from tab activation to the first unobscured row and to the following frame. The retained queue panel is the only visibility boundary. Supporting engines skip the hidden panel with content-visibility: hidden, while older engines use native hidden. Keep inactive pagination and geometry reads suspended. Test with screen-reader snapshots and real Tab presses. Hidden controls must disappear and reject programmatic focus, and the last row must be accessible again on return. Applying automatic visibility to active rows lost offscreen accessibility nodes in Chrome.

The [queue editor](../../packages/front/src/pages/current-playlist/ui/CurrentPlaylist.tsx) keeps VKUI drag and remove behavior. Keyboard move buttons use native controls with the same icon sizes, trailing margin and focus ring. Their enabled states reflect the complete draft, including rows still being mounted. Test moving the last displayed row down twice before an append. Verify its focus, apply the edits against the full queue, then check cancellation and an external queue replacement. A removal should only rerender rows with changed boundary states. Resolve the position against the committed draft when the user acts. [Editor tests](../../tests/front/queue-editor.test.ts) and [row update tests](../../tests/front/track-list-updates.test.ts) cover these cases.

The [server playlist form](../../packages/front/src/features/manage-playlists/ui/PlaylistEditor.tsx) also mounts a prefix of large selections. The first row provides a height estimate for the area below the selection. The picker and save controls keep their positions for uniform rows. All IDs, including unavailable tracks and access keys, are available to Save from the first render. Compare opening the form, appending the remaining rows, typing in both fields, moving and removing a track, toggling a choice and cancelling. Check the held focus, exact ordered IDs and stable row count after each operation. [Form tests](../../tests/front/playlist-editor.test.ts) cover the progressive and disabled states.

After adding a track to the library, keep the returned copy for library actions. Playback and the row's selected state must still follow the original playlist ID for that track, even after paging.

PlayerSlider coalesces pointer previews to one geometry read/update per animation frame and cancels pending work on pointer departure, cancellation, keyboard navigation and teardown. Its memoized VKUI range does not rerender solely because the preview moves. Verify Escape dismissal, pointer capture/release, native keyboard changes, touch and disabled ranges separately. [Slider regressions](../../tests/front/player-slider.test.ts) and [cover regressions](../../tests/front/track-image.test.ts) cover these boundaries.

Artist controls use native text-selectable buttons. Compare plain and structured artists, including featured names. Check keyboard focus, row height and text selection in both themes. Keep the pointer target separate from playback.

Action subtrees and the hidden play icon on normal covers prepare after 150 ms within a 300 px viewport margin. The overlay remains mounted while its cover is in use so its opacity transition can finish. Pointer entry prepares controls immediately. Leaving the margin cancels pending preparation. After 750 ms outside it, rows prepared by proximity or hover release their controls. Reentry within that delay preserves the same DOM nodes. Pointer down, focus and captured clicks retain controls for the rest of the row's lifetime to preserve dialog triggers, pending operations and local add/delete state. Removed rows, editable rows and environments without IntersectionObserver prepare eagerly. Ref and timer cleanup follow row teardown.

TrackActions reads session and queue availability and creates the action elements only when TrackCell mounts it. Check that a change in queue availability updates prepared controls and leaves unprepared rows alone. Only rows pending restoration subscribe to restore-window changes. Verify passive scrolling beyond the margin, immediate hover before observer delivery, keyboard focus and the visible playing and paused overlays separately.

Compare a fresh long queue, rapid first-pass scrolling and a warm second pass. For a play-next insertion near the start of a large queue, check the new row, the last mounted row, focus, playback state and the order of displaced rows. Time the complete DOM update and the following animation frame separately. State whether the interval includes storage or starts at the notification. Verify the accessibility snapshot includes the final loaded track before it has been scrolled into view. Verify keyboard focus on an initially unprepared row, retained action state, editor apply/cancel, restore controls and the actual contained action popup. The [controlled regressions](../../tests/front/deferred-track-actions.test.ts) exercise scheduling and teardown. The [dated benchmark](evidence/startup.md#deferred-track-actions-and-scroll-november-9-2026) separates synthetic rendering results from authenticated catalog latency.

## Artist and search timing

Measure the first visible enabled playback control, the first artist image and completion of the legacy permissions request separately. A token catalog may contain a usable track group before the secondary response. Keep library actions unavailable until enrichment finishes. A group missing any URL or access key waits for details so that Play and Show All cannot save temporary restrictions. Confirm that an unrelated block with an equal title cannot replace tracks and that a reordered reply preserves the focused playback control. [Artist regressions](../../tests/front/artist-progressive.test.ts) exercise these paths, optional failure, cancellation and cached returns.

Compare ordinary builds and the VK site using the same signed-in test account, query, viewport and cache policy. Include both generations of VK playback controls. Check hit testing in the viewport, including the interactive cover of the legacy audio row. A hidden retained tab, an offscreen control and a skeleton cannot establish the first usable result. Record the number of controls on each page separately. A threshold of 18 mounted controls is comparable across the observed artist, search, Home and My music pages. It does not imply that all pages contain the same content.

## Catalog image checks

Inspect both the real popup and a foreground extension tab. Compare the same route, viewport, pixel ratio, scroll position and cache policy. Record first usable music, first visible images, completion of each visible set and request counts separately. Measure image response lengths from the CDN headers when cross-origin resource timing omits sizes. A response length can describe a cached resource. It does not establish bytes sent over the wire. Count CSS backgrounds and collage tiles as well as img requests. With width descriptors, naturalWidth can report density-corrected dimensions. Check the selected request and the actual decoded file dimensions.

To isolate source selection, give both builds the same signed size variants or equivalent test fixtures. Record currentSrc and CSS dimensions at 1×, 2× and 3× after bringing each target into view. Compare the byte counts of the corresponding files on the same source images. Keep this comparison separate from before-scroll request counts, which can include different content and deferred work. Report encoded API bodies separately. Do not extrapolate image savings to audio playback or a whole session.

The lead banner has high priority, and the first grid covers start immediately. Distant cards prepare near the viewport or on keyboard focus. Scroll across the full rail and down to later groups, then return. Confirm that backgrounds, collage tiles, artist portraits, avatars and overlays load, that keyboard focus remains stable and that the original URL works as a fallback. Check both orders of legacy thumbnail pairs in a saved queue. During playback, verify the independent large artwork in the audio document and its persistence on pause. [Album tests](../../tests/front/deferred-album-actions.test.ts) and [Media Session tests](../../tests/offscreen/media-session-commands.test.ts) cover the controlled variants.

The library and single-block album grid start large cached results with 24 cards. A normal addition of up to 100 cards can commit immediately. A prefetched page must keep the same controls and focus for existing items. Check the first and last card after appending, keyboard navigation in both directions, and the grid's load-more control after the cached rows finish. Check that the cover and author avatar load together. An untouched library tile may release its playback, stats and editing controls when far away. Its title and open button must remain usable. A focused or activated tile retains its controls. In particular, the native cover button should have exactly one focus ring in a horizontal list. Test both themes and the no-hover fallback. See [album and library tests](../../tests/front/deferred-album-actions.test.ts).

## Interaction render isolation

Keep row artist and non-queue action elements stable while only playback changes. Track memoizes these trees by track/user/library/restore inputs; play-next visibility separately follows active-track selection. Real metadata, account, add/delete/restore and radio changes must still invalidate the relevant tree. Preserve mounted dialog triggers and local action state across pause/play. The header cover memoizes by image source, while requested playback uses one derived external-store snapshot so observed media acknowledgements cannot rerender unchanged intent controls.

For IconButton modes set to none, disable the corresponding hasHover/hasActive state machinery as well. An empty visual class alone still allows VKUI press state and its delayed reset to commit React work. Transport controls keep VKUI semantics/focus and use CSS :active opacity for immediate press feedback. The compositing hint is restricted to three small transport overlays; do not promote every loaded row or action.

getText avoids HTML-document creation for ordinary names. Markup, entities, leading HTML whitespace, CR and NUL retain parser normalization. [Text regressions](../../tests/front/track-text.test.ts) compare the decoder with DOMParser; [render regressions](../../tests/front/render-isolation.test.ts) and [press regressions](../../tests/front/playback-controls.test.ts) distinguish real state updates from redundant work. [Dated evidence](evidence/rendering.md#player-interaction-render-isolation-november-14-2026) separates React timing, browser work and native click observations.

## Repeated pointer activation

Use trusted native down/up events with click counts 1, 2 and 3 to reproduce double/triple clicks. Programmatic element.click() uses detail=0 and bypasses the selection guard as keyboard activation does. Count DOM click events, emitted commands and applied settings separately; transport delivery alone is not an applied mode. Wait for the initial queue and media state before recording a burst, then observe that input still works without blur and background work settles after the burst.

Chrome can leave a noncollapsed range containing only a visual newline after double-clicking a decorative SVG. Text-selection guards ignore empty/whitespace ranges and nontext click targets, and check intersection with the actual target rather than the entire row. Keep decorative covers nonselectable. Explicit cover controls must work while a title or the whole row remains selected; a text selection or drag ending on row metadata must still suppress navigation/playback. Retain keyboard activation with selected text. [Selection regressions](../../tests/front/text-selection.test.ts) cover these boundaries.

Mode changes must preserve the repeat button's DOM node and focus. Update its label, icon, accent and description in place instead of mounting a different Tooltip/IconButton subtree per mode. Separate instrumented React recordings from ordinary production traces, and compare input delay, handler duration, layout/style/paint and main-thread work. [Dated repeated-click evidence](evidence/rendering.md#repeated-clicks-and-mode-ordering-november-14-2026) records the reproduction, burst scenarios and limitations.

## Home startup and system appearance

Compare fresh Home documents against release 3.3.9 at bf64ccb2c72919b8c98f6b4e7aa42d323442ab52 with the same authenticated automation profile, viewport, cache and network settings. Measure the legacy section and token catalog separately. First track insertion identifies usable music arrival, while LCP can identify the earlier static Mix hero.

The two Home reads race for the first nonempty result. Verify legacy-first and token-first completion, empty data, partial failure, retry, fresh tab returns and account retirement. A legacy-first block keeps its DOM identity, layout and focus when token metadata arrives. Scroll before the second response and observe the loader below the pinned block. Keep one token continuation owner and ensure the sentinel cannot request a continuation before the first token page. [Controlled source-order regressions](../../tests/front/home-progressive.test.ts) cover these boundaries.

Record the Mix button's computed foreground/background on animation frames from its first appearance. VKUI's automatic system-scheme hook starts unresolved. An early hero can therefore animate from the default light palette to the dark system palette. Application supplies a synchronously resolved system scheme and subscribes to later media changes. [First-commit theme regressions](../../tests/front/application-theme.test.ts) exercise this through the real ConfigProvider and preserve explicit theme selection.

## Reproducible throttled interactions

Use frontend CPU slowdown, including 10x for stress scenarios, to expose expensive clicks on a fast host. Record the throttle target and rate. An inspected UI page, its service worker and its Audio document have separate execution contexts. GPU capacity, memory pressure and background-worker speed require their own observations.

Before a warm comparison, visit the same pages and wait for fetches and cooperative mounting to finish. Record aggregate row/card/group counts. A retained Radio grid can add work to later player clicks even while hidden. Inspect subscriptions of inactive components and prefer snapshots that change only for the affected track or collection. A component-level timing reduction needs a separate whole-interaction production result.

Verify a paused starting state through observed played state and the visible player control before issuing a play/pause sequence. Allow storage/media delivery to settle. Fast repeated setup toggles can leave playback running and invalidate the comparison.

Prime the same search query, then perform repeated returns in one bounded browser script so that tool round trips do not change cache freshness. Start result timing at submission and wait for both the expected row count and completion of remaining group placeholders. Measure the suggestion debounce and rendering separately from network and frame waiting for the submitted result. A request cache hit can still require an expensive new UI mount.

For first visits, capture network/data arrival separately from DOM insertion and paint. Keep single observations labeled as such. For repeated comparisons, retain the individual samples and their median. Run CPU benchmarks after builds and test suites have finished. Parallel test-suite warmups can exhaust short test timeouts and contaminate later cases, so retry those setup failures in isolated, bounded-worker runs before attributing them to a source revision. Save only sanitized aggregates from authenticated sessions.

## Extension trace attribution

Find the tested extension frame in TracingStartedInBrowser.args.data.frames using its URL and processId. Match that process to the thread_name event naming CrRendererMain before aggregating main-thread work. For reload traces whose initial frame metadata precedes the tested document, verify the renderer against the committed navigation or EvaluateScript/FunctionCall events for the tested extension asset. Native VK can have its own animation loop in the same trace. Selecting the busiest animation thread can attribute website work to the extension.

Scope events to the recorded interaction bounds and the selected process/thread. Metadata timestamps can fall outside those bounds. Sum complete-duration events by category and keep parent/child durations separate to avoid counting the same work twice. FireAnimationFrame records JavaScript animation callbacks. CSS animation can continue through compositor/GPU work when that callback count is zero. A percentage reduction in total CPU requires comparable durations, retained data and execution conditions.

## Concurrent rendering and batching

React render duration and a continuous main-thread block are separate metrics. A background transition can render many components across interruptible tasks and commit them together. Splitting the same list into many state updates can repeatedly run layout/effects and delay full completion even when individual React commits are shorter. Compare one deferred transition with fixed batches after expensive action subtrees have already been deferred upstream. Verify first content, full completion, input opportunities, focus, paging and inactive-page behavior. [Three-version evidence](evidence/navigation.md#three-version-comparison-and-corrections-november-10-2026)

## Animation correctness and cost

Inspect motion over several complete cycles in the production build, including active playback, pause/resume, page return and scrolling out of view. Check both themes, document visibility and reduced-motion preferences. Screenshots establish appearance at one instant. Observe the transition through the middle and across the loop boundary as well.

CSS easing applies to each interval between keyframes. Adding intermediate keyframes with ease-in-out introduces zero velocity at each interval boundary, including center crossings. For floating motion, interpolate smoothly between the two extremes and use a phase offset when the initial pose should be centered. Preserve position and velocity continuity at the loop boundary.

Use an element's getAnimations() results and computed transforms to sample exact phases when diagnosing a stall. Preserve and restore animation.currentTime and any temporary timing overrides. Compare displacement over equal time intervals around the suspected pause. Advancing animation timelines establish motion state, while frame-delivery and CPU claims require separate production measurements.

Static gradient layers animated through transforms can remove per-frame Canvas drawing work. Inspect clipping, blending and the gradient's visible boundary after this replacement. For a circular glow inside a square layer, radial-gradient(circle closest-side, ...) reaches transparency at the intended edge. Verify the visual result in both themes and at popup dimensions.

## Hover and dialog diagnosis

Inspect document.activeElement, the row's :hover state, the focused target's :focus-visible state and computed action/duration visibility. Pointer-restored focus can remain in a row after its dialog closes. Track actions use explicit keyboard-focus state plus pointer hover so that mouse departure restores the duration while keyboard users retain reachable controls. Keep the restored focus target mounted.

Playlist-dialog triggers hide their tooltip on activation and suppress the immediate restored-focus tooltip. Later hover and a genuine new focus may show it again. Cover save, close, Escape, repeated opening and failure/retry with the real VKUI modal manager. [Playlist regressions](../../tests/front/server-playlists.test.ts), [row focus tests](../../tests/front/accessibility.test.ts) and [lyrics tests](../../tests/front/lyrics.test.ts) cover related transitions.

Verify that each layout/typography selector matches the current rendered DOM. Prefer local classes for application-specific styling of VKUI children. Pair a rendered CSS regression with computed-style checks in the actual browser. A declared rule alone does not establish its visible effect.

Check dark and light themes against the original for icon hover changes. Use the existing neutral VKUI icon tokens for transport controls. Inspect actual SVG colors, opacity, geometry and hover layers instead of inferring appearance from the button's text color alone. Preserve the established pointer layout during semantic/a11y changes.

## Useful failure distinctions

- Empty React tree means registration order or build selection needs checking. Missing discovery tools can mean the client needs restarting with the shared flag.
- A successful install or build leaves catalog/session/Audio behavior to be observed separately in the actual extension origin.
- Hidden browser documents can delay image loading and intersection callbacks. Verify visibility and viewport geometry before changing lazy loading.
- An index.html tab and a native action popup have different lifetime/scroll contexts. Record which one was tested.
- Home starts legacy and token reads together and preserves the first useful result. A legacy-first block stays pinned while richer groups load below it. A pointer-only token root needs getSection. Catalog continuations remain viewport-driven.
- A focused hidden arrow, stale tooltip or hover appearance can be a focus/modality defect even when playback and mutation requests succeed.

The [browser testing guide](manual-checks.md#accessibility-and-keyboard) and [historical profiling comparison](evidence/startup.md#startup-and-interaction-performance-november-8-2026) provide checkpoints and evidence limits.
