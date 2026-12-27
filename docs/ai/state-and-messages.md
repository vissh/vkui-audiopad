# State, commands and playback outcomes

This map describes current code. Complete types/messages live in [common/types.ts](../../packages/common/src/types.ts); defaults live in [initial-state.ts](../../packages/common/src/initial-state.ts). Concurrent playback rules belong to [the ADR](../decisions/0001-playback-operations.md). [ADR 0011](../decisions/0011-runtime-command-and-storage-boundaries.md) defines runtime payload/sender validation, command replies and storage migration v1. Startup snapshots and [session requests](../decisions/0009-session-owner.md) validate their own boundaries.

## Storage and responsibility

chrome.storage.local uses flat keys. Common's ApplicationControls, ApplicationSettings, ApplicationActiveTrack, PlaylistSystem and User group defaults for types/initialization; no keys with those names are created. Missing fields are legitimate: consumers supply defaults without necessarily writing them to storage.

| Fields/data | Storage and current responsibility |
|---|---|
| activeTrack, currentPlaylist, activeTrackIndex, audiosIds, originalAudiosIds | Chrome storage. SW actions choose tracks and transform queues; UI observes snapshots and sends intents. |
| played, playbackId, playbackError | Chrome storage. SW publishes playback state after operation/event ownership checks. UI must not use a played write as a command. |
| playbackRequested | Chrome storage snapshot of SW-owned intent. Updated before media confirmation; header/album/Mix actions can show pause while loading. Writing it is not a command. |
| playbackSelection | SW-owned transient request identity, published atomically with playbackRequested before resolving a selected source. Includes Mix options and artist entity. UI uses it while playback is requested and falls back to currentPlaylist for older storage. Startup clears it before adopting actual media. Account cleanup removes it; startup clears it when reconciling the media snapshot. |
| playbackInitialization | SW startup status: loading, ready or failed. Default loading is not evidence of a running worker. Startup publishes a safe playbackError on failure; blocked commands do not run against defaults. |
| currentTime, duration | Chrome storage. SW publishes media time/duration; UI seeking uses an explicit command. |
| volume, durationMode, castToStatus | Chrome storage. UI/hotkeys change controls; SW [storage listeners](../../packages/service-worker/src/listeners/storage.ts) trigger side effects. This historical mixed model is not a pattern for new playback commands. |
| volumeBeforeMute | Chrome storage, retained with ApplicationControls during update/account cleanup. VolumeControl writes it atomically with volume and remembers the most recent positive level, including an uncommitted slider draft when mute is pressed. Default 0.5 for missing/invalid legacy data. The remembered value has no media side effect by itself. The volume observer delivers CHANGE_VOLUME through SW to Audio. The worker also includes the latest volume in offscreen PLAY_OR_PAUSE on resume. Audio applies it before play, even if the separate volume update is delayed. |
| shuffle | Chrome storage. UI sends TOGGLE_SHUFFLE; the keyboard shortcut calls the same toggleShuffle action. SW derives each next boolean at execution in the shared serialized writer. The existing storage listener applies the latest shuffle setting to queue order. |
| repeat | Chrome storage. REPEAT cycles modes through the same serialized writer; playback reads the mode at track end. |
| equalizer | Chrome storage. Settings UI writes enabled/ten gains/manual Preamp/boost compensation, named userPresets/presetId and optional Mix refusal state. SW forwards DSP configuration and its current optional host-permission check (equalizerMixAccess) to the offscreen Audio owner through CHANGE_EQUALIZER and each PLAY_TRACK. Missing/failed permission checks prevent okcdn.ru processing downloads while preserving native playback. RETRY_EQUALIZER explicitly forwards retry=true with current configuration after a permission grant without changing playback ownership or the queue. Default disabled/neutral; the whole key survives UPDATE/account switching. [ADR 0010](../decisions/0010-equalizer.md) defines validation and media constraints. |
| equalizerAnnouncementPending | Chrome storage, preserved as an application setting. UPDATE crossing 3.3.10 from below marks it; navigation consumes it on first presentation. Later updates preserve an unseen announcement and do not recreate a consumed one. No announcement on fresh install. |
| equalizerStatus | Transient Chrome storage. Audio document reports off/waiting/loading/active/unavailable with playbackId; SW persists matching-source reports and UI observes. Removed with runtime data, republished by a new audio document. |
| likeVersion, settingsVersion | Chrome storage. Navigation UI records acknowledgement of informational windows/badges. |
| UI theme | localStorage.theme and [themeAtom](../../packages/front/src/entities/modal/model/atom.ts). A theme field in common defaults/the preservation list does not mean the UI reads it from Chrome storage. |
| activeTab | Chrome storage. [active-tab-atom](../../packages/front/src/shared/model/active-tab-atom.ts) stores the selected page, parameters and a flat breadcrumb list. Server playlist pages discard redundant track previews when saving the route or a breadcrumb. Self-contained blocks, radio and mix sources retain their playable tracks. Detail entries keep an empty history marker. Selecting one restores the preceding list prefix. The next navigation flattens legacy nested entries without a startup write. |
| userId, webToken, deviceId, sessionEpoch | Chrome storage. [The background session owner](../../packages/service-worker/src/session.ts) coordinates verification, shared refresh and serialized writes/cleanup. UI observes userId and calls the common session client; it does not write credentials. sessionEpoch changes on account transition/logout and defaults to legacy for existing data; [ADR 0009](../decisions/0009-session-owner.md) defines identity and limits. |
| Query cache / temporary modals | Open UI memory: a QueryClient per stored userId (retired on account change) and a modal atom. Not playback's source of truth. |
| AbortController, budget, pending selection, revision | SW memory in [playback-operation](../../packages/service-worker/src/playback-operation.ts). Lost on worker restart. |
| Audio, HLS, active media playbackId | Offscreen/background-page memory. Actual media can survive Chrome SW termination. |
| Media Session metadata, playback state, position, action handlers | Offscreen/background-page memory. `PLAY_TRACK` carries the active track title, artist and artwork. Audio events synchronize playback state and position; action handlers send SW commands. |

