import { commandClient, commonTypes, commonUtils } from '@vk-audiopad/common'
import { audioPlaybackId, listenToAudio } from './audio-element'

let presentedPlaybackId: string | null = null

const registeredSessions = new WeakSet<MediaSession>()

const getMediaSession = (): MediaSession | null => {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return null
  return navigator.mediaSession ?? null
}

const artworkUrl = (value: string): string | null => {
  const url = value.startsWith('//') ? `https:${value}` : value
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
  } catch {
    return null
  }
}

const sendMediaCommand = async (message: commonTypes.PlayerCommand): Promise<void> => {
  const source = presentedPlaybackId
  if (source == null) return
  try {
    const background = !await commonUtils.offscreenDocumentSupport()
    if (source !== presentedPlaybackId) return
    const reply = await commandClient.requestCommand(message, background)
    if (!reply.ok) console.warn('Media session command was not confirmed')
  } catch {
    console.warn('Media session command could not be delivered')
  }
}

const registerActionHandlers = (session: MediaSession): void => {
  if (registeredSessions.has(session)) return
  registeredSessions.add(session)
  const register = (action: MediaSessionAction, handler: MediaSessionActionHandler): void => {
    try {
      session.setActionHandler(action, handler)
    } catch {
      // Unsupported actions are optional.
    }
  }
  register('play', () => { void sendMediaCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.PLAY_OR_PAUSE, played: true }) })
  register('pause', () => { void sendMediaCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.PLAY_OR_PAUSE, played: false }) })
  register('nexttrack', () => { void sendMediaCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.NEXT_TRACK }) })
  register('previoustrack', () => { void sendMediaCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.PREVIOUS_TRACK }) })
  register('seekto', details => {
    if (presentedPlaybackId == null || typeof details.seekTime !== 'number' || !Number.isFinite(details.seekTime) || details.seekTime < 0) return
    void sendMediaCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.CURRENT_TIME, value: details.seekTime, playbackId: presentedPlaybackId })
  })
}

const clearPositionState = (session: MediaSession): void => {
  if (typeof session.setPositionState !== 'function') return
  try {
    session.setPositionState()
  } catch {
    // Position state may be unavailable before the first media load.
  }
}

const updatePositionState = (audio: HTMLAudioElement, session: MediaSession): void => {
  if (typeof session.setPositionState !== 'function') return
  const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0
  if (duration === 0 || audio.ended || audio.error != null || (!audio.paused && audio.readyState < 3)) {
    clearPositionState(session)
    return
  }
  const currentTime = Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0
  const playbackRate = Number.isFinite(audio.playbackRate) && audio.playbackRate > 0 ? audio.playbackRate : 1
  try {
    session.setPositionState({ duration, playbackRate, position: Math.min(currentTime, duration) })
  } catch {
    clearPositionState(session)
  }
}

export const setMediaSessionMetadata = (metadata: commonTypes.MediaSessionMetadata | null): void => {
  presentedPlaybackId = metadata == null ? null : audioPlaybackId
  const session = getMediaSession()
  if (session == null) return
  if (metadata != null) registerActionHandlers(session)
  try {
    if (metadata == null) {
      session.metadata = null
      session.playbackState = 'none'
    } else if (typeof MediaMetadata !== 'undefined') {
      const artwork = artworkUrl(metadata.artwork)
      session.metadata = new MediaMetadata({
        title: metadata.title,
        artist: metadata.artist,
        artwork: artwork == null ? [] : [{ src: artwork }]
      })
    }
  } catch {
    console.warn('Media session metadata could not be updated')
  }
  clearPositionState(session)
}

export const clearMediaSession = (): void => {
  setMediaSessionMetadata(null)
}

export const startMediaSession = (): void => {
  listenToAudio((audio, playbackId) => {
    const sync = (): void => {
      if (playbackId == null || playbackId !== presentedPlaybackId) return
      const session = getMediaSession()
      if (session == null) return
      const playbackState: MediaSessionPlaybackState = audio.ended || audio.error != null ? 'none' : audio.paused ? 'paused' : 'playing'
      if (session.playbackState !== playbackState) session.playbackState = playbackState
      updatePositionState(audio, session)
    }
    const events = ['playing', 'pause', 'ended', 'error', 'waiting', 'timeupdate', 'durationchange', 'seeked']
    events.forEach(event => { audio.addEventListener(event, sync) })
    return () => { events.forEach(event => { audio.removeEventListener(event, sync) }) }
  })
}
