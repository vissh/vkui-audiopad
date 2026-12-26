# ADR 0002: startup readiness and existing-media recovery

Status: accepted; controlled startup/transport tests are implemented. Live worker termination/restart remains a separate verification requirement.

## Problem

Chrome can start a fresh service worker while its offscreen Audio continues playing. Registering listeners after asynchronous restoration can lose the wake-up event; executing before restoration can use an empty queue. Resetting played on each wake-up misrepresents surviving audio. Replaying stored playback intent can start music after browser/extension startup without a user command.

## Decision

Register Chrome listeners in the initial synchronous evaluation. Share one readiness gate across runtime messages, keyboard commands and storage side effects. Queue actions until initialization succeeds, preserving invocation order but allowing a later action to cancel an earlier asynchronous playback operation. Catch action rejection without printing private error details. Installation cleanup retains its existing policy; it is not an ordinary player command.

Observe storage before reading it and merge changes/removals that arrive during that read. Do not infer physical playback in loadState. Initialization publishes loading/ready/failed through playbackInitialization; a failure drops pending/later actions for that worker instance and publishes a safe playbackError when possible. Reloading the extension retries initialization. This is fail-closed startup, not a general command retry/result mechanism.

Query only an existing Chrome offscreen document, never create one for reconciliation. A slow document lookup may race a snapshot of a surviving player. On a cold start, allow a late empty result or one fresh lookup under the [discovery deadline](0003-offscreen-lifecycle.md) before failing initialization. Firefox queries its background Audio using the same request/reply protocol over CustomEvents. Its two module entrypoints can initialize in either order: startup repeats the read-only readiness probe every 50 ms within the existing 2-second deadline, so an initial request before audio listener registration does not fail recovery. An absent listener still fails boundedly; playback commands are not replayed. GET_PLAYER_SNAPSHOT and PLAYER_SNAPSHOT carry a random requestId; temporary listeners are removed after success, invalid response, transport failure or the 2-second timeout. Validate the new snapshot shape and finite nonnegative times. Do not include source URLs, personal metadata, credentials or queues.

Offscreen reports document identity, activity revision/idle status, playbackId, source ownership, its in-memory playback request, native paused/playing/ended/error flags and finite time/duration. A source can be owned before HLS attaches a native src. Playing requires an unpaused, unended, error-free Audio with readyState at least HAVE_FUTURE_DATA; buffering or pending HLS attachment may therefore have requested=true while played=false. The request comes from the surviving Audio owner, not persisted UI intent. Adopt it only when playbackId matches storage and a stored active track/playlist owns the selection. Restore operation/source identity and current position without invoking play or resolving another URL. When the audio owner reports requested=false, apply the same cancellation as an explicit pause. Seeking remains available, and a media error during a seek cannot restart playback. Pending HLS attachment with requested=true keeps its retry budget.

If media is absent, clear stale playbackId and both playback flags while retaining the queue for explicit play. If media is mismatched, ended or failed, await RESET_PLAYER and clear ownership with a safe retry message. This also covers a failed snapshot after the audio owner has already released the source and cleared its playback ID. Unreachable existing media fails initialization instead of guessing that it disappeared. Persisted requested=true alone never starts music.

Startup checks the playback intent revision and account identity again inside the serialized storage write. It adopts the source and requested intent in memory only after that write succeeds. If the account or session epoch has changed, startup publishes only its ready status. If retirement was interrupted and the original account remains, startup requests one fresh snapshot under the same writer. Cancellation can arrive before or after the audio owner clears its source. Only this final snapshot determines which source, playback request and position survive.

The latest snapshot reply sets the media-event boundary. Each reply advances a revision so queued events from an earlier snapshot are discarded. Events received after the final reply wait for the reconciliation commit and recheck playbackId ownership when run. This prevents an old playing event from overriding a paused snapshot or the startup commit from overwriting a later time update. No replay of startup ended/error events means reconciliation itself does not auto-advance a stored queue.

## Limits and next work

- [ADR 0003](0003-offscreen-lifecycle.md) adds bounded readiness probes before media commands and serializes Chrome close/create/send. This is listener readiness, not acknowledgement that media actually started.
- Retry budgets, pending selection and unfinished VK requests are not durable. Matching media gets a fresh operation budget; durable storage/migrations remain T11.
- [ADR 0011](0011-runtime-command-and-storage-boundaries.md) adds bounded command replies, sender/payload validation and safe closed-port handling. A handled reply is not media-playback acknowledgement.
- ADR 0011 replaces UPDATE cleanup with queue-preserving migration v1; account switching still removes associated state. Startup republishes its status and reconciles existing media without autoplay.
- Snapshot arrival order is the boundary for this protocol. Broader delivery/duplicate policies and multi-context command envelopes remain T12.

## Evidence

[Startup tests](../../tests/service-worker/startup.test.ts) cover matching playing/paused media, absent/mismatched sources, commands before queue load, queued toggle ordering, storage failure, snapshot timeout and media events around the final commit. [Storage tests](../../tests/service-worker/storage.test.ts) cover changes/removals during an asynchronous initial read. [Snapshot tests](../../tests/offscreen/player-snapshot.test.ts) exercise both real transports, timeout/correlation/cleanup, malformed payload and unavailable bridge. See the [dated results](../ai/evidence/playback.md#startuprecovery-follow-up-november-3-2026) for live observations and their limits.
