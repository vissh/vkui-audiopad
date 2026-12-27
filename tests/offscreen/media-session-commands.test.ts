// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import type { JSONValue } from '../../packages/common/src/types'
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
  return { player, handlers, session, audio, audios, finishStartup, readiness }
}

it.each([true, false])('sends the larger Mix cover to Media Session with offscreen=%s', async offscreen => {
  const { player, session } = await setup(offscreen)
  const { converter } = await import('@vk-audiopad/common')
  const mix = converter.toTrackItemFromAPIResponse({
    response: [{
      owner_id: 1,
      id: 3,
      access_key: '',
      url: 'https://audio.invalid/mix.mp3',
      track_code: '',
      title: 'Mix',
      artist: 'Artist',
      duration: 30,
      thumb: { photo_68: 'https://img.invalid/small.jpg', photo_300: 'https://img.invalid/large.jpg' }
    }]
  })
  player.fetchMix.mockResolvedValue(mix)
  await player.playNewTrack(null, { ...playlist([], 'mix'), isVkMix: true })
  expect(player.state.activeTrack?.image).toBe('https://img.invalid/small.jpg')
  expect(session.metadata?.artwork).toEqual([{ src: 'https://img.invalid/large.jpg' }])
})

it.each([true, false])('keeps the 160 px legacy icon out of system metadata with offscreen=%s', async offscreen => {
  const { player, session } = await setup(offscreen)
  const image = 'https://img.invalid/a?size=160x160&crop=10,20'
  const artwork = 'https://img.invalid/a?size=300x300&crop=10,20'
  const { commonTypes, converter } = await import('@vk-audiopad/common')
  const tuple: JSONValue[] = []
  tuple[commonTypes.AudioTupleIndex.OWNER_ID] = '1'
  tuple[commonTypes.AudioTupleIndex.ID] = '2'
  tuple[commonTypes.AudioTupleIndex.HASHES] = 'a/b/c/d/e/f/g'
  tuple[commonTypes.AudioTupleIndex.COVER_URL] = `${artwork},${image}`
  player.fetchTrack.mockResolvedValue({ ...converter.toTrackItem(tuple), url: 'https://audio.invalid/track.mp3' })
  await player.playNewTrack('1_2', playlist(['1_1', '1_2']))
  expect(session.metadata?.artwork).toEqual([{ src: artwork }])
  expect(player.state.activeTrack?.image).toBe(image)
})

it.each([true, false])('uses the matching queued artwork when the refreshed track has only a small icon with offscreen=%s', async offscreen => {
  const { player, session } = await setup(offscreen)
  const image = 'https://img.invalid/a?size=68x68'
  const artwork = 'https://img.invalid/a?size=600x600'
  const queue = playlist(['1_1', '1_2'])
  queue.tracks[0].artwork = 'https://img.invalid/wrong'
  queue.tracks[1] = { ...queue.tracks[1], image, artwork }
  player.fetchTrack.mockResolvedValue({ ...track('1_2'), image })
  await player.playNewTrack('1_2', queue)
  expect(player.fetchTrack).toHaveBeenCalledTimes(1)
  expect(session.metadata?.artwork).toEqual([{ src: artwork }])
  expect(player.state.activeTrack?.image).toBe(image)
})

it.each([true, false])('preserves the 600 px catalog artwork when reload returns a 300 px version with offscreen=%s', async offscreen => {
  const { player, session } = await setup(offscreen)
  const queue = playlist(['1_2', '1_1'])
  const artwork = 'https://img.invalid/a?size=600x600'
  queue.tracks[0] = { ...queue.tracks[0], image: 'https://img.invalid/a?size=135x135', artwork }
  const image = 'https://img.invalid/a?size=160x160'
  player.fetchTrack.mockResolvedValue({ ...track('1_2'), image, artwork: 'https://img.invalid/a?size=300x300' })
  await player.playNewTrack('1_2', queue)
  expect(session.metadata?.artwork).toEqual([{ src: artwork }])
  expect(player.state.activeTrack?.image).toBe(image)
})

