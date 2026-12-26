import Hls from 'hls.js'
import { commonTypes } from '@vk-audiopad/common'
import { audioElement, audioPlaybackId, audioPlaybackRequested, audioRequestRevision, getAudioPlayedSeconds, invalidateAudio, replaceAudio } from '../audio-element'
import { sendMessage } from '../send-message'
import { clearEqualizerSource, resumeEqualizer, setEqualizerSource } from '../equalizer'
import { clearMediaSession } from '../media-session'

const hlsWorkers: Hls[] = []

export const playTrack = async (url: string, volume: number, playbackId: string): Promise<void> => {
  destroyPlayer()
  const audio = replaceAudio(playbackId)
  audio.volume = volume
  const play = (): void => {
    if (audioPlaybackId !== playbackId || !audioPlaybackRequested) return
    const revision = audioRequestRevision
    resumeEqualizer()
    void audio.play().catch(() => { if (revision === audioRequestRevision) reportPlayerError(playbackId) })
  }

  const isHls = url.includes('index.m3u8')
  await setEqualizerSource(audio, url, isHls, play)
  if (audioPlaybackId !== playbackId) return
  if (!isHls) {
    if (audio.src.length === 0) audio.src = url
    play()
    return
  }

  const hls = new Hls({
    maxBufferHole: 3,
    nudgeOffset: 0.5,
    nudgeMaxRetry: 5,
    maxFragLookUpTolerance: 0.2
  })

  hlsWorkers.push(hls)
  hls.on(Hls.Events.MEDIA_ATTACHED, play)
  hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) reportPlayerError(playbackId) })
  hls.loadSource(url)
  if (audioPlaybackId === playbackId) hls.attachMedia(audio)
}

export const reportPlayerError = (playbackId: string): void => {
  if (audioPlaybackId !== playbackId) return
  const playedSeconds = getAudioPlayedSeconds()
  destroyPlayer(true)
  void sendMessage({
    target: commonTypes.MessageTarget.SERVICE_WORKER,
    type: commonTypes.MessageType.AUDIO_PLAYER_ERROR,
    playbackId,
    playedSeconds: Number.isFinite(playedSeconds) && playedSeconds >= 0 ? playedSeconds : 0
  }).catch(() => { console.warn('Media error could not be delivered') })
}

export const destroyPlayer = (failed = false): void => {
  // Retire the source before pause and HLS teardown can emit more events.
  invalidateAudio(failed)
  clearMediaSession()
  clearEqualizerSource()
  audioElement.pause()
  while (hlsWorkers.length > 0) {
    const oldHlsWorker = hlsWorkers.pop()
    if (oldHlsWorker == null) {
      break
    }
    oldHlsWorker.stopLoad()
    oldHlsWorker.detachMedia()
    oldHlsWorker.destroy()
  }

  audioElement.removeAttribute('src')
  // Removing src alone leaves the decoded resource and buffered ranges attached.
  audioElement.load()
}
