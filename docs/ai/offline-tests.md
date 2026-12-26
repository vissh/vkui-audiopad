# Automated tests without VK

[All checks](testing.md) · [Fixture policy](fixtures.md)

Run `npm test` from the repository root. To reproduce one scenario, use a path such as `npm test -- tests/service-worker/playback.test.ts`. Keep live VK and personal profiles out of unit and integration tests.

[Vitest](../../vitest.config.mts) runs in Node by default. React and DOM/Firefox-bridge tests use @vitest-environment jsdom and React Testing Library. Pure common tests remain beside source; integration tests live in tests/, tooling tests in scripts/*.test.ts. typecheck:tests and lint:tooling are included in check.

Test-only aliases resolve @vk-audiopad/common to its source index and @/ to front/src, so tests work after npm ci without building common/dist. Production resolution is unchanged. Integration adapters stay outside production src, and common declarations exclude colocated tests.

## Controlled adapters

Each test gets a fresh module cache and a fetch that rejects unexpected requests through [test setup](../../tests/setup.ts). The default fetch also records accidental calls: afterEach fails the test even if product code catches that rejection. Install an explicit adapter for intended network failures; catching the default error is not a fixture. Stub networking explicitly; Vitest restores configured mocks/globals and afterEach restores real timers. Never use personal cookies, real tokens or signed media URLs.

| Helper | Supported behavior |
|---|---|
| [chrome.ts](../../tests/helpers/chrome.ts): createChrome | Minimal global Chrome API. Async cloned storage, callback/Promise forms, removal/events, runtime.lastError through failNextStorageOperation. Snapshots cannot mutate storage by reference. Runtime sender/document fixtures, asynchronous sendResponse/Promise replies, unrelated listeners, missing receiver and offscreen create/close. |
| [fetch.ts](../../tests/helpers/fetch.ts): controlledFetch | Records requests; resolve/reject each independently in any order. Requests do not complete automatically. |
| [deferred.ts](../../tests/helpers/deferred.ts) | Controlled Promise completion for races. Use vi.useFakeTimers and advanceTimersByTimeAsync/runAllTimersAsync for time, not real sleeps. |
| [audio.ts](../../tests/helpers/audio.ts): installAudio | Controlled Audio/EventTarget instances and play/pause. Configure play rejection and dispatch media events explicitly. |
| [offscreen.ts](../../tests/helpers/offscreen.ts) | Primitive snapshot fixture and correlated reply adapter for SW lifecycle races; source/document state is explicitly controlled by each test. |
| [playback.ts](../../tests/helpers/playback.ts) | Isolates SW state, track/queue/Mix resolution and offscreen sends for playback scenarios. |

These are adapters for needed APIs, not a browser emulator. They model a controlled storage-event ordering and basic sender/async-response behavior; add other significant orderings explicitly. Actual message-port lifetime, worker termination and browser-version behavior need real browser checks. Audio does not decode MP3/HLS or establish CORS behavior. A helper's implementation error must not become a product requirement.

## Regression suites

### Startup and playback

[startup.test.ts](../../tests/service-worker/startup.test.ts) covers readiness/reconciliation, storage/snapshot failures and media-event ordering; [entrypoint.test.ts](../../tests/service-worker/entrypoint.test.ts) imports the actual Chrome entrypoint with a pending storage read to verify early listener registration. [player-snapshot.test.ts](../../tests/offscreen/player-snapshot.test.ts) exercises the request/reply against actual offscreen handlers over both transports. [storage.test.ts](../../tests/service-worker/storage.test.ts) checks changes/removals during the initial read.

The initial regressions cover retrying offscreen creation after rejection and owner/audio order in queue params. Other suites cover storage -> React, ERROR versus ENDED, both transports, delayed retry and legacy windows-1251/reconnect.

[playback.test.ts](../../tests/service-worker/playback.test.ts) covers reordered responses, cancellation, delayed commit, hydration transfer, rapid next/previous and empty/unavailable/duplicate IDs. [audio-error.test.ts](../../tests/service-worker/audio-error.test.ts) covers three attempts per track, five consecutive failed IDs for queues/Mix, duplicate errors, actual-playing reset and cancellation on pause; [offscreen-ordering.test.ts](../../tests/service-worker/offscreen-ordering.test.ts) exercises actual SW transport with delayed document creation. [player-lifecycle.test.ts](../../tests/offscreen/player-lifecycle.test.ts) covers play rejection and late Audio/HLS callbacks; its HLS is controlled, not a decoder.

Mix regressions also cover empty/repeated recommendations, cancellation during the recommendation wait and the shared budget across media errors. Playback preparation diagnostics are checked for safe categories without raw synthetic secrets.

[playback-intent.test.ts](../../tests/service-worker/playback-intent.test.ts) covers rapid toggle/cancellation, delayed intent writes, pending-selection resume and terminal failure. [playback-command-transport.test.ts](../../tests/service-worker/playback-command-transport.test.ts) covers shared intent across runtime, keyboard and Firefox bridge. [playback-controls.test.ts](../../tests/front/playback-controls.test.ts) checks terminal feedback, explicit retry/dismissal without UI storage commands, and SW toggle commands without UI playback writes, cancellation between actual header/album controls, separate requested/observed state and a safe error in the actual VKUI Player DOM. It is a jsdom behavior check, not a visual popup smoke. [The ADR](../decisions/0001-playback-operations.md) defines the contract and limits. New tests should assert a user invariant/boundary, including failure, rather than repeat the implementation expression.

For system controls, see the [Media Session contract and regression suites](state-and-messages.md#media-session) and the [manual Windows procedure](manual-checks.md#system-media-controls).

### Session and networking

Session verification regressions live in [session.test.ts](../../tests/front/session.test.ts) and [session-ui.test.ts](../../tests/front/session-ui.test.ts): token/profile failures, shared deadline/cancellation, storage ordering/failure, safe status and explicit retry (including no refetch on reconnect). [web-token.test.ts](../../tests/common/web-token.test.ts) covers token HTTP status and payload-free parser errors; [clear-storage.test.ts](../../tests/common/clear-storage.test.ts) verifies awaited settings-preserving cleanup. [ADR 0005](../decisions/0005-session-verification.md) defines the bounded contract.

[Session owner/transport tests](../../tests/service-worker/session.test.ts) cover UI/worker shared refresh, supersession, per-caller cancellation, persisted epochs, invalid senders/payloads and safe correlated replies. Separate module instances model remote UI and local worker clients. Token-method integration tests start the actual session service before calling the client; there is no fallback per-popup token writer. [Race regressions](../../tests/common/session-races.test.ts) cover duplicate refresh and late responses after account/epoch changes. [ADR 0009](../decisions/0009-session-owner.md) owns this boundary; it does not establish general command acknowledgements.

[Offline network-policy regressions](../../scripts/offline-network-policy.test.ts) run tiny isolated Vitest fixtures with the real setup. A swallowed default-fetch rejection must fail the child suite, while explicit adapted networking must pass. No real VK/request credentials are involved.

### UI and tooling

[Modal reopen tests](../../tests/front/modal-reopen.test.ts) use the real VKUI manager and settings DOM through open/close animations; jsdom does not establish visual placement or animation appearance. [Build-script tests](../../scripts/build.test.ts) run the actual shell entrypoint with a local fake npm command, proving that partial builds refresh existing common output before consumers.
