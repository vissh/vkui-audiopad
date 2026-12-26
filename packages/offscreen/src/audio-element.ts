const createAudio = (): HTMLAudioElement => {
  const audio = new Audio()
  // Leave crossOrigin unset: VK Mix CDN responses may lack CORS headers (ADR 0001).
  audio.preload = 'auto'
  return audio
}

export let audioElement = createAudio()
export let audioPlaybackId: string | null = null
export let audioPlaybackRequested = false
export let audioPlaybackFailed = false
export let audioRequestRevision = 0
let playedSecondsBeforeSourceChange = 0

export const getAudioPlayedSeconds = (): number => {
  const played = audioElement.played
  let seconds = playedSecondsBeforeSourceChange
  for (let index = 0; index < played.length; index++) {
    seconds += played.end(index) - played.start(index)
  }
  return seconds
}

export const replaceAudioSource = (audio: HTMLAudioElement, url: string): void => {
  // Assigning src clears the browser's played ranges for this element.
  if (audio === audioElement) playedSecondsBeforeSourceChange = getAudioPlayedSeconds()
  audio.src = url
}

export const setAudioPlaybackRequested = (played: boolean): void => {
  audioPlaybackRequested = played && !audioPlaybackFailed
  audioRequestRevision++
}

export const invalidateAudio = (failed = false): void => {
  audioPlaybackFailed = failed
  audioPlaybackId = null
  setAudioPlaybackRequested(false)
}

const listeners = new Set<(audio: HTMLAudioElement, playbackId: string | null) => void>()

export const listenToAudio = (listen: (audio: HTMLAudioElement, playbackId: string | null) => () => void): void => {
  let cleanup = listen(audioElement, audioPlaybackId)
  listeners.add((audio, playbackId) => {
    cleanup()
    cleanup = listen(audio, playbackId)
  })
}

export const replaceAudio = (playbackId: string): HTMLAudioElement => {
  audioElement.pause()
  audioElement.removeAttribute('src')
  audioElement = createAudio()
  playedSecondsBeforeSourceChange = 0
  audioPlaybackId = playbackId
  audioPlaybackFailed = false
  setAudioPlaybackRequested(true)
  listeners.forEach(listen => { listen(audioElement, playbackId) })
  return audioElement
}
