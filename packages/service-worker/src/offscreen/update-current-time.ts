import { commonTypes } from '@vk-audiopad/common'
import { applicationState } from '../state'
import { sendOffscreenMessage } from './send-message'

export const updateCurrentTime = async (value: number, playbackId?: string): Promise<void> => {
  await sendOffscreenMessage({
    target: commonTypes.MessageTarget.OFFSCREEN,
    type: commonTypes.MessageType.CHANGE_CURRENT_TIME,
    value,
    playbackId
  }, () => playbackId === undefined || playbackId === applicationState.playbackId)
}
