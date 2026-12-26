import { vkApiClient, type commonTypes } from '@vk-audiopad/common'
import { applicationState } from '../state'

export const onBroadcast = async (enabled: boolean, trackOverride?: commonTypes.TrackItem): Promise<void> => {
  const identity = { userId: applicationState.userId, epoch: applicationState.sessionEpoch }
  if (identity.userId === '') return
  if (enabled) {
    const track = trackOverride ?? applicationState.activeTrack
    if (track != null) {
      const ownerId = track.id.split('_')[0]
      const audioId = track.id.split('_')[1]
      await vkApiClient.setBroadcast(ownerId, audioId, identity)
    }
  } else {
    await vkApiClient.setBroadcast(undefined, undefined, identity)
  }
}
