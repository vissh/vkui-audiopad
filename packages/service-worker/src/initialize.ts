import { type commonTypes, initialState } from '@vk-audiopad/common'
import { resetPlayer } from './offscreen/setup'
import { requestPlayerSnapshot } from './offscreen/player-snapshot'
import { cancelPlayback, getPlaybackIntentRevision, requestPlayback, restorePlayback, retirePlayback } from './playback-operation'
import { applicationState, loadState } from './state'
import { serializeStateWrite } from './state-writer'

const RECOVERY_RESET_TIMEOUT_MS = 2000

// Caller holds the shared state writer during recovery.
export const reconcilePlayer = async (offscreen: boolean, player: commonTypes.PlayerSnapshot | null, phase: 'startup' | 'session-recovery'): Promise<void> => {
  const matches = player?.hasSource === true && player.playbackId != null && player.playbackId === applicationState.playbackId && applicationState.activeTrack != null && applicationState.currentPlaylist != null
  const usable = matches && !player.ended && !player.failed
  const discard = player != null && (player.failed || (player.hasSource && !usable))
  if (discard) {
    // A failed source may already have been destroyed by Audio. A lost cleanup
    // reply must not hold the state writer for a full command deadline.
    try {
      await resetPlayer(offscreen, undefined, phase === 'session-recovery' ? RECOVERY_RESET_TIMEOUT_MS : undefined)
    } catch (error) {
      if (phase === 'startup' || player.hasSource) throw error
    }
  }
  const requested = usable && player.requested
  const changes = {
    played: usable && player.playing,
    playbackRequested: requested,
    playbackSelection: null,
    playbackId: usable ? player.playbackId : null,
    playbackError: discard ? 'Состояние плеера изменилось. Запустите трек повторно' : applicationState.playbackError,
    ...(usable ? { currentTime: player.currentTime, duration: player.duration, playbackError: null } : {}),
    playbackInitialization: 'ready' as const
  }
  await chrome.storage.local.set(changes)
  Object.assign(applicationState, changes)
  if (!usable || player.playbackId == null) {
    // A media error may have queued a retry while the session reset was pending.
    retirePlayback()
    return
  }
  requestPlayback(requested)
  restorePlayback(player.playbackId)
  // Match an explicit pause: keep the source for seeking, but cancel automatic retries.
  if (!requested) cancelPlayback()
}

export const initializePlayback = async (offscreen: boolean, acceptMedia: () => void): Promise<void> => {
  const revision = getPlaybackIntentRevision()
  try {
    await chrome.storage.local.set({ playbackInitialization: 'loading' })
    await loadState()
    const { userId, sessionEpoch } = applicationState
    const snapshot = () => requestPlayerSnapshot(offscreen, acceptMedia, { waitForReady: !offscreen, startup: true })
    const initial = await snapshot()
    await serializeStateWrite(async () => {
      let player = initial
      const accountChanged = userId !== applicationState.userId || sessionEpoch !== applicationState.sessionEpoch
      if (accountChanged || revision !== getPlaybackIntentRevision()) {
        // Account storage events may still be in transit.
        const stored = await chrome.storage.local.get({ userId: initialState.User.userId, sessionEpoch: initialState.User.sessionEpoch })
        if (accountChanged || stored.userId !== userId || stored.sessionEpoch !== sessionEpoch) {
          await chrome.storage.local.set({ playbackInitialization: 'ready' })
          applicationState.playbackInitialization = 'ready'
          return
        }
        // Cancellation can arrive on either side of RESET_PLAYER. Only the audio owner knows what survived.
        player = await snapshot()
      }
      await reconcilePlayer(offscreen, player, 'startup')
    })
  } catch (error) {
    requestPlayback(false)
    const failure = {
      playbackInitialization: 'failed' as const,
      playbackRequested: false,
      playbackSelection: null,
      playbackError: 'Не удалось восстановить состояние плеера. Перезапустите расширение'
    }
    Object.assign(applicationState, failure)
    try {
      await chrome.storage.local.set(failure)
    } catch {
      console.warn('Initialization failure could not be published')
    }
    throw error
  }
}