hlsDebug is an existing internal Chrome storage flag, not a complete safe diagnostics facility. TrackItem, Playlist and AudioTuple may contain access/action hashes and signed URLs. Do not dump them into logs, reports or fixtures.

UI atoms are defined in [shared/lib/atom.ts](../../packages/front/src/shared/lib/atom.ts): atom uses memory, lsAtom stores a localStorage string, storageAtom subscribes before its initial read and uses revisions to preserve newer events/local changes. Failed writes reread durable state without overwriting newer revisions; initial failures complete readiness with the fallback. lsAtom does not currently subscribe to events from other windows; do not assume live theme synchronization between UI windows.

Concurrently constructed storageAtom instances share a key-limited initial read. The entrypoint flushes that batch before scheduling the first React render; later imports batch within a microtask and read storage afresh. A local write or storage event received before the initial reply takes precedence over that older snapshot. Read completion still releases readiness on a failed read, with defaults and a safe diagnostic. This does not introduce a credential writer or change SW ownership.

Retained pages provide their activity through PageActivityContext. Navigation route readers and search value/focus readers unsubscribe while their page is inactive and read the latest snapshot on activation. The underlying atoms continue receiving storage changes. Search drafts remain shared, and hidden search inputs skip focus effects. Readers outside retained pages stay active by default.

Track rows use useTrackPlayback(trackId) to observe played, paused or inactive for the original playback ID. Adding a track to the library can create a different ID for subsequent library actions. Playback selection stays with the original row. The [subscription index](../../packages/front/src/entities/active-track/model/atom.ts) registers after commit, handles duplicate IDs across lists and retires a key when its last subscriber leaves. A play-state change wakes the current ID. A selection change wakes the old and new IDs. useHasCurrentPlaylist observes queue existence independently of loaded queue metadata. Pending restore rows separately observe their restore-window generation, so navigation expiry remains reactive under memoization.

While a queue list is mounted, incoming snapshots of the same queue reuse equal tracks. Ordinary appends compare rows by position. When IDs shift, match by full track ID and compare the complete metadata before reusing each row. A changed cover, key or permission must reach its consumers. Each external snapshot still replaces the playlist object and retires an open editor. The editor shares the original array until a move or removal produces a new array. A row's stable play handler uses the latest committed playlist, including tracks outside the visible prefix. [Row update tests](../../tests/front/track-list-updates.test.ts) cover late pages, focus and suspended renders.

