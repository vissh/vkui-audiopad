# Browser setup and diagnostics

[All checks](testing.md) · [Manual scenarios](manual-checks.md) · [Troubleshooting](#troubleshooting-entry-points)

Use a dedicated profile and a verified build. Keep credentials and personal responses in the profile. Record browser, OS, bundle identity, viewport, authentication state and whether the test used an extension tab or a toolbar popup. Compare console output with the [baseline](#console-baseline). Leave playback paused and remove temporary probes.

## Chrome smoke with an authenticated account

Catalog and playback checks require VK authentication in the Chrome test profile.

1. Run `./build.sh` and `npm run verify:build`.
2. Open chrome://extensions, enable Developer mode and load dist/chrome_extension as an unpacked extension. Reuse the same directory for upgrade checks.
3. Sign into VK in that browser profile and open the extension from the toolbar.
4. Verify data, navigation, playback/progress, search results, settings/support dialogs and closing/Escape. Inspect the popup and service-worker consoles through browser developer tools.
5. Inspect screenshots for layout/spacing and measure geometry when needed. Record viewport dimensions, browser version and the loaded build.

Popup focus loss closes its document. Reopen it from the toolbar before continuing. For longer checks, open the installed extension's `chrome-extension://<id>/index.html` page in a tab at 780x600. Verify the real toolbar popup separately. Inspect background playback through the extension's service-worker developer tools.

For [Chrome MCP](mcp.md#chrome-smoke-checks), use a permitted stable path. After the full build, call `install_extension`, `trigger_extension_action` and `list_console_messages`. Check [Space and recommendation cards](manual-checks.md#space-and-recommendation-cards) in both UI contexts when relevant.

## Fresh, upgrade and bundle identity

Installation over the same path preserves the extension ID and triggers onInstalled(UPDATE). [ADR 0011](../decisions/0011-runtime-command-and-storage-boundaries.md) now runs migration v1: valid settings, queue/order, stored position and session survive. Reconciliation clears stale media intent without autoplay. Account/logout cleanup still removes associated runtime data. ApplicationSettings is not a storage key. UI theme actually uses localStorage.theme; compare it separately. New-information badges depend on CURRENT_*_VERSION in navigation/model/atom.ts, not the manifest version.

1. **Always verify the bundle.** Manifest version often stays unchanged between local builds. In the popup, inspect script[src] names and match index-*.js against dist/chrome_extension/assets/. For staged files, compare their bytes/checksums with the current build too.
2. **Fresh install:** uninstall_extension -> install_extension, or start from a profile without this extension. Expect no active track/current queue and no unexpected JS errors. VK cookies remain; a Chrome uninstall survey tab is incidental noise.
3. **Upgrade:** install_extension over the same path without uninstall. Compare preserved Chrome settings, localStorage.theme, queue/order, position and session; inspect schemaVersion=1 and verify no autoplay when media is absent. When CURRENT_*_VERSION changes, verify the badge appears and is acknowledged by visiting its UI. An unpacked developer reload can also emit onInstalled(UPDATE) and run migration/reconciliation. Observe storage and preserve necessary test state before either operation. For frontend-only iteration, replace staged frontend assets and reload index.html without reloading the extension runtime.

Build-tooling changes need bundle identity. Storage schema/atom/protocol or migration changes need all three. UI notification-version changes need upgrade behavior.

## Firefox smoke through MCP

For manual Firefox checks, open about:debugging, select This Firefox and load dist/firefox_extension/manifest.json as a temporary add-on. Use a dedicated profile, sign into VK there and inspect its extension page, toolbar popup and background console.

The optional automation sequence below uses [the shared Mozilla moz-build configuration](mcp.md#firefox-extension-checks) and a dedicated profile. Discover the available tools before starting. Keep authentication in the test profile.

1. Build both distributions and verify them. Call install_extension with type=path, an absolute dist/firefox_extension path and temporary installation (permanent defaults to false; permanent installs need signing).
2. Call list_extensions filtered to the Gecko ID in the built manifest. Read that installation's UUID; the manifest ID is not the moz-extension URL host.
3. list_privileged_contexts gives the browser context. BiDi navigate_page rejected both about:debugging and moz-extension URLs in the tested public-package flow. Use the supported moz-build evaluate_privileged_script in the reported browser context to open only the intended extension page:

```js
() => {
  const tab = gBrowser.addTab('moz-extension://<installed-uuid>/index.html', {
    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()
  })
  gBrowser.selectedTab = tab
  return true
}
```

4. Refresh list_pages until the URL appears, select_page by that URL, then inspect the actual extension-origin UI with snapshots, targeted evaluate_script, screenshots and network/console tools. A newly created tab can initially be reported as about:blank; do not assume a stable page index. Firefox tools use selected-page context, unlike Chrome pageId/serviceWorkerId arguments. Scope take_snapshot with selector and sufficient maxDepth when VKUI's wrapper hierarchy truncates the default tree.
5. An unauthenticated profile should show the VK sign-in modal; it cannot establish catalog/playback parity. The user follows its link and logs into vk.ru themselves. Reload/reopen the UI and check the modal disappears and actual catalog data loads. Confirmed unauthorized cleanup can remove runtime/status storage keys; an absent playbackInitialization field alone is not proof of a startup failure. Inspect startup independently in the isolated runtime probe below.
6. Verify media/queue behavior separately and leave music paused. Firefox background Audio and orchestration share offscreen.html; a targeted runtime.getBackgroundPage can inspect the bridge/native snapshot. Page console capture is not proof that background logs are empty. Read only necessary scalar state; keep credentials, action hashes and signed URLs out of reports.

Before selecting an element from duplicated page trees, check its bounding rectangle. A default first-match search input can belong to a hidden page; fill_by_uid returning success does not establish a search. Use a scoped snapshot of the visible input and verify the stored search tab/results. Reacquire runtime.getBackgroundPage for each separated diagnostic phase: Firefox can unload the background document while paused, leaving cached window/DOM references as dead objects. That diagnostic failure is not itself a playback error.

Measure innerWidth/innerHeight and devicePixelRatio when comparing screenshots: the tested --viewport 780x600 launch produced inner 780x527 at DPR 2, since browser chrome used part of the window. Test an actual toolbar popup separately; an index.html tab is not popup evidence.

### Repeatable isolated Firefox runtime check

```bash
./build.sh
npm run verify:build
npm run smoke:firefox
```

Firefox must be installed; VK login is unnecessary. VKAP_FIREFOX_BINARY can select an absolute binary path. The runner reads .mcp.json through the official SDK, substitutes a fresh headless profile for --auto-profile, copies the build to a temporary directory and adds a probe-only page there. It verifies ready/paused startup, an empty native Audio snapshot delivered runtime -> Audio handler -> same-document reply, and applied repeat states 1 -> 2 -> 0 and ordered shuffle commands. It also seeds synthetic cached credentials, checks an actual runtime session reply and rejection of stale/malformed operations, then removes those fields. It closes only its own browser and removes its temporary files in finally. It never loads the production frontend or vk.ru, changes production permissions, or writes debug hooks into dist.

This command is separate from npm test; CI runs it after both builds with Firefox 159.0. Firefox/MCP/geckodriver bootstrap can download files and Firefox itself may use its ordinary background services. This is isolated extension-runtime evidence, not a network-hermetic UI suite, VK playback, actual popup, Firefox minimum-version coverage, real decoding/HLS or worker-restart acceptance. Tool failure/unsupported formatting fails the smoke; it does not silently skip Firefox.

## Console baseline

Historical playback/search runs recorded roughly 800 inline-handler CSP errors per request set from detached VK HTML parsing. The current parser neutralizes legacy event attributes before parsing. Investigate any recurrence against the current build and request source.

The Web Manifest icons warning was traced to the frontend's rel=manifest link pointing at the extension manifest. That link was removed in the [November 9 audit](evidence/startup.md#additional-performance-and-design-audit-november-9-2026). Extension icons retain their required size-to-path mapping. Treat a new occurrence as a regression.

External image responses can produce CORB/ORB notices. In the November 9 run, an avatar request to the VK photo CDN was blocked by ORB. Person cells use VKUI's neutral image-failure fallback. Compare the blocked resource and response category with the affected UI. Keep signed URLs and personal payloads out of reports. Arbitrary CSP warnings and new error categories still require investigation.

## State and UI diagnostics

Use the [sanitized state read](state-and-messages.md#minimal-diagnostic-read); do not dump complete TrackItem/Playlist/session objects. played=false with an expanding sequence of selected tracks can indicate a failure loop. Check playbackId/playbackError: a terminal failure clears the ID, stops played and shows a safe message. Editing played in DevTools no longer controls playback.

activeTab survives UI closure/reload through Chrome storage. To leave a stuck page during diagnosis, set a valid tab object using ContentTab, for example:

```js
chrome.storage.local.set({ activeTab: { tab: 'general' } })
```

For geometry, compare getBoundingClientRect widths/gaps/overflow, plus body/document width against the viewport. Intentional horizontal galleries differ from whole-page overflow.

For immediate media failures (VK Mix, PR #37): compare an Audio probe with and without anonymous crossOrigin in the extension origin, observing error/playing. Error code 4 with crossOrigin, success without it and a CORS fetch TypeError indicate missing CDN CORS headers. Never retain or print the live signed URL. This is a diagnostic comparison, not permission to add crossOrigin to production audio.

Offscreen is not shown as an ordinary page by this MCP; use sanitized playback state and the SW console. Offscreen assets are offscreen_assets/app-*.js, while assets/index-*.js is front and will not change for offscreen-only edits.

## Troubleshooting entry points

| Symptom | First check |
|---|---|
| Common imports/types cannot resolve | Run doctor, then build common or use check. Production consumers require common/dist even though source-alias tests can pass without it. |
| Tests see the change but the browser does not | Rebuild affected production packages, verify the loaded bundle against dist, then reinstall/reload the correct extension. A manifest version match is insufficient. |
| Installed extension has no page in list_pages | Trigger its action and list again. A popup exists only while open; do not reuse a closed pageId. |
| Catalog is empty or sign-in appears | Verify the test browser profile's VK session and the extension's host permission. A logged-in window in another profile has a separate session. Do not clear user data to diagnose a temporary network failure. |
| Tracks switch immediately without playing | Inspect sanitized playback state/error and media/CORS behavior; use the bounded-budget scenarios to distinguish missing URLs from stale-event or media failures. |
| A unit test attempts a real request | Add the intended controlled fetch response/failure. Do not disable the default unexpected-fetch rejection or add personal credentials. |
| Playback stops after SW wake-up | Inspect playbackInitialization/playbackError and compare existing Audio snapshot ownership/time with storage. Startup must not create offscreen or replay persisted intent. Popup closure/extension reload does not prove live SW restart recovery. |

For live reports, distinguish a verified pass, a reproduced failure, missing authentication/tool access and upstream unavailability. An unavailable VK request is not a successful behavioral check and does not by itself prove an implementation regression. Keep the exact scenario and available evidence with its result.

## Known issues

- The narrowly described CSP/CORB baseline above.
- Default VKUI secondary-text contrast and spoken screen-reader acceptance remain open under T17. See the [accessibility follow-up](evidence/interface.md#accessibility-and-collage-checks-november-8-2026) for current coverage.
