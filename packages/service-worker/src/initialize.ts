import { resetPlayer } from './offscreen/setup'
import { requestPlayerSnapshot } from './offscreen/player-snapshot'
import { cancelPlayback, commitPlayback, requestPlayback, restorePlayback } from './playback-operation'
import { applicationState, loadState } from './state'

export const initializePlayback = async (offscreen: boolean, acceptMedia: () => void): Promise<void> => {
  try {
    await chrome.storage.local.set({ playbackInitialization: 'loading' })
    await loadState()
    const player = await requestPlayerSnapshot(offscreen, acceptMedia, { waitForReady: !offscreen })
    const matches = player?.hasSource === true && player.playbackId != null && player.playbackId === applicationState.playbackId && applicationState.activeTrack != null && applicationState.currentPlaylist != null
    const usable = matches && !player.ended && !player.failed
    const discard = player != null && (player.failed || (player.hasSource && !usable))
    if (discard) await resetPlayer(offscreen)
    const requested = usable && player.requested
    requestPlayback(requested)
    if (usable && player.playbackId != null) {
      restorePlayback(player.playbackId)
      // Match an explicit pause: keep the source for seeking, but cancel automatic retries.
      if (!requested) cancelPlayback()
    }
    await commitPlayback(() => true, {
      played: usable && player.playing,
      playbackRequested: requested,
      playbackSelection: null,
      playbackId: usable ? player.playbackId : null,
      playbackError: discard ? 'Состояние плеера изменилось. Запустите трек повторно' : applicationState.playbackError,
      ...(usable ? { currentTime: player.currentTime, duration: player.duration, playbackError: null } : {}),
      playbackInitialization: 'ready'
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