it.each(['https://img.invalid/old?size=600x600', 'https://img.invalid/a?size=1500x1500'])('keeps the refreshed artwork over an unrelated or oversized queued cover %s', async saved => {
  const { player, session } = await setup(true)
  const queue = playlist(['1_2'])
  queue.tracks[0].artwork = saved
  const artwork = 'https://img.invalid/a?size=300x300'
  player.fetchTrack.mockResolvedValue({ ...track('1_2'), image: 'https://img.invalid/a?size=160x160', artwork })
  await player.playNewTrack('1_2', queue)
  expect(session.metadata?.artwork).toEqual([{ src: artwork }])
})

it.each([true, false])('retains a single large queued image when VK refreshes only the icon with offscreen=%s', async offscreen => {
  const { player, session } = await setup(offscreen)
  const queue = playlist(['1_2'])
  queue.tracks[0].image = 'https://img.invalid/a?size=300x300'
  const image = 'https://img.invalid/a?size=68x68'
  player.fetchTrack.mockResolvedValue({ ...track('1_2'), image })
  await player.playNewTrack('1_2', queue)
  expect(session.metadata?.artwork).toEqual([{ src: queue.tracks[0].image }])
  expect(player.state.activeTrack?.image).toBe(image)
})

it.each([true, false])('keeps a fresh large singleton instead of a smaller queued pair with offscreen=%s', async offscreen => {
  const { player, session } = await setup(offscreen)
  const queue = playlist(['1_2'])
  queue.tracks[0].image = 'https://img.invalid/a?size=68x68'
  queue.tracks[0].artwork = 'https://img.invalid/a?size=300x300'
  const image = 'https://img.invalid/a?size=600x600'
  player.fetchTrack.mockResolvedValue({ ...track('1_2'), image })
  await player.playNewTrack('1_2', queue)
  expect(session.metadata?.artwork).toEqual([{ src: image }])
})

it.each([true, false])('publishes the larger saved radio image when the prior version stored the sizes in reverse with offscreen=%s', async offscreen => {
  const { player, session } = await setup(offscreen)
  const image = 'https://img.invalid/a?size=300x300'
  const artwork = 'https://img.invalid/a?size=160x160'
  const radio = { ...playlist(['1_2'], 'radio'), isRadio: true }
  radio.tracks[0] = { ...radio.tracks[0], image, artwork }
  await player.playNewTrack('1_2', radio)
  expect(session.metadata?.artwork).toEqual([{ src: image }])
  expect(player.fetchTrack).not.toHaveBeenCalled()
})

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

