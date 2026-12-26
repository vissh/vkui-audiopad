import { commonTypes } from '@vk-audiopad/common'
import { sendOffscreenMessage } from './send-message'

let revision = 0

export const updateVolume = async (value: number): Promise<void> => {
  const current = ++revision
  await sendOffscreenMessage({
    target: commonTypes.MessageTarget.OFFSCREEN,
    type: commonTypes.MessageType.CHANGE_VOLUME,
    value
  }, () => current === revision, 'create')
}
