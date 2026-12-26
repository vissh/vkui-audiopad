// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { createChrome } from '../helpers/chrome'
import { installAudio } from '../helpers/audio'
import { installMediaSession } from '../helpers/media-session'

it('publishes track metadata and normalized artwork', async () => {
  const { session } = installMediaSession()
  const { setMediaSessionMetadata } = await import('../../packages/offscreen/src/media-session')
  setMediaSessionMetadata({ title: 'Song', artist: 'Artist', artwork: '//img.example/cover.jpg' })
  expect(session.metadata).toMatchObject({ title: 'Song', artist: 'Artist', artwork: [{ src: 'https://img.example/cover.jpg' }] })
  for (const artwork of ['', 'http://img.example/cover.jpg', 'javascript:alert(1)', 'https://', 'https://invalid host/cover.jpg']) {
    setMediaSessionMetadata({ title: 'Song', artist: 'Artist', artwork })
    expect(session.metadata).toMatchObject({ title: 'Song', artist: 'Artist', artwork: [] })
  }
})

it('synchronizes playback state and position with the active audio element', async () => {
  const { session } = installMediaSession()
  const audios = installAudio()
  const { replaceAudio } = await import('../../packages/offscreen/src/audio-element')
  const { startMediaSession, setMediaSessionMetadata } = await import('../../packages/offscreen/src/media-session')
  startMediaSession()
  replaceAudio('playback')
  setMediaSessionMetadata({ title: 'Song', artist: 'Artist', artwork: '' })
  const audio = audios[1]
  audio.duration = 120
  audio.currentTime = 30
  audio.paused = false
  audio.dispatchEvent(new Event('playing'))
  expect(session.playbackState).toBe('playing')
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 120, playbackRate: 1, position: 30 })
  audio.readyState = 2
  audio.dispatchEvent(new Event('waiting'))
  expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
  audio.readyState = 4
  audio.currentTime = 45
  audio.dispatchEvent(new Event('timeupdate'))
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 120, playbackRate: 1, position: 45 })
  audio.currentTime = 200
  audio.dispatchEvent(new Event('timeupdate'))
  expect(session.setPositionState).toHaveBeenLastCalledWith({ duration: 120, playbackRate: 1, position: 120 })
  audio.currentTime = 50
  audio.paused = true
  audio.dispatchEvent(new Event('pause'))
  expect(session.playbackState).toBe('paused')
  audio.ended = true
  audio.dispatchEvent(new Event('ended'))
  expect(session.playbackState).toBe('none')
  expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
})

it('clears position state and metadata for live streams or cleared sessions', async () => {
  const { session } = installMediaSession()
  const audios = installAudio(audio => { audio.duration = Infinity })
  const { replaceAudio } = await import('../../packages/offscreen/src/audio-element')
  const { clearMediaSession, setMediaSessionMetadata, startMediaSession } = await import('../../packages/offscreen/src/media-session')
  startMediaSession()
  replaceAudio('live')
  setMediaSessionMetadata({ title: 'Live', artist: 'Artist', artwork: '' })
  audios[1].paused = false
  audios[1].dispatchEvent(new Event('playing'))
  expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
  clearMediaSession()
  expect(session.metadata).toBeNull()
  expect(session.playbackState).toBe('none')
  expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
})

it('routes media session actions to service-worker commands', async () => {
  const browser = createChrome()
  browser.api.runtime.onMessage.addListener((input, _sender, respond) => {
    if (typeof input === 'object' && input != null && 'requestId' in input) {
      respond({ requestId: input.requestId, ok: true, outcome: 'handled' })
    }
  })
  installAudio()
  const { replaceAudio } = await import('../../packages/offscreen/src/audio-element')
  replaceAudio('source')
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"offscreen-document-support":true}')))
  const { handlers } = installMediaSession()
  const { setMediaSessionMetadata } = await import('../../packages/offscreen/src/media-session')
  setMediaSessionMetadata({ title: 'Song', artist: 'Artist', artwork: '' })
  expect([...handlers.keys()].sort()).toEqual(['nexttrack', 'pause', 'play', 'previoustrack', 'seekto'])
  handlers.get('play')?.({ action: 'play' })
  handlers.get('pause')?.({ action: 'pause' })
  handlers.get('nexttrack')?.({ action: 'nexttrack' })
  handlers.get('previoustrack')?.({ action: 'previoustrack' })
  handlers.get('seekto')?.({ action: 'seekto', seekTime: 12.5 })
  handlers.get('seekto')?.({ action: 'seekto' })
  await vi.waitFor(() => { expect(browser.api.runtime.sendMessage).toHaveBeenCalledTimes(5) })
  const envelope = { requestId: expect.any(String), expiresAt: expect.any(Number) }
  expect(browser.api.runtime.sendMessage.mock.calls.map(([message]) => message)).toEqual([
    { ...envelope, target: 'service-worker', type: 'play-or-pause', played: true },
    { ...envelope, target: 'service-worker', type: 'play-or-pause', played: false },
    { ...envelope, target: 'service-worker', type: 'next-track' },
    { ...envelope, target: 'service-worker', type: 'previous-track' },
    { ...envelope, target: 'service-worker', type: 'current-time', value: 12.5, playbackId: 'source' }
  ])
})