The requested-playback hook derives one boolean from requested intent with the legacy played fallback, subscribing to both sources but publishing only a changed derived value. A played acknowledgement does not rerender a control whose explicit intent is already known. Stable row artist/action trees are separate from the changing playback overlay; play-next visibility alone depends on selection among those actions.

Radio station cards also use per-track snapshots. Playlist controls observe a primitive active/paused/requested snapshot keyed by ownerId, id and blockId. Mix controls additionally match mixId, options and entity identity against the requested selection or current playlist. Unrelated playback changes and metadata paging keep these snapshots stable, including in retained hidden pages. Playlist/Mix icons follow requested intent, while radio and ordinary track rows follow observed playback.

Frontend cache identity and page application follow [ADR 0007](../decisions/0007-query-identity-and-pagination.md): per-account client retirement, owner/context-aware page keys, original pagination variables, cursor guards and immutable ID merges. This boundary does not version shared token storage or cancel external mutations.

## Command lifecycle

For a new track:

1. Front sends ACTIVE_TRACK with target SERVICE_WORKER using [send-message](../../packages/front/src/shared/lib/send-message.ts).
2. [The SW router](../../packages/service-worker/src/listeners/messages.ts) calls playNewTrack. The operation cancels prior loading, resolves data and prepares the current playback snapshot.
3. [sendOffscreenMessage](../../packages/service-worker/src/offscreen/send-message.ts) prepares Chrome offscreen and rechecks ownership before sending PLAY_TRACK with playbackId. Firefox uses the CustomEvent bridge.
4. [The offscreen router](../../packages/offscreen/src/listeners/messages.ts) creates a new media source. [Player events](../../packages/offscreen/src/listeners/player-events.ts) send AUDIO_PLAYER_PLAYING, PAUSE, ENDED, ERROR and TIMEUPDATED with its playbackId.
5. SW rejects obsolete IDs and publishes current fields. Storage events update UI atoms, independently of the originating button's lifetime.

Front toggle controls send TOGGLE_PLAYBACK to SW, and the keyboard shortcut calls the same action. SW flips its synchronous requested intent before any await; commands from different controls therefore share one ordering even when storage/media events lag. PLAY_OR_PAUSE with a boolean remains the explicit set command to SW and the media command from SW to offscreen. New UI flows should not bypass SW ownership/cancellation by controlling offscreen directly.

Mode controls also send commands: TOGGLE_SHUFFLE and REPEAT calculate the next value when their write reaches the head of the shared playback/settings writer. They do not negate a captured React snapshot or issue parallel read/modify/write operations. A failed write releases the queue. Shuffle's existing storage observer still owns queue reordering and retires superseded transformations. Volume and equalizer updates wait for worker startup and use the audio transport independently of account checks. This allows mute to reach a playing source during a stalled verification. PLAY_TRACK reads both settings after the optional permission check so the new source uses the latest values from the start. Shuffle, track broadcasts and status clearing follow the playback queue and are dropped when their account is retired. Broadcast requests also check the expected user and session epoch during token acquisition.

Front placement follows the existing next/previous pattern: feature event handlers call shared/lib/send-message.ts with their command payload. entities/active-track/model/atom.ts observes played; it does not export a command disguised as setPlayed. The track-row playOrPause helper stays inside its existing feature because it selects between a playback command and ACTIVE_TRACK. Small payload repetition does not require a new shared domain controller or a same-layer feature cross-import.

playbackRequested and played have distinct roles: requested intent controls the header/album/Mix action icon; played drives actual-playing indicators and time display. The UI does not calculate the next intent from either snapshot. Its request observer falls back to played when the new key is absent in legacy storage. Selection commands still choose a track/playlist; clicking another uncommitted selection is not a toggle.

Pause cancels pending resolution/retry and invalidates older media events. A subsequent play resumes an already launched source at its current position, or restarts the pending selection if dispatch never completed. Terminal failure clears both requested and played state. Intent revisions also guard pause/resume commands sharing the same operation identity: a late storage write/event cannot decide the next toggle. SW pause still publishes played=false before sending the media command, so played is not a strict acknowledgement of every physical media transition.

