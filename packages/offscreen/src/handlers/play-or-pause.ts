import { type commonTypes } from '@vk-audiopad/common'
import { audioElement, audioPlaybackId, audioRequestRevision, setAudioPlaybackRequested } from '../audio-element'
import { reportPlayerError } from './play-track'
import { isEqualizerPreparing, resumeEqualizer } from '../equalizer'

export const playOrPause = (played: boolean): commonTypes.CommandOutcome => {
  if (played && audioPlaybackId == null) return 'ignored'
  setAudioPlaybackRequested(played)
  if (isEqualizerPreparing()) {
    if (!played) audioElement.pause()
    return 'handled'
  }
  if (audioElement.src.length > 0) {
    if (played) {
      resumeEqualizer()
      const playbackId = audioPlaybackId
      const revision = audioRequestRevision
      void audioElement.play().catch(() => { if (playbackId != null && revision === audioRequestRevision) reportPlayerError(playbackId) })
    } else {
      audioElement.pause()
    }
  }
  return 'handled'
}
