import { commonTypes } from '@vk-audiopad/common'
import { getPlaybackOperation } from '../playback-operation'
import { applicationState } from '../state'
import { sendOffscreenMessage } from './send-message'

let revision = 0

export const updateCurrentTime = async (value: number, playbackId = applicationState.playbackId): Promise<void> => {
  if (playbackId == null || playbackId !== applicationState.playbackId) return
  const current = ++revision
  const operation = getPlaybackOperation()
  // The UI can show the new track before Audio has received PLAY_TRACK.
  if (operation?.playbackId === playbackId) {
    if (operation.dispatch != null) await operation.dispatch
    if (!operation.launched) return
  }
  const isCurrent = (): boolean => current === revision && playbackId === applicationState.playbackId &&
    (operation == null || getPlaybackOperation()?.playbackId === playbackId)
  await sendOffscreenMessage({
    target: commonTypes.MessageTarget.OFFSCREEN,
    type: commonTypes.MessageType.CHANGE_CURRENT_TIME,
    value,
    playbackId
  }, isCurrent)
}
