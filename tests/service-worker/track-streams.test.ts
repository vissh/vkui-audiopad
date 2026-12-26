import { commonTypes } from '@vk-audiopad/common'
import { afterEach, expect, it, vi } from 'vitest'
import { clearPlaybackMocks, playbackHarness, playlist } from '../helpers/playback'
import { fetchTrackInfo } from '../../packages/service-worker/src/fetchers/track-info'

afterEach(clearPlaybackMocks)

const primary = 'https://audio.invalid/legacy.mp3'
const alternate = 'https://vd1.okcdn.ru/stream'
const backup = 'https://vd2.okcdn.ru/stream'
const streams = JSON.stringify({
  audio_streams: [
    { type: 'aac', url: 'https://vd1.okcdn.ru/aac' },
    { type: 'mp3', url: alternate, fallback_url: backup }
  ]
})

const response = (id: number, extra: unknown) => {
  const row: unknown[] = []
  row[commonTypes.AudioTupleIndex.OWNER_ID] = 1
  row[commonTypes.AudioTupleIndex.ID] = id
  row[commonTypes.AudioTupleIndex.URL] = primary
  row[commonTypes.AudioTupleIndex.TITLE] = 'Track ' + id
  row[commonTypes.AudioTupleIndex.HASHES] = 'a/b/c/d/e/f/g'
  row[commonTypes.AudioTupleIndex.EXTRA] = extra
  return Response.json({ payload: [0, [[row]]] })
}

const setup = async (extra: unknown = streams) => {
  vi.useFakeTimers()
  const player = await playbackHarness()
  player.fetchTrack.mockImplementation(fetchTrackInfo)
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe('https://vk.ru/al_audio.php?act=reload_audios')
    const id = (init.body as FormData).get('audio_ids') === '1_2_' ? 2 : 1
    return response(id, extra)
  })
  vi.stubGlobal('fetch', fetch)
  const { onError } = await import('../../packages/service-worker/src/actions/on-audio-error')
  const failMedia = async () => {
    const pending = onError(player.state.playbackId!)
    await vi.runAllTimersAsync()
    await pending
  }
  const start = () => player.playNewTrack('1_1', playlist(['1_1', '1_2']))
  const urls = () => player.play.mock.calls.map(call => call[0])
  return { player, fetch, failMedia, start, urls }
}

it('tries both direct MP3 streams for the same failed track within its three attempts', async () => {
  const { player, fetch, failMedia, start, urls } = await setup()
  await start()
  expect(urls()).toEqual([primary])
  expect(fetch).toHaveBeenCalledOnce()
  await failMedia()
  await failMedia()
  expect(urls()).toEqual([primary, alternate, backup])
  expect(player.state.activeTrack?.id).toBe('1_1')
  expect(new Set(player.play.mock.calls.map(call => call[2])).size).toBe(3)
  await failMedia()
  expect(player.state.activeTrack?.id).toBe('1_2')
  expect(urls()).toEqual([primary, alternate, backup, primary])
  expect(fetch).toHaveBeenCalledTimes(4)
})

it('keeps the first MP3 alternative available after an unrelated delivery failure', async () => {
  const { player, failMedia, start, urls } = await setup()
  player.play.mockResolvedValueOnce(false)
  const pending = start()
  await vi.runAllTimersAsync()
  await pending
  await failMedia()
  expect(urls()).toEqual([primary, primary, alternate])
})

it('only uses the requested recording and reads fresh alternatives on each retry', async () => {
  const { fetch, start, failMedia, urls } = await setup()
  await start()
  fetch.mockResolvedValueOnce(response(1, { audio_streams: [{ type: 'mp3', fallback_url: backup }] }))
  await failMedia()
  expect(urls()).toEqual([primary, backup])
  fetch.mockResolvedValueOnce(response(2, streams))
  expect(await fetchTrackInfo('1', '1_1', '', undefined, 1)).toBeNull()
})

it.each([
  'broken JSON',
  JSON.stringify({ audio_streams: [null, { type: 'hls_ts', url: alternate }] }),
  JSON.stringify({ audio_streams: [{ type: 'mp3', url: 'http://vd1.okcdn.ru/file', fallback_url: 'https://okcdn.ru.invalid/file' }] })
])('keeps normal retries when the extra streams are unusable (%s)', async extra => {
  const { start, failMedia, urls } = await setup(extra)
  await start()
  await failMedia()
  expect(urls()).toEqual([primary, primary])
})
