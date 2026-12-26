// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { clearPlaybackMocks, playbackHarness, playlist, track } from '../helpers/playback'
import { installAudio } from '../helpers/audio'
import { installMediaSession } from '../helpers/media-session'

afterEach(clearPlaybackMocks)

it.each([
  { offscreen: true, logout: false },
  { offscreen: false, logout: false },
  { offscreen: true, logout: true },
  { offscreen: false, logout: true }
])('retires existing media on session change with offscreen=$offscreen logout=$logout', async ({ offscreen, logout }) => {
  const page = await playbackHarness({ userId: '1', sessionEpoch: 'one', playbackId: logout ? null : 'media', activeTrack: track('1_1'), currentPlaylist: playlist(['1_1']), audiosIds: [['1_1', '']], played: true }, { realState: true })
  page.api.runtime.getContexts.mockResolvedValue([{ documentUrl: 'offscreen.html' }])
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/environment.json')) return new Response(JSON.stringify({ 'offscreen-document-support': offscreen }))
    if (url.startsWith('https://login.vk.ru/')) return new Response(JSON.stringify({ type: 'okay', data: { user_id: '2', access_token: 'synthetic-only', expires: Number.MAX_SAFE_INTEGER, logout_hash: '' } }))
    if (url.startsWith('https://api.vk.ru/method/account.getProfileNavigationInfo')) return new Response(logout ? '{"error":{"error_code":5}}' : '{"response":{}}')
    throw new Error('Unexpected test URL')
  }))
  document.body.replaceChildren(Object.assign(document.createElement('div'), { id: 'custom-events' }))
  installAudio()
  const { replaceAudio } = await import('../../packages/offscreen/src/audio-element')
  const { session } = installMediaSession()
  const { startMediaSession, setMediaSessionMetadata } = await import('../../packages/offscreen/src/media-session')
  startMediaSession()
  const audio = replaceAudio('media')
  Object.assign(audio, { paused: false, src: 'https://audio.invalid/source.mp3', currentTime: 30, duration: 60 })
  setMediaSessionMetadata({ title: 'Old account', artist: 'Artist', artwork: '' })
  audio.dispatchEvent(new Event('playing'))
  expect(session.metadata?.title).toBe('Old account')
  expect(session.playbackState).toBe('playing')
  const { startListeningMessages } = await import('../../packages/offscreen/src/listeners/messages')
  startListeningMessages()
  const { loadState } = await import('../../packages/service-worker/src/state')
  await loadState()
  const { startSessionService } = await import('../../packages/service-worker/src/session')
  startSessionService(offscreen)
  const { sessionClient } = await import('@vk-audiopad/common')
  const result = await sessionClient.requestSession({ kind: 'verify' })
  expect(result.identity.userId).toBe(logout ? '' : '2')
  expect(audio.paused).toBe(true)
  audio.dispatchEvent(new Event('timeupdate'))
  expect(session.metadata).toBeNull()
  expect(session.playbackState).toBe('none')
  expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
  expect(audio.src).toBe('')
  expect(page.snapshot().userId).toBe(logout ? undefined : '2')
  expect(page.snapshot()).not.toHaveProperty('currentPlaylist')
  expect(page.api.offscreen.createDocument).not.toHaveBeenCalled()
})