| Direction | Current protocol examples |
|---|---|
| Front -> SW | ACTIVE_TRACK, TOGGLE_PLAYBACK, PLAY_OR_PAUSE, NEXT_TRACK, PREVIOUS_TRACK, CURRENT_TIME, REPEAT, TOGGLE_SHUFFLE, ADD_TO_QUEUE, EDIT_CURRENT_PLAYLIST, APPEND_CURRENT_PLAYLIST |
| UI token/session client -> background owner | SESSION_REQUEST / SESSION_CANCEL, correlated validated replies and per-caller cancellation. Background callers use the same owner locally. |
| SW -> offscreen | GET_PLAYER_SNAPSHOT, PLAY_TRACK (with Media Session metadata), RESET_PLAYER, PLAY_OR_PAUSE, CHANGE_VOLUME, CHANGE_CURRENT_TIME, CHANGE_EQUALIZER |
| Offscreen -> SW | PLAYER_SNAPSHOT, AUDIO_PLAYER_*, EQUALIZER_STATUS, CLOSE_OFFSCREEN_DOCUMENT and Media Session commands (PLAY_OR_PAUSE, NEXT_TRACK, PREVIOUS_TRACK, CURRENT_TIME) |
| SW/session/UI -> observing UI | Individual Chrome storage changes; not another playback command channel |

The front wrapper uses requestCommand and observes a correlated result after shared readiness and the handler. Queue replies distinguish applied and ignored; other commands report handled. A missing result or ignored queue command produces the existing Snackbar. The 30-second deadline bounds the caller; already-started work can outlive it and is never replayed automatically. Successful sendMessage delivery/Promise completion does not prove playback started. Tests should await an observable transition instead of an arbitrary delay. Useful playback evidence is the expected selection, played=true, increasing currentTime and no playbackError; pause requires played=false and a stable position.

An exhaustive TypeScript switch checks the project's union at build time. Runtime validators check unknown payloads; runtime handlers require the extension ID and parsed scheme/host. The private Firefox bridge validates the same payloads. Command replies use sendResponse/return true or correlated COMMAND_REPLY events. Both transports require failure/timeout tests; durable deduplication remains separate.

Library deletion calls VK independently of DELETE_TRACK (local queue removal). The frontend restore-window registry retains pending IDs only in UI memory, drains once on navigation and defers cleanup while restoration runs. Popup closure leaves the queue unchanged. [ADR 0006](../decisions/0006-library-delete-restore.md) defines the accepted lifetime and limits; it is not persistent undo or a queue-result acknowledgement.

## Restart, update and defaults

Chrome registers command, message, storage and install listeners synchronously in [index.ts](../../packages/service-worker/src/index.ts). [Readiness](../../packages/service-worker/src/readiness.ts) queues execution until shared initialization completes; it starts queued actions in arrival order without waiting for the previous playback operation to finish. This preserves cancellation while preventing a pre-load hotkey from reading an empty default queue. Failed initialization drops queued/later actions for that worker instance; reloading the extension retries initialization.

[loadState](../../packages/service-worker/src/state.ts) subscribes before migration/loading and merges intervening changes/removals over that snapshot. Migration, playback commits and session cleanup share one writer. It does not reset playback. [Initialization](../../packages/service-worker/src/initialize.ts) then requests a snapshot only from existing offscreen media (Firefox uses its existing background document). A random requestId correlates GET_PLAYER_SNAPSHOT/PLAYER_SNAPSHOT; the exchange has a 2-second timeout, payload validation and temporary-listener cleanup in both transports. Media sends use the same exchange as a readiness probe, retrying every 50 ms within that deadline and stopping when command ownership is lost. Probes do not count as media activity. No signed URL, track metadata, token or queue crosses this diagnostic exchange.

Matching playbackId plus stored track/playlist ownership restores the live source and its position without play() or a new source load. Native playing state decides played; the surviving source owner's in-memory request decides playbackRequested, including pending HLS attachment before src exists; persisted intent alone never starts music. Missing offscreen/source clears stale playbackId and both flags but retains the queue for explicit play. The worker resets mismatched, ended or failed media and clears its identity with a safe retry message. Unreachable existing offscreen or failed storage puts initialization in failed state and publishes a safe error if storage remains writable.

Media events received before the snapshot reply are superseded by the snapshot. Events received after that reply wait behind the final initialization commit, so a newer time/pause/ended event is not overwritten by the startup snapshot. The gate validates event ownership when executing, not against an unloaded default state.

Playback request/readiness recovery is implemented with offline coverage. This does not persist operation retry budgets across worker loss, guarantee durable command completion across worker termination, or acknowledge successful media start. [ADR 0003](../decisions/0003-offscreen-lifecycle.md) defines close/create/send coordination. Live SW termination/restart must be reported separately from popup closure or extension reload.

