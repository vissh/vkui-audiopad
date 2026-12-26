import { expect, it, vi } from 'vitest'
import { createChrome } from '../helpers/chrome'
import { answerPlayerCommands, answerSnapshots } from '../helpers/offscreen'
import { track } from '../helpers/playback'

it('forwards active track metadata with PLAY_TRACK', async () => {
  const browser = createChrome()
  answerPlayerCommands(browser)
  answerSnapshots(browser)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"offscreen-document-support":true}')))
  const current = { ...track('1_1'), title: 'Song', artist: 'Artist', image: 'https://img.example/cover.jpg' }
  const state = { activeTrack: current }
  vi.doMock('../../packages/service-worker/src/state', () => ({ applicationState: state }))
  const { playTrack } = await import('../../packages/service-worker/src/offscreen/play-track')
  await playTrack('https://audio.invalid/source.mp3', 0.5, 'source', () => true)
  expect(browser.api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
    type: 'play-track',
    playbackId: 'source',
    metadata: { title: 'Song', artist: 'Artist', artwork: 'https://img.example/cover.jpg' }
  }))
})

it('forwards empty metadata when no track is available', async () => {
  const browser = createChrome()
  answerPlayerCommands(browser)
  answerSnapshots(browser)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"offscreen-document-support":true}')))
  vi.doMock('../../packages/service-worker/src/state', () => ({ applicationState: { activeTrack: null } }))
  const { playTrack } = await import('../../packages/service-worker/src/offscreen/play-track')
  await playTrack('https://audio.invalid/source.mp3', 0.5, 'source', () => true)
  expect(browser.api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
    type: 'play-track',
    metadata: { title: '', artist: '', artwork: '' }
  }))
})
