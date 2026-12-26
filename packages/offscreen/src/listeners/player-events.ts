import { commonTypes } from '@vk-audiopad/common'
import { audioPlaybackId, listenToAudio } from '../audio-element'
import { reportPlayerError } from '../handlers/play-track'
import { sendMessage } from '../send-message'

const finiteTime = (value: number): number => Number.isFinite(value) && value >= 0 ? value : 0

export const startListeningPlayerEvents = (): void => {
  listenToAudio((audio, playbackId) => {
    const reportTime = (seeked = false): void => {
      if (playbackId == null || audioPlaybackId !== playbackId) return
      void sendMessage({
        target: commonTypes.MessageTarget.SERVICE_WORKER,
        type: commonTypes.MessageType.AUDIO_PLAYER_TIMEUPDATED,
        playbackId,
        paused: audio.paused,
        ...(seeked ? { seeked: true } : {}),
        duration: finiteTime(audio.duration),
        currentTime: finiteTime(audio.currentTime)
      })
    }
    const handlers = {
      playing: () => {
        if (playbackId == null || audioPlaybackId !== playbackId) return
        void sendMessage({
          target: commonTypes.MessageTarget.SERVICE_WORKER,
          type: commonTypes.MessageType.AUDIO_PLAYER_PLAYING,
          playbackId,
          volume: audio.volume,
          duration: finiteTime(audio.duration),
          currentTime: finiteTime(audio.currentTime)
        })
      },
      pause: () => {
        if (playbackId == null || audioPlaybackId !== playbackId) return
        void sendMessage({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.AUDIO_PLAYER_PAUSE, playbackId })
      },
      ended: () => {
        if (playbackId == null || audioPlaybackId !== playbackId) return
        void sendMessage({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.AUDIO_PLAYER_ENDED, playbackId })
      },
      error: () => { if (playbackId != null) reportPlayerError(playbackId) },
      timeupdate: () => { reportTime() },
      seeked: () => { if (audio.paused) reportTime(true) }
    }
    Object.entries(handlers).forEach(([event, handler]) => { audio.addEventListener(event, handler) })
    return () => { Object.entries(handlers).forEach(([event, handler]) => { audio.removeEventListener(event, handler) }) }
  })
}
