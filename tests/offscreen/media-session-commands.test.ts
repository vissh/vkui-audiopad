// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { installAudio } from '../helpers/audio'
import { deferred } from '../helpers/deferred'
import { installMediaSession } from '../helpers/media-session'
import { clearPlaybackMocks, playbackHarness, playlist, track } from '../helpers/playback'

afterEach(clearPlaybackMocks)

const setup = async (offscreen: boolean, ready = true) => {
  vi.useFakeTimers()
  document.body.replaceChildren(Object.assign(document.createElement('div'), { id: 'custom-events' }))
  const player = await playbackHarness({
    userId: '1',
    sessionEpoch: 'one',
    activeTrack: track('1_1'),
    currentPlaylist: playlist(['1_1', '1_2']),
    audiosIds: [['1_1', ''], ['1_2', '']],
    playbackId: 'source-a',
    played: true,
    playbackRequested: true
  }, { realTransport: true })
  player.api.runtime.getContexts.mockResolvedValue([{ documentUrl: 'offscreen.html' }])
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ 'offscreen-document-support': offscreen }))))
  const audios = installAudio(audio => { audio.duration = 120 })
  const { session, handlers } = installMediaSession()
  const { startMediaSession, setMediaSessionMetadata } = await import('../../packages/offscreen/src/media-session')
  const { replaceAudio } = await import('../../packages/offscreen/src/audio-element')
  startMediaSession()
  const audio = replaceAudio('source-a')
  audio.src = track('1_1').url
  setMediaSessionMetadata({ title: '1_1', artist: 'Artist', artwork: '' })
  await audio.play()

  const documentListener = await import('../../packages/offscreen/src/listeners/messages')
  documentListener.startListeningMessages()
  const { createReadiness } = await import('../../packages/service-worker/src/readiness')
  const gate = deferred<void>()
  const readiness = createReadiness(async acceptMedia => { await gate.promise; acceptMedia() })
  const worker = await import('../../packages/service-worker/src/listeners/messages')
  await worker.startListeningMessages(readiness, offscreen)
  const starting = readiness.start()
  const finishStartup = async () => {
    gate.resolve()
    await starting
  }
  if (ready) await finishStartup()
  return { player, handlers, session, audio, audios, finishStartup }
}

it.each([true, false])('seeks the current source through the worker with offscreen=%s', async offscreen => {
  const { player, handlers, audio } = await setup(offscreen)
  handlers.get('seekto')?.({ action: 'seekto', seekTime: 12.5 })
  await vi.advanceTimersByTimeAsync(0)
  expect(audio.currentTime).toBe(12.5)
  if (offscreen) expect(player.api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'change-current-time', value: 12.5, playbackId: 'source-a' }))
  else expect(player.api.runtime.sendMessage).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it.each([true, false])('ignores a stale seek delivered directly to the audio owner with offscreen=%s', async offscreen => {
  const { audio } = await setup(offscreen)
  const { commandClient, commonTypes } = await import('@vk-audiopad/common')
  audio.currentTime = 7
  const reply = await commandClient.requestCommand({
    target: commonTypes.MessageTarget.OFFSCREEN,
    type: commonTypes.MessageType.CHANGE_CURRENT_TIME,
    playbackId: 'old-source',
    value: 42
  }, !offscreen)
  expect(reply.ok).toBe(true)
  expect(audio.currentTime).toBe(7)
})

it.each([true, false])('drops a queued pause after session retirement with offscreen=%s', async offscreen => {
  const { player, handlers, audio, finishStartup } = await setup(offscreen, false)
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(0)
  await player.api.storage.local.set({ sessionEpoch: 'two' })
  await finishStartup()
  await vi.advanceTimersByTimeAsync(0)
  expect(audio.paused).toBe(false)
  expect(player.snapshot()).toMatchObject({ played: true, playbackRequested: true, sessionEpoch: 'two' })
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(0)
  expect(audio.paused).toBe(true)
  expect(player.snapshot()).toMatchObject({ played: false, playbackRequested: false })
  expect(vi.getTimerCount()).toBe(0)
})

it('discards a seek for the old source while the next track waits for the permission check', async () => {
  const { player, handlers, session, audios } = await setup(true)
  const permission = deferred<boolean>()
  player.api.permissions.contains.mockReturnValueOnce(permission.promise)
  const next = player.nextTrack()
  await vi.advanceTimersByTimeAsync(0)
  expect(player.api.permissions.contains).toHaveBeenCalledOnce()
  expect(session.metadata?.title).toBe('1_1')
  handlers.get('seekto')?.({ action: 'seekto', seekTime: 42 })
  await vi.advanceTimersByTimeAsync(0)
  expect(player.api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'current-time', value: 42 }))
  permission.resolve(true)
  await next
  await vi.advanceTimersByTimeAsync(0)
  expect(session.metadata?.title).toBe('1_2')
  expect(audios.at(-1)?.currentTime).toBe(0)
})

