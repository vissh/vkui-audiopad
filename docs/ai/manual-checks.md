# Manual checks by feature

[All checks](testing.md) · [Browser setup and diagnostics](browser-checks.md) · [UI profiling](ui-debugging.md)

Use a verified build in a dedicated profile. Test the real popup separately from the extension tab. Record the visible result and any untested conditions. Restore temporary changes and leave playback paused.

## Manual review of playback changes

| Change | Manual scenario and expected result |
|---|---|
| Play/pause command placement | Header button, selected track row and active album icon still pause/resume through SW. The atom-to-feature refactor itself adds no visual element. |
| Observed playback state | Start a track, pause, wait for confirmation, then resume. Time should stop and resume from the same position. Two quick header toggles while paused must end paused with stable time; a third must resume. The pause action may appear before actual media starts. Test cancelling a pending selection from the header as well. Repeated track selection before metadata commits remains a selection command. |
| Stale-operation protection | Select A, then quickly B, or press next several times. A late response must not restore the old selection. Controlled ordering is more reliably verified in offline tests. |
| Bounded unavailable/media failures | In a controlled failing source, candidates stop after queue/budget exhaustion; played=false, playbackId=null and a safe error appear. Disabled gray rows may not be clickable and are not a reliable way to invoke this scenario. |
| Persistent error text | A [status card](../../packages/front/src/widgets/player/ui/PlaybackErrorNotice.tsx) shows “Воспроизведение остановлено” and the error. Verify dismissal, clearing and retry. Retry is hidden when initialization failed. |
| Audio lifecycle | Close/reopen the popup during playback. Music continues. Pause for more than 5 minutes; idle document reclamation retains selection/queue, and next play reloads the source. This does not verify SW restart recovery. |
| Pending HLS pause | Pause while HLS is attaching: a later attachment must not start Audio. Controlled delayed callbacks cover this deterministically; ordinary playback is not evidence for that race. |

To inspect only the error layout in the extension page console, keep playback paused, remember the current playbackError, then set a synthetic value:

```js
await chrome.storage.local.set({ playbackError: 'Тест отображения ошибки' })
```

After inspection restore the previous value (normally null). This proves UI rendering only; it does not exercise retries, failure classification or media stopping. A jsdom Player test also verifies the status appears and disappears without requiring a live VK failure.

### System media controls

