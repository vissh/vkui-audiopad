# ADR 0003: offscreen readiness, idle cleanup and source intent

Status: accepted; controlled lifecycle/transport/Audio regressions are implemented. Live evidence and its exact build scope belong to the [dated results](../ai/evidence/playback.md#offscreen-lifecycle-follow-up-november-3-2026).

## Problem

The idle checker destroyed Audio before asking SW to close its document. A delayed close could then kill a newer play, and missing timeupdate events could destroy unpaused media. Concurrent create/send/close had no shared ordering. Successful createDocument did not establish that offscreen message listeners were ready.

HLS had a related source lifecycle gap: MEDIA_ATTACHED could arrive after pause and call play anyway. An older rejected play promise could also report failure after a successful resume of the same playbackId.

## Decision

Chrome setup, readiness probing, command delivery, session resets and document close share a lifecycle queue in offscreen/setup.ts. A reset queued behind a close checks document existence after that close finishes. Session retirement holds the state writer while awaiting the reset, so idle close releases the lifecycle queue before committing to storage and checks ownership again in the writer. Recheck command ownership before/after asynchronous preparation. A failed task releases the queue; a failed creation or close does not permanently block future commands.

During startup, ordinary playback and failure cleanup, if Chrome takes more than two seconds to enumerate documents (getContexts), a bounded read-only snapshot probe can confirm that the player is present. The first valid response wins. Only a confirmed empty lookup permits document creation. At worker startup, when starting a track and when resuming a paused selection, a missing player cannot answer a snapshot. After the probe expires, accept the first successful result from the original lookup and one fresh query within the remaining 30-second command budget. An inconclusive result never authorizes document creation or command delivery. The usual readiness and ownership checks still precede delivery.

Track selection, play, pause, seek, volume and equalizer updates may query Chrome concurrently with session retirement. Pause, seek and equalizer updates require an existing document. Play can recreate a document that Chrome closed while paused. Serialize document creation and command delivery after discovery. Recheck the document revision and the playback operation or setting revision before delivery. A burst of slider changes cannot force a reset to wait for every lookup. Only the latest pending seek or setting can reach Audio. A seek waits for the selected source's PLAY_TRACK delivery before entering the queue, so it cannot overtake that source or block its launch.

Chrome can return concurrent document lookups out of order. Pause, seek and equalizer commands start their lookups immediately but deliver in submission order. Playback waits for preceding controls, so resume uses the requested position and a seek following pause can report its confirmed position. Volume updates and session resets bypass this wait. Resume includes the latest volume at dispatch so Audio starts muted even if a separate volume update is still pending.

For a confirmed account change or logout, document discovery shares the session's 15-second deadline and stops on cancellation. It blocks idle closure but leaves the lifecycle queue available for volume changes. Before resetting, check inside the queue whether a create or close completed during discovery. If so, repeat the lookup outside the queue. Only the current session can proceed to the readiness check and reset. Cancelling a queued reset releases the state writer without waiting for unrelated commands. A late lookup or queue turn after cancellation cannot trigger a reset. Recovery can still probe the surviving player.

Before delivering a media command, probe GET_PLAYER_SNAPSHOT until a valid correlated reply arrives, retrying every 50 ms within a 2-second deadline. A missing initial receiver is tolerated during that bounded readiness wait. Cancellation removes its temporary listener/timers and releases the queue without delivering an obsolete command. Firefox uses the same readiness exchange over its CustomEvent bridge and never invokes Chrome document setup/close. A reset for session retirement or exhausted attempts probes an existing player even when the worker has no stored playback ID. Only the probe is retried. Recheck ownership before sending RESET_PLAYER once, and never create a document for cleanup. Listener readiness is not media-start acknowledgement or the general T12 command-result contract.

The optional Mix permission check has a separate two-second deadline. On failure or timeout, use native playback without Mix access and ignore a late permission result. Read the current volume and equalizer settings after this check so a mute during track preparation applies from the first play.

The activity checker only requests cleanup after more than 5 minutes without native media events or received control commands, with Audio paused and its local requested state false. It never destroys the source before approval. Snapshot queries do not count as activity. Each document has a random documentId; native events and control commands advance its activityRevision. Idle requests include documentId, playbackId and that revision.

SW confirms a current snapshot with the same identities/revision and idle/paused/not-requested flags. Reject cleanup while SW playback intent is true or any media command is pending. Capture and recheck SW intent and transport-command revisions around awaits, including before the actual close call. This also protects a play-then-pause sequence whose final boolean matches the original state, and seek/volume commands that do not change playback intent.

If closeDocument is already issued, it cannot be cancelled. A concurrent explicit play therefore reloads the selected source; its send waits for close completion and the next document's readiness. A late close completion cannot clear the newer operation's identity/state. Successful idle cleanup clears playback flags/ID while retaining selection/queue/time snapshots. Later source reload follows existing missing-media behavior and resets Audio position. Failed cleanup retains the usable document for resume.

Offscreen also owns a source-local requested flag and control revision. Pause records false even before HLS has attached a native src; the HLS callback checks that flag before play. Every new source, invalidation and explicit control changes the revision. Rejected play promises report failure only if their revision is still current, so a paused/obsolete attempt cannot fail the next resume. Genuine current failures retain the existing ERROR path and shared SW budget.

Snapshot source presence means an owned playbackId, including HLS attachment in progress. Its requested flag is in-memory offscreen intent. ADR 0002 can preserve that surviving pending operation without replaying a stored boolean or invoking play itself. Native playing state still requires readyState at least HAVE_FUTURE_DATA, so requested=true/played=false is valid while loading.

## Limits

- Worker restart loses SW lifecycle/retry memory; ADR 0002 reconciles surviving media, not unfinished network requests or a durable budget.
- Chrome may independently close an offscreen document. Missing-media recovery is not a guarantee of preserving a destroyed Audio position.
- Static message types and the snapshot validator do not implement general sender authorization, command acknowledgement or retry policy (T12).
- Controlled HLS callbacks verify lifecycle rules, not real stream decoding/network behavior. Firefox and live SW termination have separate browser evidence requirements.

## Evidence

[Idle checker tests](../../tests/offscreen/activity-checker.test.ts) first reproduced premature source destruction and cleanup of unpaused media. [Lifecycle races](../../tests/service-worker/offscreen-lifecycle.test.ts) cover idle confirmation, stale document/activity, concurrent resume, issued/failed close and pending volume. [Readiness tests](../../tests/service-worker/offscreen-ordering.test.ts) cover delayed listener registration, cancellation, timeout and recovery; [snapshot tests](../../tests/offscreen/player-snapshot.test.ts) exercise both real transports. [Player lifecycle](../../tests/offscreen/player-lifecycle.test.ts) covers delayed HLS after pause, obsolete promise rejection, current resume failure and old-source callbacks. [Startup tests](../../tests/service-worker/startup.test.ts) cover preserving pending HLS ownership without calling play.