On UPDATE, [the install listener](../../packages/service-worker/src/listeners/install.ts) runs migration v1 instead of clearStorage. Valid queue/order, position, settings and session survive; startup reconciles existing media without autoplay. Unsupported schema versions fail without a migration write. Account switching awaits removal of old associated data before publishing the new identity; verified same-account refresh keeps it. Inconclusive session checks preserve stored data and expose explicit retry; confirmed unauthorized retains settings-preserving cleanup. [ADR 0005](../decisions/0005-session-verification.md) defines verification outcomes; [ADR 0009](../decisions/0009-session-owner.md) owns shared session writes/epochs. Playback/session/migration writes share a serialized writer; there is no transaction across arbitrary UI storage writers or VK requests (T11). Account cleanup preserves schemaVersion. Theme localStorage is not cleared by this function.

playbackRequested defaults to false and is reconciled from existing media at startup. Account cleanup removes it; UPDATE preserves the snapshot until reconciliation. playbackInitialization defaults to loading and is republished on startup. It describes worker readiness and survives account cleanup. An absent UI snapshot falls back to played until SW publishes intent. It is not a durable resume request.

A new persistent key needs an owner, a missing-value default, restart behavior and UPDATE/account-switch lifetime. Changing defaults alone is not a migration.

## Media Session

The audio document publishes title, artist and artwork from `PLAY_TRACK.metadata` to `navigator.mediaSession`. The [image selector](../../packages/common/src/catalog-images.ts) keeps a small icon for the row and player and a separate artwork URL for system controls. It prefers a large VK thumbnail up to 600 px when available. A legacy pair can put the 300 px cover before the 160 px icon. Compare explicit square sizes on the same image path, including in saved queues, and keep the supplied order for ambiguous pairs. Never rewrite signed URLs. The [worker](../../packages/service-worker/src/offscreen/play-track.ts) also checks the queue entry with the same track ID, even when shuffle or partial hydration moves it away from the active index. A refresh can supply just an icon, or a smaller 160/300 pair. The system can reuse a queued 600 px cover from the same image path or the explicit artwork paired with that exact icon. Prefer a changed cover from the fresh response and leave the UI thumbnail intact. This keeps small icons such as 68 px out of system surfaces requiring at least 71 px when a larger source exists.

The catalog picks the smallest thumbnail that covers a 48 CSS px icon at the current display density. A Chrome service worker has no display density. For a new Mix recommendation it targets 96 physical pixels, typically the 135 px source, without an extra request. A known 1× display can use 68 px. [Mix tests](../../tests/common/mix-options.test.ts) check both paths, the system cover and request count.

Only HTTPS artwork is published. Protocol-relative URLs use HTTPS. An invalid or plain HTTP cover URL leaves the artwork list empty and preserves the text. Audio events update playback state and progress. Pause preserves metadata and position. Unknown durations and buffering clear the position estimate. Replacing the source, resetting the player or reporting a current media failure clears the presentation. Late events for that source cannot republish it. This state lives only in the document. Browsers without Media Session support skip these updates.

The `play`, `pause`, `nexttrack`, `previoustrack` and `seekto` handlers use `requestCommand` over the Chrome runtime or Firefox background bridge. The service worker checks the deadline and account identity before execution. System seeks carry the presented `playbackId` through CURRENT_TIME and CHANGE_CURRENT_TIME. The worker checks it during delivery and the audio owner checks it immediately before seeking. For slider commands without an ID, the worker captures the selected playbackId before waiting. If PLAY_TRACK is still being delivered for that source, the seek waits for acceptance. A missing reply triggers a read-only check for the same live playbackId. An unconfirmed launch cannot redirect a seek to the previous source. A new seek supersedes an older pending one. The audio owner rejects a seek if its source changed in the meantime.

During pause the worker cancels playback work but retains the launched source. A paused `seeked` event reports the actual position with `AUDIO_PLAYER_TIMEUPDATED.seeked=true`. The worker checks the retained operation, account, playback ID and paused intent again at the storage write. Ordinary late events remain blocked. If the paused source failed, the next resume receives a correlated ignored reply. Only the worker can reload the selection, after checking that no later pause, selection or session change has superseded the request.