Read the [Media Session contract](state-and-messages.md#media-session). On Windows 11, use the installed extension in a test profile with VK access. Pause other media sources so you can identify the active session.

1. Start a track with known artwork in the middle of a queue. Close the popup. Check the title, artist, cover and advancing position in Windows System Media Transport Controls (SMTC) where exposed.
2. Pause with the physical media key. Check that time stops and track information remains. If a seek control is available, seek while paused. Reopen the popup and compare the position. Resume and verify playback continues from that point.
3. Close the popup and use Next and Previous. Check the audible track, system metadata and extension selection after each command. Verify the old track does not reclaim the session.
4. Report OS controls, physical keys and any third-party mixer separately. Record missing controls and the browser version. Programmatically invoking handlers only exercises the browser API path.

### Reproducing playback failures and layout stability

Use a separate temporary extension installation and a six-entry synthetic radio playlist with unique IDs and `data:audio/mpeg;base64,AA==` as each source. The invalid inline audio exercises native Audio errors through the actual offscreen/SW transport without depending on a CDN. Radio avoids VK track resolution and listening notifications for the synthetic sources. This probe checks media failure recovery; request/URL failures still need the controlled playback adapter tests.

Observe changes to playbackId and the selected ID, carrying the last selected ID forward when a storage event omits unchanged activeTrack. Expect three distinct source IDs per track for the first five tracks, no sixth selection, and terminal played=false, playbackRequested=false, playbackId=null. Repeat through the card's explicit retry, then cancel during a retry wait and verify that no later source appears. Do not infer a successful start from source delivery; use played=true and advancing currentTime in a separate valid-media check.

For feedback geometry, compare the visible navigation/search rectangles and document scrollHeight with the card shown and hidden. Check the real popup at 780×600, both themes, and a wider extension tab. All card children must fit its bounds, and the document must not gain horizontal overflow. Capture only the probe's changed storage fields before the test; restore captured values and remove only keys proven absent beforehand. Keep credentials out of the snapshot, and retain any real queue selected after the probe rather than clearing runtime storage indiscriminately.

## Space and recommendation cards

[Playback shortcut regressions](../../tests/front/playback-shortcut.test.ts) cover the first Space in both popup/tab contexts without clicking or awaiting tab detection, scroll prevention with navigation/link focus, missing physical key codes, held Space, focused/editable controls, dialogs, modified/composing/handled events and listener cleanup. [Recommendation card regressions](../../tests/front/recommended-playback.test.ts) cover first-track selection without navigation, duplicate-load suppression/focus, shared pause/resume intent, owner identity, empty/failed reads with retry, cancelled late completion and accessible names without tooltips. These are controlled DOM tests.

In a real toolbar popup and extension tab, press Space immediately after opening without clicking: playback must toggle without scrolling. Then start a generated Home card, verify selection/native playback and unchanged page, click a navigation tab or link and press Space twice, check typing and focused-button Space, and repeat with a dialog open. Inspect idle/hover/keyboard-focus cards in both themes: the full cover darkens and the icon appears centered; mouse activation followed by pointer exit must hide it again. Hovering the icon must change its color without showing a tooltip. Check pending/failure feedback and leave playback paused.

## Queue and server playlists

For a local queue reorder, inspect the actual `.vkuiCellDragger__host`. VKUI can expose “Перенести ячейку” on a hidden span. Verify the draft order, apply the edit and check the persisted order.

For [VK playlist actions](../product/behavior.md#server-playlists), use authorized disposable data. Compare [website and extension requests](../product/vk-parity.md) and errors in Chrome and Firefox, including toolbar popups. Create an empty playlist, save a queue with unloaded tracks and add a track to an existing playlist. Reload VK to verify membership and order. Test cover upload, save and attachment separately. Restore the initial state. If website tiles have not loaded, bring the VK tab to the foreground and reload before measuring layout.

## Manual session outage/retry check

1. Load the current verified build in an authenticated profile. Start a track to create a real queue, then pause. Record session/queue/selection equality through in-browser hashes or booleans; never print tokens, full storage or signed URLs.
2. Emulate Offline for the extension UI page and reload that page. Do not reinstall/reload the extension: UPDATE runs migration and reconciliation. Expect a status below the player with “Не удалось проверить подключение к VK” and “Повторить”, no sign-in modal, and unchanged session/device/queue/selection.
3. Restore networking. Focus “Повторить” and press Enter. It is disabled/loading during the check; successful verification removes the status, retains associated data and refreshes the same-account token. Controlled tests establish duplicate-click and cancellation ordering.
4. Catalog failures are separate queries; session retry does not reset their cache (T10). Reload the UI if needed to restore the catalog. Remove temporary diagnostics and leave network normal/music paused.

## Modal and tooltip checks

For a dialog opened by a tooltip button, test pointer and keyboard activation, then close through its button, Escape and overlay where supported. Check that focus returns to the initiating control without reopening its tooltip. Move away and hover again, then Tab away/back: normal hints must still work. Keep tooltips hidden while the dialog is open. Verify playback/selection independently; returning focus is not a playback command.

In React tests, dispatch Escape on the focused element or dialog so it bubbles through the modal's actual handler. Use real focus/blur and mouse-out/mouse-over sequences for the trigger. jsdom does not perform floating-element layout, so inspect mounted tooltip nodes with `hidden: true` when asserting that none remain; pair those checks with actual-browser hover/focus behavior and a screenshot. Keep the focused button mounted rather than blurring/replacing it to hide a tooltip. [Lyrics regressions](../../tests/front/lyrics.test.ts) demonstrate close-button/Escape restoration and subsequent hint activation; [browser checkpoints](evidence/interface.md#lyrics-reader-november-4-2026) distinguish a UI tab from the real toolbar popup.

## Accessibility and keyboard

The dev-only axe-core dependency supports controlled DOM regressions in [accessibility.test.ts](../../tests/front/accessibility.test.ts). These cover independent track/artist/action controls, album navigation and overlays, mode states, seconds-based seek and percentage volume values, hidden skeletons, radio list semantics, keyboard queue reorder controls and first-response Home loading with a legacy-error fallback. Offline scans disable color-contrast because jsdom does not render colors. Browser contrast checks and spoken screen-reader verification are separate checks.

Use the built extension origin for live checks. Run axe through the Chrome debugger without adding executable assets or weakening CSP. Keep violations summarized by rule and selector. Audit Home, My music, Explore after scrolling, Radio, Current playlist, playlist dialogs and settings. Test ordinary and `prefers-contrast: more` modes separately, plus forced colors and reduced motion. Preserve the normal UI palette and compare mouse-state screenshots after any semantic button conversion. Native button borders, padding and background must be reset explicitly for plain title controls.

Keyboard checkpoints include skip links, tab arrows followed by Enter/Space, independent artist/track actions, seek Home/End/arrows, queue movement, pagination, dialog trapping and Escape restoration. Observe selected route, actual focus and paused playback independently. Track changes may announce politely. Clock ticks must not become live announcements. Repeated retained navigation trees must have unique IDs, inactive pages must be hidden/inert and selected tabs must reference existing panels.

Report the pages, input methods and modes tested. Include any remaining contrast issues. The default VKUI secondary text has known limitations. Comprehensive screen-reader acceptance requires manual VoiceOver/NVDA speech checks. See the [dated accessibility results](evidence/interface.md#accessibility-and-collage-checks-november-8-2026).
