# Development workflow

Start with the [repository rules](../../AGENTS.md). Choose the rows that match the change, including any shared boundaries. Each row links to the relevant contract and the outcome to verify.

## Routes for common changes

### Playback and runtime

For cross-package work read [architecture](architecture.md) and [state ownership](state-and-messages.md). Keep session and snapshot requests separate from `requestCommand`.

| Task | Read before changing | Check |
|---|---|---|
| Player or playback command | [Playback operations](../decisions/0001-playback-operations.md) and [command lifecycle](state-and-messages.md#command-lifecycle) | [Cancellation and retries](../../tests/service-worker/playback.test.ts), late events and [observed playback](manual-checks.md#manual-review-of-playback-changes) |
| System media controls | [Media Session ownership and tests](state-and-messages.md#media-session) | [Windows controls, hardware keys and paused seek](manual-checks.md#system-media-controls) |
| Startup or recovery | [Listener registration, readiness and snapshots](../decisions/0002-startup-recovery.md) | Surviving media, missing sources and queued commands |
| Offscreen creation, delivery or idle close | [Offscreen lifecycle](../decisions/0003-offscreen-lifecycle.md) | [Delayed delivery](../../tests/service-worker/offscreen-ordering.test.ts) and both transports |
| Messages, command results, session retirement or storage upgrade | [Routers and validation](architecture.md#messages), [command and storage boundaries](../decisions/0011-runtime-command-and-storage-boundaries.md) | Sender, correlation, deadline, old values and [upgrade](browser-checks.md#fresh-upgrade-and-bundle-identity) |
| Queue edits, shuffle or current-playlist paging | [Queue mutations](../decisions/0004-queue-mutations.md) | Full IDs vs loaded tracks, selection, late hydration and [reorder](manual-checks.md#queue-and-server-playlists) |
| Equalizer | [Processing, Preamp and legacy settings](../decisions/0010-equalizer.md), [settings design](../product/equalizer-design.md) | Compatibility, cross-origin audio, permissions and bypass |

### VK data and accounts

| Task | Read before changing | Check |
|---|---|---|
| VK scraping, parsing or new data | [Integration guide](vkru-scraping.md) and [token method errors](../decisions/0008-vk-api-errors.md) | [Synthetic fixtures](fixtures.md), [legacy decoding](../../tests/common/vk-client.test.ts), response shapes, cancellation and live source |
| Authentication or tokens | [Verification](../decisions/0005-session-verification.md) and [session owner](../decisions/0009-session-owner.md) | Shared refresh, obsolete replies, [outage and retry](manual-checks.md#manual-session-outageretry-check) |
| Error reports or automatic recovery | [Diagnostics and recovery](error-diagnostics.md) | Safe technical fields, build identity, bounded reconnect, preserved session and queue |
| Query keys, account changes or pagination | [Query identity and pagination](../decisions/0007-query-identity-and-pagination.md) | Per-account caches, original mutation variables, guarded cursors and immutable merges |
| Music actions, library delete or restore | [VK parity](../product/vk-parity.md), plus [delete and restore](../decisions/0006-library-delete-restore.md) for removals | Compare website and extension requests, results and reversal. Check local queue cleanup separately. |
| Server playlists, catalog groups, friends or radio | [Discovery](../product/behavior.md#home-discovery-tiles), [friends and radio](../product/behavior.md#friends-and-radio), [playlists](../product/behavior.md#server-playlists), [VK formats](vkru-scraping.md#home-catalog-tiles) and [parity findings](evidence/library.md#catalog-and-playlist-parity-follow-up-november-7-2026) | [Creation vs edit order and cover stages](manual-checks.md#queue-and-server-playlists). Exclude followed copies and albums from editing. |
| Lyrics | [Reader behavior](../product/behavior.md#track-lyrics) and [VK formats](../product/vk-parity.md#lyrics-observation-november-4-2026) | Plain and timestamped responses, interludes and [tooltip restoration](manual-checks.md#modal-and-tooltip-checks) |

### Frontend

| Task | Read before changing | Check |
|---|---|---|
| Popup screen, actions or page query | [Front map](architecture.md#front-map), [atoms and server state](architecture.md#state-and-frontend-composition) and [VKUI setup](mcp.md) | Loading, empty, error and interaction states. Use the [Player DOM tests](../../tests/front/playback-controls.test.ts) as an example. |
| Dialog, focus or accessibility | [Product behavior](../product/behavior.md#accessibility) and [focus diagnosis](ui-debugging.md#hover-and-dialog-diagnosis) | [Modal and tooltip](manual-checks.md#modal-and-tooltip-checks), [keyboard, contrast and motion](manual-checks.md#accessibility-and-keyboard) |
| Startup, mounting, scrolling, animation or interaction performance | [Startup approval](../../AGENTS.md#startup-performance) and [profiling procedure](ui-debugging.md#required-comparison) | First useful content, blocking and completion. Capture comparable React recordings and separate production traces. Check complete animation cycles and restore normal assets. |

### Tools and delivery

| Task | Source | Check |
|---|---|---|
| Browser run | [Chrome](browser-checks.md#chrome-smoke-with-an-authenticated-account) or [Firefox setup](mcp.md#firefox-extension-checks) and [Firefox procedure](browser-checks.md#firefox-smoke-through-mcp) | Verify the installed bundle, profile, actual UI context and [console](browser-checks.md#console-baseline). |
| MCP or skill setup | [MCP](mcp.md), [skill discovery and compatibility](extension-tooling.md#shared-skill-setup) | Run `npm run mcp:sync` after source edits and commit generated settings. Run `npm run mcp:check`, tooling tests and client discovery. |
| Documentation | [Owners](maintenance.md#ownership) and [validation](maintenance.md#documentation-validation) | Follow the route from the entry point to the contract and check. Compare claims with code. |
| Release or packaging | [Release runbook](../releases.md) | Verify both builds and packages. Use the manual GitHub workflow for tags and assets. Store submission remains manual. |

## Start a task

Verify the [remote base](../../AGENTS.md#verify-the-current-remote-base-before-work), checkout, status and relevant diff. Preserve existing changes and isolate work when needed. Reproduce defects when practical. Check roadmap dependencies against current code. Make routine engineering decisions independently. Clarify material product choices when the expected result cannot be inferred and continue independent work in the meantime.

## Define a bounded task

A useful handoff or prompt has this shape:

```text
Outcome: observable behavior to add or fix.
Scenario: input, trigger and before/after result.
Context: relevant T/R items, packages and documents.
Boundaries: compatibility to retain, including Chrome and Firefox.
Acceptance: concrete assertions that establish correctness.
Validation: commands and browser scenarios required.
Deliverable: implementation, checks, updated contracts and a result report.
```

For example, start A with a deferred response, then B. Completing A must leave B and its queue unchanged.

## Implement a change

Read the nearest consumers/public APIs and choose the smallest sufficient boundary. Do not introduce a layer, entity or library for hypothetical future use. Keep logic near its owning scenario; extraction requires real consumers and a coherent responsibility.

For runtime defects, control network, storage, clocks and completion order with the [offline helpers](offline-tests.md#controlled-adapters). Extend the model only where the task needs it.

Protocol edits must cover every consumer, including the Firefox CustomEvent bridge. Keep exhaustive switches. For a persistent field define its default, writer, invalid/missing-value handling and update/account-switch lifetime. For a VK request preserve the appropriate API family and legacy encoding. Validate each mutation response shape even after validating the success envelope.

For async operations identify who awaits completion, where failure is handled, how supersession works and the retry bound. void promise does not catch errors. Do not weaken rules, add unchecked assertions or broaden ignored warnings to make verification pass.

Update implementation and contract in the same PR. Keep examples consistent with verified behavior. When adding commands, update `package.json`, CI and the relevant instructions together. Use `npm run eslint:fix` for workspace lint fixes and review the diff.

## Verify the result

Run `npm run check` from the root. Choose additional [checks by scope](testing.md) and the scenarios above. A live run requires a connected tool or browser and the appropriate profile. Record unavailable scenarios and continue independent checks. Keep secrets and personal data out of evidence.

## Before handoff

- Verify [PR history](../../AGENTS.md#pr-history) and review the final diff for unintended lockfile, vendor or generated changes.
- Confirm that the regression test distinguishes the defect from the fix. Inspect failures, cancellation, empty and invalid inputs, both browser runtimes and upgrade impact where applicable.
- Update the owning contract and relevant roadmap status. Link implementation and checks. Preserve the historical audit. Record significant design decisions in an ADR.
- Report the observable result, implementation, checks performed and remaining limitations.

## Continue and deliver

When multiple agents are explicitly used, assign one owner per change. Shared contracts, lockfile and generated files need sequential coordination. Independent review checks behavior/invariants, not agreement with the author's narrative. Several agreeing agents do not replace executable validation.

Merge, store publication, credentials and server-rule changes require an established policy and technical access. This workflow does not itself grant permissions or enable automation. T16 covers delivery controls separately.