it.each(['pause', 'seekto', 'nexttrack'] as const)('keeps system %s working when Chrome document discovery stalls', async action => {
  const { player, handlers, session, audio } = await setup(true)
  const lookup = deferred<Array<{ documentUrl: string }>>()
  player.api.runtime.getContexts.mockReturnValueOnce(lookup.promise)
  player.fetchTrack.mockResolvedValue(null)
  handlers.get(action)?.({ action, seekTime: 17 })
  await vi.runAllTimersAsync()
  if (action === 'seekto') expect(audio.currentTime).toBe(17)
  else expect(audio.paused).toBe(true)
  if (action === 'nexttrack') {
    expect(session.metadata).toBeNull()
    expect(session.playbackState).toBe('none')
  }
  lookup.resolve([])
  await vi.advanceTimersByTimeAsync(0)
  expect(player.api.offscreen.createDocument).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it.each([true, false])('applies the latest slider seek to the selected track after its delayed launch, offscreen=%s', async offscreen => {
  const { player, audio, audios } = await setup(offscreen)
  const { commandClient, commonTypes } = await import('@vk-audiopad/common')
  const permission = deferred<boolean>()
  const lookup = deferred<Array<{ documentUrl: string }>>()
  if (offscreen) player.api.runtime.getContexts.mockReturnValueOnce(lookup.promise)
  else player.api.permissions.contains.mockReturnValueOnce(permission.promise)
  const next = player.nextTrack()
  await vi.advanceTimersByTimeAsync(350)
  expect(player.snapshot().activeTrack).toMatchObject({ id: '1_2' })
  const seek = (value: number) => commandClient.requestCommand({
    target: commonTypes.MessageTarget.SERVICE_WORKER,
    type: commonTypes.MessageType.CURRENT_TIME,
    value
  })
  const first = seek(12)
  const latest = seek(21)
  await vi.advanceTimersByTimeAsync(50)
  expect(audio.currentTime).toBe(0)
  lookup.resolve([{ documentUrl: 'offscreen.html' }])
  permission.resolve(true)
  await vi.advanceTimersByTimeAsync(100)
  await next
  expect(await first).toMatchObject({ ok: true })
  expect(await latest).toMatchObject({ ok: true })
  expect(audios.at(-1)?.src).toBe(track('1_2').url)
  expect(audios.at(-1)?.currentTime).toBe(21)
})

it.each(['seek', 'mute', 'mute during resume'])('resumes with the selected position and volume after a delayed Chrome lookup for %s', async change => {
  const { player, audio, handlers, readiness } = await setup(true)
  const { startListeningStorageEvents } = await import('../../packages/service-worker/src/listeners/storage')
  startListeningStorageEvents(readiness)
  audio.currentTime = 11
  audio.volume = 0.5
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(0)
  expect(audio.paused).toBe(true)
  const starts: number[][] = []
  audio.addEventListener('playing', () => { starts.push([audio.currentTime, audio.volume]) })
  const slowLookup = async () => {
    await new Promise(resolve => setTimeout(resolve, 800))
    return [{ documentUrl: 'offscreen.html' }]
  }
  const contexts = player.api.runtime.getContexts.mockClear().mockImplementationOnce(slowLookup)
  if (change === 'seek') handlers.get('seekto')?.({ action: 'seekto', seekTime: 21 })
  else if (change === 'mute') await player.api.storage.local.set({ volume: 0 })
  else handlers.get('play')?.({ action: 'play' })
  await vi.advanceTimersByTimeAsync(350)
  expect(contexts).toHaveBeenCalledOnce()
  if (change === 'mute during resume') {
    contexts.mockImplementationOnce(slowLookup)
    await player.api.storage.local.set({ volume: 0 })
  } else handlers.get('play')?.({ action: 'play' })
  await vi.advanceTimersByTimeAsync(1000)
  expect(starts).toEqual(change === 'seek' ? [[21, 0.5]] : [[11, 0]])
  expect(vi.getTimerCount()).toBe(0)
})

it('delivers a delayed Chrome pause before the following seek and saves its confirmed position', async () => {
  const { player, audio, handlers } = await setup(true)
  const { restorePlayback } = await import('../../packages/service-worker/src/playback-operation')
  const { startListeningPlayerEvents } = await import('../../packages/offscreen/src/listeners/player-events')
  restorePlayback('source-a')
  startListeningPlayerEvents()
  audio.currentTime = 11
  const lookup = deferred<Array<{ documentUrl: string }>>()
  player.api.runtime.getContexts.mockReturnValueOnce(lookup.promise)
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(350)
  handlers.get('seekto')?.({ action: 'seekto', seekTime: 21 })
  await vi.advanceTimersByTimeAsync(450)
  expect(audio.currentTime).toBe(11)
  lookup.resolve([{ documentUrl: 'offscreen.html' }])
  await vi.advanceTimersByTimeAsync(0)
  expect(audio.paused).toBe(true)
  expect(audio.currentTime).toBe(21)
  audio.dispatchEvent(new Event('seeked'))
  await vi.advanceTimersByTimeAsync(0)
  expect(player.snapshot()).toMatchObject({ currentTime: 21, playbackRequested: false, played: false })
})

it.each([true, false].flatMap(offscreen => ['lost', 'delayed'].map(reply => ({ offscreen, reply }))))('keeps a paused source seekable after a $reply PLAY_TRACK reply with offscreen=$offscreen', async ({ offscreen, reply }) => {
  const { player, handlers, audios, session } = await setup(offscreen)
  const { commandClient, commonTypes } = await import('@vk-audiopad/common')
  const { startListeningPlayerEvents } = await import('../../packages/offscreen/src/listeners/player-events')
  const send = commandClient.requestCommand
  const release = deferred<void>()
  vi.spyOn(commandClient, 'requestCommand').mockImplementation(async (command, ...args) => {
    const result = await send(command, ...args)
    if (command.type !== commonTypes.MessageType.PLAY_TRACK) return result
    if (reply === 'lost') return commandClient.failedReply(result.requestId)
    await release.promise
    return result
  })
  const next = player.nextTrack()
  await vi.advanceTimersByTimeAsync(10)
  const audio = audios.at(-1)!
  expect(audio.src).toBe(track('1_2').url)
  expect(audio.paused).toBe(false)
  startListeningPlayerEvents()
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(10)
  release.resolve()
  await vi.advanceTimersByTimeAsync(10)
  await next
  expect(audio.paused).toBe(true)
  const seek = await send({
    target: commonTypes.MessageTarget.SERVICE_WORKER,
    type: commonTypes.MessageType.CURRENT_TIME,
    value: 21
  }, !offscreen)
  expect(seek).toMatchObject({ ok: true })
  expect(audio.currentTime).toBe(21)
  audio.dispatchEvent(new Event('seeked'))
  await vi.advanceTimersByTimeAsync(0)
  expect(session.setPositionState).toHaveBeenLastCalledWith(expect.objectContaining({ position: 21 }))
  expect(player.snapshot()).toMatchObject({ currentTime: 21, played: false })
  handlers.get('play')?.({ action: 'play' })
  await vi.advanceTimersByTimeAsync(10)
  expect(audios.at(-1)).toBe(audio)
  expect(audio.paused).toBe(false)
  expect(audio.currentTime).toBe(21)
  expect(player.fetchTrack).toHaveBeenCalledOnce()
})

it('ignores seeks after an undelivered launch and retries the selection on explicit play', async () => {
  const { player, audio, audios, handlers } = await setup(true)
  const { commandClient, commonTypes } = await import('@vk-audiopad/common')
  const { runtime } = player.api
  const send = runtime.sendMessage.getMockImplementation()!
  let rejected = false
  runtime.sendMessage.mockImplementation(async input => {
    if (!rejected && typeof input === 'object' && input != null && 'type' in input && input.type === commonTypes.MessageType.PLAY_TRACK) {
      rejected = true
      throw new Error('Receiver unavailable')
    }
    return await send(input)
  })
  const next = player.nextTrack()
  await vi.advanceTimersByTimeAsync(10)
  expect(rejected).toBe(true)
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(10)
  await next
  const seek = await commandClient.requestCommand({
    target: commonTypes.MessageTarget.SERVICE_WORKER,
    type: commonTypes.MessageType.CURRENT_TIME,
    value: 21
  })
  expect(seek).toMatchObject({ ok: true })
  expect(audio.currentTime).toBe(0)
  expect(runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'change-current-time' }))
  handlers.get('play')?.({ action: 'play' })
  await vi.advanceTimersByTimeAsync(10)
  expect(audios.at(-1)?.src).toBe(track('1_2').url)
  expect(audios.at(-1)?.paused).toBe(false)
})

