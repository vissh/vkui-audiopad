import { initialState } from '@vk-audiopad/common'
import { resetExistingPlayer } from './offscreen/setup'
import { retirePlayback } from './playback-operation'
import { applicationState } from './state'

export const retireSessionPlayback = async (offscreen: boolean, signal: AbortSignal): Promise<void> => {
  retirePlayback()
  // A surviving document can still present the old account after SW ownership was lost.
  await resetExistingPlayer(offscreen, () => !signal.aborted, signal)
  signal.throwIfAborted()
  Object.assign(applicationState, initialState.ApplicationActiveTrack, initialState.PlaylistSystem, initialState.CurrentTime)
}