it('publishes PLAY_TRACK metadata and state through the offscreen message listener', async () => {
  const browser = createChrome()
  document.body.replaceChildren(Object.assign(document.createElement('div'), { id: 'custom-events' }))
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"offscreen-document-support":true}')))
  installAudio()
  const { session } = installMediaSession()
  const { startMediaSession } = await import('../../packages/offscreen/src/media-session')
  const { startListeningMessages } = await import('../../packages/offscreen/src/listeners/messages')
  startMediaSession()
  startListeningMessages()
  await browser.api.runtime.sendMessage({
    target: 'offscreen',
    type: 'play-track',
    playbackId: 'playback',
    url: 'https://audio.invalid/source.mp3',
    volume: 0.5,
    metadata: { title: 'Song', artist: 'Artist', artwork: 'https://img.example/cover.jpg' }
  })
  await vi.waitFor(() => { expect(session.metadata).toMatchObject({ title: 'Song', artist: 'Artist', artwork: [{ src: 'https://img.example/cover.jpg' }] }) })
  await vi.waitFor(() => { expect(session.playbackState).toBe('playing') })
})

it('does nothing when the browser has no Media Session API', async () => {
  Reflect.deleteProperty(navigator, 'mediaSession')
  const audios = installAudio()
  const { clearMediaSession, setMediaSessionMetadata, startMediaSession } = await import('../../packages/offscreen/src/media-session')
  const { replaceAudio } = await import('../../packages/offscreen/src/audio-element')
  startMediaSession()
  replaceAudio('playback')
  setMediaSessionMetadata({ title: 'Song', artist: 'Artist', artwork: '' })
  audios[1].paused = false
  expect(() => audios[1].dispatchEvent(new Event('playing'))).not.toThrow()
  expect(() => clearMediaSession()).not.toThrow()
})

it.each(['native', 'fatal HLS'])('clears a failed source on %s error and ignores its late events', async kind => {
  const browser = createChrome()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"offscreen-document-support":true}')))
  document.body.replaceChildren(Object.assign(document.createElement('div'), { id: 'custom-events' }))
  const { session } = installMediaSession()
  const audios = installAudio(audio => { audio.duration = 60 })
  let failHls: (() => void) | undefined
  class FakeHls {
    static Events = { MEDIA_ATTACHED: 'attached', ERROR: 'error' }
    on (event: string, listener: (event: string, data: { fatal: boolean }) => void) {
      if (event === 'error') failHls = () => { listener(event, { fatal: true }) }
    }

    loadSource = vi.fn()
    attachMedia = vi.fn()
    stopLoad = vi.fn()
    detachMedia = vi.fn()
    destroy = vi.fn()
  }
  vi.doMock('hls.js', () => ({ default: FakeHls }))
  try {
    const { startMediaSession } = await import('../../packages/offscreen/src/media-session')
    const { startListeningPlayerEvents } = await import('../../packages/offscreen/src/listeners/player-events')
    const { startListeningMessages } = await import('../../packages/offscreen/src/listeners/messages')
    startListeningPlayerEvents()
    startMediaSession()
    startListeningMessages()
    await browser.api.runtime.sendMessage({
      target: 'offscreen',
      type: 'play-track',
      playbackId: 'source',
      url: kind === 'native' ? 'https://audio.invalid/track.mp3' : 'https://audio.invalid/index.m3u8',
      volume: 0.5,
      metadata: { title: 'Song', artist: 'Artist', artwork: '' }
    })
    const audio = audios[1]
    if (kind === 'fatal HLS') {
      await vi.waitFor(() => { expect(failHls).toBeDefined() })
      await audio.play()
    }
    await vi.waitFor(() => { expect(session.playbackState).toBe('playing') })
    if (kind === 'native') {
      audio.error = { code: 3 } as MediaError
      audio.dispatchEvent(new Event('error'))
    } else failHls?.()
    expect(session.playbackState).toBe('none')
    expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
    audio.dispatchEvent(new Event('timeupdate'))
    expect(session.playbackState).toBe('none')
    expect(session.metadata).toBeNull()
    expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
    await vi.waitFor(() => { expect(browser.api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio-player-error', playbackId: 'source' })) })
  } finally {
    vi.doUnmock('hls.js')
  }
})