it('resumes the paused selection without restarting it when the Chrome launch reply never arrives', async () => {
  const { player, handlers, audios } = await setup(true)
  const { runtime } = player.api
  const send = runtime.sendMessage.getMockImplementation()!
  const lost = deferred<void>()
  runtime.sendMessage.mockImplementation(async input => {
    const result = await send(input)
    if (typeof input === 'object' && input != null && 'type' in input && input.type === 'play-track') await lost.promise
    return result
  })
  const next = player.nextTrack()
  await vi.advanceTimersByTimeAsync(10)
  const audio = audios.at(-1)!
  expect(audio.src).toBe(track('1_2').url)
  handlers.get('pause')?.({ action: 'pause' })
  await vi.advanceTimersByTimeAsync(10)
  handlers.get('seekto')?.({ action: 'seekto', seekTime: 21 })
  await vi.advanceTimersByTimeAsync(10)
  handlers.get('play')?.({ action: 'play' })
  await vi.advanceTimersByTimeAsync(2100)
  expect(player.fetchTrack).toHaveBeenCalledOnce()
  expect(audios.at(-1)).toBe(audio)
  expect(audio.currentTime).toBe(21)
  expect(audio.paused).toBe(false)
  lost.resolve()
  await next
  await vi.advanceTimersByTimeAsync(0)
  expect(vi.getTimerCount()).toBe(0)
})
