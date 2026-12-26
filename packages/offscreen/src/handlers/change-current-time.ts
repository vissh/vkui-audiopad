import { audioElement, audioPlaybackId } from '../audio-element'

export const changeCurrentTime = (value: number, playbackId?: string): void => {
  if (audioPlaybackId == null || (playbackId !== undefined && playbackId !== audioPlaybackId)) return
  audioElement.currentTime = value
}
