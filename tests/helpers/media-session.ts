import { onTestFinished, vi } from 'vitest'

class TestMediaMetadata {
  title: string
  artist: string
  artwork: MediaImage[]
  constructor (init: MediaMetadataInit = {}) {
    this.title = init.title ?? ''
    this.artist = init.artist ?? ''
    this.artwork = init.artwork ?? []
  }
}

export const installMediaSession = () => {
  vi.stubGlobal('MediaMetadata', TestMediaMetadata)
  onTestFinished(() => { Reflect.deleteProperty(navigator, 'mediaSession') })
  const handlers = new Map<string, (details: MediaSessionActionDetails) => void>()
  const session = {
    metadata: null as MediaMetadata | null,
    playbackState: 'none' as MediaSessionPlaybackState,
    setActionHandler: vi.fn((action: string, handler: ((details: MediaSessionActionDetails) => void) | null) => {
      if (handler == null) handlers.delete(action)
      else handlers.set(action, handler)
    }),
    setPositionState: vi.fn()
  }
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session })
  return { session, handlers }
}