Startup reconciliation discards unusable media with RESET_PLAYER. Terminal failure also resets the existing player, including when track resolution failed before replacing the previous source. Account change and confirmed logout send RESET_PLAYER to an existing audio document, even if the worker has already lost its playback ID. The document destroys the source and clears Media Session before acknowledging the reset. This leaves ordinary pause and resume behavior intact.

[Command regressions](../../tests/offscreen/media-session-commands.test.ts) cover both transports, session retirement and stale seeks. [Presentation tests](../../tests/offscreen/media-session.test.ts) cover metadata, progress, native failures and fatal HLS errors. Windows SMTC and hardware media keys still require a [manual browser check](manual-checks.md#system-media-controls).

## Offscreen idle cleanup and readiness

The offscreen activity checker requests cleanup only after more than 5 minutes without native events or received control commands, while paused with no source-local playback request. It does not destroy Audio first. Snapshot probes do not extend that lifetime. CLOSE_OFFSCREEN_DOCUMENT includes a per-document identity, source playbackId and activity revision; SW confirms all three against a current idle snapshot. It rejects cleanup while play/loading or any media command is pending, and rechecks intent/command revisions after awaits.

Chrome setup, readiness probing, command delivery and close share one lifecycle queue. If close is already issued, an explicit play reloads the selected source after close completes instead of resuming a destroyed element. Successful idle close clears playbackId/flags while retaining selection/queue; reload of absent media follows the existing source-reload behavior and resets position. Failed cleanup retains the usable document and releases the queue. Firefox never closes its background document through this path. [ADR 0003](../decisions/0003-offscreen-lifecycle.md) owns the full contract.

## Queue mutations and loaded metadata

[ADR 0004](../decisions/0004-queue-mutations.md) owns queue rules. audiosIds is the complete playback order; currentPlaylist.tracks is only loaded metadata, and originalAudiosIds backs up applied shuffle order. Derive activeTrackIndex by ID; a removed playing entry has -1 and does not imply stopping Audio. Insertion is not wrapping navigation.

SW applies queue commands through commit-time transformations on the serialized playback writer, so consecutive edits use the latest state. Pending URL/source commits read the updated operation queue. A memory-only edit journal rebases late hydration and transfers to same-queue continuations; resume can refetch cancelled hydration without reloading the media. It is cleared after a successful full-queue commit and is not durable recovery.

The frontend no longer writes currentPlaylist directly. Its page owns a local draft/action list; external changes cancel that draft, and apply sends a command. Metadata pages use APPEND_CURRENT_PLAYLIST with identity/offset checks and a deduplicated merge. Page results must not overwrite edits or reinsert removed IDs. Entity observers accept same-length order/metadata changes. See the ADR for shuffle transitions, invalid/stale input and remaining response/session/schema limits.

## Minimal diagnostic read

Evaluate this function in an extension page, or in SW with serviceWorkerId. Return only the fields needed:

```js
async () => {
  const s = await chrome.storage.local.get([
    'played', 'playbackRequested', 'playbackInitialization', 'playbackId', 'playbackError', 'currentTime',
    'duration', 'activeTrack', 'audiosIds'
  ])
  return {
    played: s.played ?? false,
    playbackRequested: s.playbackRequested ?? s.played ?? false,
    playbackInitialization: s.playbackInitialization ?? 'unknown',
    playbackId: s.playbackId ?? null,
    playbackError: s.playbackError ?? null,
    currentTime: s.currentTime ?? 0,
    duration: s.duration ?? 0,
    hasTrack: s.activeTrack != null,
    queueLength: s.audiosIds?.length ?? 0
  }
}
```

Do not use chrome.storage.local.get(null) as a diagnostic dump: it includes tokens and personal data. Sanitize new error text before publishing playbackError; the current safe string does not make an arbitrary Error or VK response suitable for UI output.

## VK Mix preferences

The front owns vkMixPreferences, an account-keyed map of the last common-Mix options and display title. It contains no session credentials and is independent of the active playback queue. Genre/activity selection and the Home settings dialog share the entities/vk-mix owner. Applying/resetting a selection sends the existing ACTIVE_TRACK command with a fresh playlist identity, mixId and mixOptions. The SW retains these options for subsequent recommendations. Pause/resume uses TOGGLE_PLAYBACK and never writes observed playback fields from the UI.