it.each([true, false])('changes tracks and resumes the same audio through system controls with offscreen=%s', async offscreen => {
  const { handlers, session, audios } = await setup(offscreen)
  handlers.get('nexttrack')?.({ action: 'nexttrack' })
  await vi.advanceTimersByTimeAsync(0)
  expect(session.metadata?.title).toBe('1_2')
  const second = audios.at(-1)!
  second.currentTime = 12
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(0)
  expect(session.playbackState).toBe('paused')
  expect(session.metadata?.title).toBe('1_2')
  handlers.get('play')?.({ action: 'play' })
  await vi.advanceTimersByTimeAsync(0)
  expect(session.playbackState).toBe('playing')
  expect(audios.at(-1)).toBe(second)
  expect(second.currentTime).toBe(12)
  handlers.get('previoustrack')?.({ action: 'previoustrack' })
  await vi.advanceTimersByTimeAsync(0)
  expect(session.metadata?.title).toBe('1_1')
  expect(second.paused).toBe(true)
  await vi.advanceTimersByTimeAsync(10) // Flush the deferred listening reports.
  expect(vi.getTimerCount()).toBe(0)
})

it.each([true, false])('saves the observed paused seek without reviving playback with offscreen=%s', async offscreen => {
  const { player, handlers, session, audio } = await setup(offscreen)
  const { restorePlayback } = await import('../../packages/service-worker/src/playback-operation')
  const { startListeningPlayerEvents } = await import('../../packages/offscreen/src/listeners/player-events')
  restorePlayback('source-a')
  startListeningPlayerEvents()
  audio.currentTime = 12
  audio.dispatchEvent(new Event('timeupdate'))
  await vi.advanceTimersByTimeAsync(0)
  expect(player.snapshot().currentTime).toBe(12)
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(0)
  handlers.get('seekto')?.({ action: 'seekto', seekTime: 42 })
  await vi.advanceTimersByTimeAsync(0)
  expect(audio.paused).toBe(true)
  expect(audio.currentTime).toBe(42)
  audio.currentTime = 41.75
  audio.dispatchEvent(new Event('timeupdate'))
  audio.dispatchEvent(new Event('seeked'))
  await vi.advanceTimersByTimeAsync(0)
  expect(session.setPositionState).toHaveBeenLastCalledWith(expect.objectContaining({ position: 41.75 }))
  expect(player.snapshot()).toMatchObject({ currentTime: 41, playbackRequested: false, played: false })
  expect(audio.play).toHaveBeenCalledOnce()
  const { commonTypes } = await import('@vk-audiopad/common')
  await player.api.runtime.sendMessage({
    target: commonTypes.MessageTarget.SERVICE_WORKER,
    type: commonTypes.MessageType.AUDIO_PLAYER_TIMEUPDATED,
    paused: true,
    seeked: true,
    playbackId: 'old-source',
    currentTime: 87,
    duration: 120
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(player.snapshot().currentTime).toBe(41)
})

it.each([true, false])('retires the old source when the next track cannot be resolved with offscreen=%s', async offscreen => {
  const { player, handlers, session, audio } = await setup(offscreen)
  player.fetchTrack.mockResolvedValue(null)
  handlers.get('nexttrack')?.({ action: 'nexttrack' })
  await vi.runAllTimersAsync()
  expect(player.snapshot()).toMatchObject({ playbackError: expect.any(String), playbackId: null, played: false })
  expect(audio.paused).toBe(true)
  expect(audio.src).toBe('')
  expect(session.metadata).toBeNull()
  expect(session.playbackState).toBe('none')
  expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
  const attempts = player.fetchTrack.mock.calls.length
  handlers.get('play')?.({ action: 'play' })
  await vi.advanceTimersByTimeAsync(0)
  expect(player.fetchTrack).toHaveBeenCalledTimes(attempts)
})

const delayFailedSkipReset = async () => {
  const { player, handlers, session, audio } = await setup(true)
  const contexts = deferred<Array<{ documentUrl: string }>>()
  player.api.runtime.getContexts.mockReturnValueOnce(contexts.promise)
  player.fetchTrack.mockResolvedValue(null)
  handlers.get('nexttrack')?.({ action: 'nexttrack' })
  await vi.advanceTimersByTimeAsync(3000) // Two tracks, three resolution attempts each at 500 ms.
  expect(player.api.runtime.getContexts).toHaveBeenCalledOnce()
  expect(player.snapshot().playbackId).toBeNull()
  expect(audio.paused).toBe(false)
  return { player, handlers, contexts, audio, session }
}

it('finishes a terminal reset when a system pause arrives during the document lookup', async () => {
  const { player, handlers, contexts, audio, session } = await delayFailedSkipReset()
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(0)
  contexts.resolve([{ documentUrl: 'offscreen.html' }])
  await vi.runAllTimersAsync()
  expect(player.snapshot()).toMatchObject({ playbackId: null, playbackRequested: false, played: false, playbackError: expect.any(String) })
  expect(audio.paused).toBe(true)
  expect(audio.src).toBe('')
  expect(session.metadata).toBeNull()
  expect(session.playbackState).toBe('none')
})

it('retires the old source when a second failed skip supersedes the first reset', async () => {
  const { player, handlers, contexts, audio, session } = await delayFailedSkipReset()
  handlers.get('nexttrack')?.({ action: 'nexttrack' })
  await vi.advanceTimersByTimeAsync(0)
  expect(player.snapshot().playbackRequested).toBe(true)
  contexts.resolve([{ documentUrl: 'offscreen.html' }])
  await vi.advanceTimersByTimeAsync(0)
  expect(audio.paused).toBe(false)
  await vi.runAllTimersAsync()
  expect(player.fetchTrack).toHaveBeenCalledTimes(12)
  expect(player.snapshot()).toMatchObject({ playbackError: expect.any(String), playbackId: null, played: false, playbackRequested: false })
  expect(audio.paused).toBe(true)
  expect(audio.src).toBe('')
  expect(session.metadata).toBeNull()
  expect(session.playbackState).toBe('none')
})
