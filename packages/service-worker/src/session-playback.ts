import { initialState } from '@vk-audiopad/common'
import { reconcilePlayer } from './initialize'
import { requestPlayerSnapshot } from './offscreen/player-snapshot'
import { resetExistingPlayer } from './offscreen/setup'
import { retirePlayback } from './playback-operation'
import { applicationState } from './state'

export const retireSessionPlayback = async (offscreen: boolean, signal: AbortSignal): Promise<void> => {
  retirePlayback()
  try {
    // A surviving document can still present the old account after SW ownership was lost.
    await resetExistingPlayer(offscreen, () => !signal.aborted, signal)
    signal.throwIfAborted()
  } catch (error) {
    // The reset may already have reached Audio. Pending startup handles its own fresh snapshot.
    if (applicationState.playbackInitialization === 'ready') {
      const player = await requestPlayerSnapshot(offscreen, () => {}, { waitForReady: !offscreen })
      await reconcilePlayer(offscreen, player, 'session-recovery')
    }
    throw error
  }
  // A command may have claimed the old queue while the audio owner was resetting.
  retirePlayback()
  const { playbackInitialization } = applicationState
  Object.assign(applicationState, initialState.ApplicationActiveTrack, initialState.PlaylistSystem, initialState.CurrentTime, { playbackInitialization })
}
