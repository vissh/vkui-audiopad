import { type commonTypes } from '@vk-audiopad/common'
import { audioElement, audioPlaybackId, audioPlaybackRequested, audioPlaybackFailed } from './audio-element'
import { getActivity } from './activity'

const documentId = crypto.randomUUID()

export const getPlayerSnapshot = (): commonTypes.PlayerSnapshot => {
  const hasSource = audioPlaybackId != null
  const failed = audioPlaybackFailed || (hasSource && audioElement.error != null)
  return {
    documentId,
    ...getActivity(),
    playbackId: audioPlaybackId,
    hasSource,
    requested: audioPlaybackRequested,
    paused: audioElement.paused,
    playing: hasSource && !audioElement.paused && !audioElement.ended && !failed && audioElement.readyState >= 3,
    ended: hasSource && audioElement.ended,
    failed,
    currentTime: hasSource && Number.isFinite(audioElement.currentTime) ? Math.max(0, audioElement.currentTime) : 0,
    duration: hasSource && Number.isFinite(audioElement.duration) ? Math.max(0, audioElement.duration) : 0
  }
}
