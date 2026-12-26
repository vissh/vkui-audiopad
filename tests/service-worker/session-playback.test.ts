// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { clearPlaybackMocks, playbackHarness, playlist, track } from '../helpers/playback'
import { deferred } from '../helpers/deferred'
import { installAudio } from '../helpers/audio'
import { installMediaSession } from '../helpers/media-session'

afterEach(clearPlaybackMocks)

interface SessionSetup {
  offscreen: boolean
  logout: boolean
  delayed?: boolean
  playbackId: string | null
}

const setup = async ({ offscreen, logout, delayed = false, playbackId }: SessionSetup) => {
  vi.useFakeTimers()
  const page = await playbackHarness({ userId: '1', sessionEpoch: 'one', playbackId, activeTrack: track('1_1'), currentPlaylist: playlist(['1_1', '1_2']), audiosIds: [['1_1', ''], ['1_2', '']], played: true }, { realState: true, realTransport: true })
  page.api.runtime.getContexts.mockResolvedValue([{ documentUrl: 'offscreen.html' }])
  const broadcasts: Array<string | null> = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://api.vk.ru/method/audio.setBroadcast')) {
      broadcasts.push((init?.body as URLSearchParams).get('audio'))
      return new Response('{"response":1}')
    }
    if (url.endsWith('/environment.json')) return new Response(JSON.stringify({ 'offscreen-document-support': offscreen }))
    if (url.startsWith('https://login.vk.ru/')) return new Response(JSON.stringify({ type: 'okay', data: { user_id: '2', access_token: 'synthetic-only', expires: Number.MAX_SAFE_INTEGER, logout_hash: '' } }))
    if (url.startsWith('https://api.vk.ru/method/account.getProfileNavigationInfo')) return new Response(logout ? '{"error":{"error_code":5}}' : '{"response":{}}')
    throw new Error('Unexpected test URL')
  }))
  document.body.replaceChildren(Object.assign(document.createElement('div'), { id: 'custom-events' }))
  installAudio()
  const { replaceAudio } = await import('../../packages/offscreen/src/audio-element')
  const { session, handlers } = installMediaSession()
  const { startMediaSession, setMediaSessionMetadata } = await import('../../packages/offscreen/src/media-session')
  startMediaSession()
  const audio = replaceAudio('media')
  Object.assign(audio, { paused: false, src: 'https://audio.invalid/source.mp3', currentTime: 30, duration: 60 })
  setMediaSessionMetadata({ title: 'Old account', artist: 'Artist', artwork: '' })
  audio.dispatchEvent(new Event('playing'))
  expect(session.metadata?.title).toBe('Old account')
  expect(session.playbackState).toBe('playing')
  const { startListeningMessages } = await import('../../packages/offscreen/src/listeners/messages')
  if (!delayed) startListeningMessages()
  const { loadState } = await import('../../packages/service-worker/src/state')
  await loadState()
  const { startSessionService } = await import('../../packages/service-worker/src/session')
  startSessionService(offscreen)
  const { sessionClient } = await import('@vk-audiopad/common')
  return { page, audio, session, handlers, sessionClient, startListeningMessages, broadcasts }
}

const delaySnapshots = async () => {
  const { commonTypes } = await import('@vk-audiopad/common')
  const transport = await import('../../packages/offscreen/src/send-message')
  const send = transport.sendMessage
  const snapshots = vi.fn()
  vi.spyOn(transport, 'sendMessage').mockImplementation(async message => {
    if (message.type === commonTypes.MessageType.PLAYER_SNAPSHOT) {
      snapshots()
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    await send(message)
  })
  return snapshots
}

it.each([
  { offscreen: true, logout: false, delayed: false },
  { offscreen: false, logout: false, delayed: false },
  { offscreen: true, logout: true, delayed: false },
  { offscreen: false, logout: true, delayed: false },
  { offscreen: true, logout: false, delayed: true },
  { offscreen: false, logout: false, delayed: true }
])('retires existing media on session change with offscreen=$offscreen logout=$logout delayed=$delayed', async ({ offscreen, logout, delayed }) => {
  const { page, audio, session, sessionClient, startListeningMessages } = await setup({ offscreen, logout, delayed, playbackId: logout || delayed ? null : 'media' })
  const verifying = sessionClient.requestSession({ kind: 'verify' }).catch((error: unknown) => error)
  if (delayed) {
    await vi.advanceTimersByTimeAsync(100)
    expect(page.snapshot().userId).toBe('1')
    expect(audio.paused).toBe(false)
    startListeningMessages()
    await vi.advanceTimersByTimeAsync(50)
  }
  expect(await verifying).toMatchObject({ identity: { userId: logout ? '' : '2' } })
  expect(audio.load).toHaveBeenCalledOnce()
  expect(audio.paused).toBe(true)
  audio.dispatchEvent(new Event('timeupdate'))
  expect(session.metadata).toBeNull()
  expect(session.playbackState).toBe('none')
  expect(session.setPositionState.mock.calls.at(-1)).toEqual([])
  expect(audio.src).toBe('')
  expect(audio.readyState).toBe(0)
  expect(audio.duration).toBeNaN()
  expect(page.snapshot().userId).toBe(logout ? undefined : '2')
  expect(page.snapshot()).not.toHaveProperty('currentPlaylist')
  expect(page.api.offscreen.createDocument).not.toHaveBeenCalled()
})

it.each([
  { offscreen: true, logout: true },
  { offscreen: true, logout: false },
  { offscreen: false, logout: true },
  { offscreen: false, logout: false }
])('does not restore a retired account from a pending snapshot, offscreen=$offscreen logout=$logout', async ({ offscreen, logout }) => {
  const { page, sessionClient, audio, session } = await setup({ offscreen, logout, playbackId: 'media' })
  const { initializePlayback } = await import('../../packages/service-worker/src/initialize')
  const { getRequestedPlayback, getPlaybackOperation } = await import('../../packages/service-worker/src/playback-operation')
  const snapshots = await delaySnapshots()
  const starting = initializePlayback(offscreen, () => {})
  await vi.advanceTimersByTimeAsync(5)
  expect(snapshots).toHaveBeenCalledOnce()
  const verifying = sessionClient.requestSession({ kind: 'verify' })
  await vi.advanceTimersByTimeAsync(20)
  await Promise.all([starting, verifying])
  expect(page.snapshot().userId).toBe(logout ? undefined : '2')
  expect(audio.paused).toBe(true)
  expect(session.metadata).toBeNull()
  expect(page.snapshot()).toMatchObject({ playbackInitialization: 'ready' })
  for (const key of ['playbackId', 'activeTrack', 'played', 'playbackRequested', 'currentTime', 'duration']) {
    expect(page.snapshot()).not.toHaveProperty(key)
  }
  expect(getRequestedPlayback()).toBe(false)
  expect(getPlaybackOperation()).toBeNull()
})

const startupGate = async (offscreen: boolean) => {
  const { initializePlayback } = await import('../../packages/service-worker/src/initialize')
  const { createReadiness } = await import('../../packages/service-worker/src/readiness')
  const { startListeningMessages } = await import('../../packages/service-worker/src/listeners/messages')
  const { startListeningPlayerEvents } = await import('../../packages/offscreen/src/listeners/player-events')
  const { startListeningCommandEvents } = await import('../../packages/service-worker/src/listeners/command')
  const gate = createReadiness(acceptMedia => initializePlayback(offscreen, acceptMedia))
  startListeningCommandEvents(gate)
  await startListeningMessages(gate, offscreen)
  startListeningPlayerEvents()
  return gate
}

it.each([true, false].flatMap(offscreen => ['media', 'other', null].map(playbackId => ({ offscreen, playbackId }))))('reconciles audio after a cancelled account change with offscreen=$offscreen playbackId=$playbackId', async ({ offscreen, playbackId }) => {
  const { page, audio, handlers, session, sessionClient } = await setup({ offscreen, logout: false, playbackId })
  const { setAudioPlaybackRequested } = await import('../../packages/offscreen/src/audio-element')
  const { getRequestedPlayback } = await import('../../packages/service-worker/src/playback-operation')
  if (playbackId === 'media') {
    setAudioPlaybackRequested(false)
    audio.pause()
  }
  const gate = await startupGate(offscreen)
  const snapshots = await delaySnapshots()
  const starting = gate.start()
  await vi.advanceTimersByTimeAsync(5)
  const controller = new AbortController()
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(2)
  expect(snapshots).toHaveBeenCalledTimes(2)
  controller.abort()
  await vi.advanceTimersByTimeAsync(5)
  // A delayed event between the discarded snapshot and the fresh reply must not override it.
  if (playbackId === 'media') audio.dispatchEvent(new Event('seeked'))
  audio.currentTime = 32
  await vi.advanceTimersByTimeAsync(100)
  expect(await verifying).toMatchObject({ name: 'AbortError' })
  expect(await starting).toBe(true)
  expect(page.snapshot()).toMatchObject({ userId: '1', sessionEpoch: 'one', playbackInitialization: 'ready' })
  if (playbackId === 'media') {
    expect(page.snapshot().currentTime).toBe(32)
    handlers.get('seekto')?.({ action: 'seekto', seekTime: 21 })
    await vi.advanceTimersByTimeAsync(20)
    expect(audio.currentTime).toBe(21)
    audio.dispatchEvent(new Event('error'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(page.fetchTrack).not.toHaveBeenCalled()
    expect(page.snapshot().playbackId).toBe('media')
  } else {
    expect(audio.src).toBe('')
    expect(page.snapshot().playbackId).toBeNull()
  }
  expect(session.metadata).toBeNull()
  expect(audio.paused).toBe(true)
  expect(getRequestedPlayback()).toBe(false)
  expect(page.snapshot()).toMatchObject({ played: false, playbackRequested: false })
})

it.each([true, false].flatMap(offscreen => [true, false].map(ready => ({ offscreen, ready }))))('does not resurrect a source when verification is cancelled after reset with offscreen=$offscreen ready=$ready', async ({ offscreen, ready }) => {
  const { page, audio, sessionClient, session } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const { initializePlayback } = await import('../../packages/service-worker/src/initialize')
  const { getPlaybackOperation, getRequestedPlayback } = await import('../../packages/service-worker/src/playback-operation')
  const controller = new AbortController()
  audio.addEventListener('pause', () => { controller.abort() }, { once: true })
  await delaySnapshots()
  const starting = initializePlayback(offscreen, () => {})
  await vi.advanceTimersByTimeAsync(ready ? 15 : 5)
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(100)
  expect(await verifying).toMatchObject({ name: 'AbortError' })
  await starting
  expect(page.snapshot()).toMatchObject({ userId: '1', sessionEpoch: 'one', playbackInitialization: 'ready', playbackId: null, played: false, playbackRequested: false })
  expect(page.snapshot().currentPlaylist).toMatchObject({ id: 'playlist' })
  expect(audio.src).toBe('')
  expect(session.metadata).toBeNull()
  expect(getPlaybackOperation()).toBeNull()
  expect(getRequestedPlayback()).toBe(false)
})

it.each([true, false].flatMap(offscreen => ['next', 'pause'].map(action => ({ offscreen, action }))))('retires $action received during the account reset with offscreen=$offscreen', async ({ offscreen, action }) => {
  const { page, sessionClient } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const { getRequestedPlayback, getPlaybackOperation } = await import('../../packages/service-worker/src/playback-operation')
  const { onPlayed } = await import('../../packages/service-worker/src/actions/play-or-pause')
  const snapshots = await delaySnapshots()
  const verifying = sessionClient.requestSession({ kind: 'verify' })
  await vi.advanceTimersByTimeAsync(5)
  expect(snapshots).toHaveBeenCalledOnce()
  const command = action === 'next' ? page.nextTrack() : onPlayed(false)
  await vi.advanceTimersByTimeAsync(20)
  await Promise.all([verifying, command])
  expect(page.snapshot().userId).toBe('2')
  expect(page.snapshot()).not.toHaveProperty('played')
  expect(page.snapshot()).not.toHaveProperty('playbackRequested')
  expect(getRequestedPlayback()).toBe(false)
  expect(getPlaybackOperation()).toBeNull()
  expect(page.fetchTrack).not.toHaveBeenCalled()
})

it.each([true, false].flatMap(offscreen => [true, false].map(paused => ({ offscreen, paused }))))('restores surviving audio when an account reset is cancelled after startup with offscreen=$offscreen paused=$paused', async ({ offscreen, paused }) => {
  const { page, audio, handlers, sessionClient } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const { onPlayed, togglePlayback } = await import('../../packages/service-worker/src/actions/play-or-pause')
  const { getRequestedPlayback } = await import('../../packages/service-worker/src/playback-operation')
  const gate = await startupGate(offscreen)
  expect(await gate.start()).toBe(true)
  if (paused) await onPlayed(false)
  const snapshots = await delaySnapshots()
  const controller = new AbortController()
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(2)
  expect(snapshots).toHaveBeenCalledOnce()
  controller.abort()
  await vi.advanceTimersByTimeAsync(50)
  expect(await verifying).toMatchObject({ name: 'AbortError' })
  expect(page.snapshot()).toMatchObject({ userId: '1', sessionEpoch: 'one', playbackId: 'media', played: !paused, playbackRequested: !paused })
  if (paused) {
    handlers.get('seekto')?.({ action: 'seekto', seekTime: 21 })
    await vi.advanceTimersByTimeAsync(20)
    expect(audio.currentTime).toBe(21)
    audio.dispatchEvent(new Event('error'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(page.fetchTrack).not.toHaveBeenCalled()
  } else {
    const toggle = togglePlayback()
    await vi.advanceTimersByTimeAsync(20)
    await toggle
  }
  expect(audio.paused).toBe(true)
  expect(getRequestedPlayback()).toBe(false)
})

it.each([true, false])('rejects an old Pause while session storage is being cleared with offscreen=%s', async offscreen => {
  const { page, sessionClient } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const { commandClient, commonTypes } = await import('@vk-audiopad/common')
  const gate = await startupGate(offscreen)
  expect(await gate.start()).toBe(true)
  await delaySnapshots()
  const storage = page.api.storage.local
  const get = storage.get.getMockImplementation()!
  let identityReads = 0
  storage.get.mockImplementation(async (keys, callback) => {
    const result = await get(keys, callback)
    if (keys == null) await new Promise(resolve => setTimeout(resolve, 20))
    if (Array.isArray(keys) && keys.length === 2 && keys.includes('sessionEpoch') && ++identityReads === 2) {
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    return result
  })
  const verifying = sessionClient.requestSession({ kind: 'verify' })
  await vi.advanceTimersByTimeAsync(5)
  const pause = commandClient.requestCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.PLAY_OR_PAUSE, played: false }, !offscreen)
  await vi.advanceTimersByTimeAsync(100)
  expect(await verifying).toMatchObject({ identity: { userId: '2' } })
  expect(await pause).toMatchObject({ ok: false })
  expect(page.snapshot().playbackInitialization).toBe('ready')
  expect(page.state.playbackInitialization).toBe('ready')
  expect(page.snapshot()).not.toHaveProperty('played')
  expect(page.snapshot()).not.toHaveProperty('playbackRequested')
})

it.each([true, false])('does not retry a failed paused source during cancelled retirement with offscreen=%s', async offscreen => {
  const { page, audio, sessionClient } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const { onPlayed } = await import('../../packages/service-worker/src/actions/play-or-pause')
  const gate = await startupGate(offscreen)
  expect(await gate.start()).toBe(true)
  await onPlayed(false)
  await delaySnapshots()
  const controller = new AbortController()
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(2)
  controller.abort()
  audio.dispatchEvent(new Event('error'))
  await vi.advanceTimersByTimeAsync(1000)
  expect(await verifying).toMatchObject({ name: 'AbortError' })
  expect(page.fetchTrack).not.toHaveBeenCalled()
  expect(page.snapshot()).toMatchObject({ userId: '1', played: false, playbackRequested: false, playbackId: null })
})

it.each([true, false].flatMap(offscreen => ['error', 'next', 'error-then-next', 'next-then-error'].map(action => ({ offscreen, action }))))('processes $action received while saving recovered audio with offscreen=$offscreen', async ({ offscreen, action }) => {
  const { page, audio, session, sessionClient } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const gate = await startupGate(offscreen)
  expect(await gate.start()).toBe(true)
  const snapshots = await delaySnapshots()
  const storage = page.api.storage.local
  const write = storage.set.getMockImplementation()!
  const release = deferred<void>()
  const saving = deferred<void>()
  storage.set.mockImplementationOnce(async (data, callback) => {
    saving.resolve()
    await release.promise
    await write(data, callback)
  })
  const controller = new AbortController()
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(2)
  controller.abort()
  await vi.advanceTimersByTimeAsync(20)
  await saving.promise
  expect(await verifying).toMatchObject({ name: 'AbortError' })
  expect(snapshots).toHaveBeenCalledTimes(2)
  expect(storage.set.mock.calls.at(-1)?.[0]).toMatchObject({ playbackInitialization: 'ready', playbackId: 'media', played: true })
  for (const event of action.split('-then-')) {
    if (event === 'error') audio.dispatchEvent(new Event('error'))
    else page.api.commands.onCommand.emit('030-next')
    await vi.advanceTimersByTimeAsync(1)
  }
  expect(page.fetchTrack).not.toHaveBeenCalled()
  release.resolve()
  await vi.advanceTimersByTimeAsync(1000)
  const id = action === 'error' ? '1_1' : '1_2'
  expect(page.fetchTrack).toHaveBeenCalledOnce()
  expect(page.snapshot()).toMatchObject({ userId: '1', activeTrack: { id }, played: true, playbackRequested: true })
  expect(page.snapshot().playbackId).not.toBe('media')
  expect(session.metadata?.title).toBe(id)
})

it.each([true, false])('discards hotkeys from the retired account and accepts new ones with offscreen=%s', async offscreen => {
  const { page, sessionClient } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const gate = await startupGate(offscreen)
  expect(await gate.start()).toBe(true)
  const snapshots = await delaySnapshots()
  const verifying = sessionClient.requestSession({ kind: 'verify' })
  await vi.advanceTimersByTimeAsync(5)
  expect(snapshots).toHaveBeenCalledOnce()
  page.api.commands.onCommand.emit('010-play-pause')
  await vi.advanceTimersByTimeAsync(20)
  expect(await verifying).toMatchObject({ identity: { userId: '2' } })
  expect(page.snapshot()).not.toHaveProperty('playbackRequested')
  page.api.commands.onCommand.emit('060-loop')
  await vi.advanceTimersByTimeAsync(0)
  expect(page.snapshot().repeat).toBe(1)
})

it.each([true, false])('does not replay an old hotkey when verification is cancelled after publishing the new account with offscreen=%s', async offscreen => {
  const { page, sessionClient } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const gate = await startupGate(offscreen)
  expect(await gate.start()).toBe(true)
  const controller = new AbortController()
  const storage = page.api.storage.local
  const write = storage.set.getMockImplementation()!
  storage.set.mockImplementationOnce(async (data, callback) => {
    page.api.commands.onCommand.emit('010-play-pause')
    await write(data, callback)
    controller.abort()
    await new Promise(resolve => setTimeout(resolve, 1))
  })
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(10)
  expect(await verifying).toMatchObject({ name: 'AbortError' })
  expect(page.snapshot().userId).toBe('2')
  expect(page.snapshot()).not.toHaveProperty('playbackRequested')
})

it.each([true, false].flatMap(offscreen => ['track', 'disable', 'same-account'].map(action => ({ offscreen, action }))))('keeps broadcast changes with their original session for $action with offscreen=$offscreen', async ({ offscreen, action }) => {
  const { page, sessionClient, broadcasts } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const storage = page.api.storage.local
  await storage.set({
    castToStatus: true,
    webToken: { userId: '1', accessToken: 'synthetic-first', logoutHash: '', error: null, expires: Number.MAX_SAFE_INTEGER }
  })
  const gate = await startupGate(offscreen)
  const { startListeningStorageEvents } = await import('../../packages/service-worker/src/listeners/storage')
  startListeningStorageEvents(gate)
  expect(await gate.start()).toBe(true)
  const release = deferred<void>()
  const saving = deferred<void>()
  const write = storage.set.getMockImplementation()!
  storage.set.mockImplementation(async (data, callback) => {
    if ('activeTrack' in data) {
      saving.resolve()
      await release.promise
    }
    await write(data, callback)
  })
  page.api.commands.onCommand.emit('030-next')
  await saving.promise
  const verifying = action === 'same-account' ? null : sessionClient.requestSession({ kind: 'verify' })
  await vi.advanceTimersByTimeAsync(1)
  if (action === 'disable') await storage.set({ castToStatus: false })
  release.resolve()
  await vi.advanceTimersByTimeAsync(100)
  if (verifying != null) expect(await verifying).toMatchObject({ identity: { userId: '2' } })
  expect(broadcasts).toEqual(action === 'same-account' ? ['1_2'] : [])
})

it.each([true, false])('applies mute while session verification is stalled and releases commands at timeout with offscreen=%s', async offscreen => {
  const { page, audio, sessionClient } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const gate = await startupGate(offscreen)
  const { startListeningStorageEvents } = await import('../../packages/service-worker/src/listeners/storage')
  startListeningStorageEvents(gate)
  expect(await gate.start()).toBe(true)
  audio.volume = 0.5
  const release = deferred<void>()
  const storage = page.api.storage.local
  const get = storage.get.getMockImplementation()!
  let reads = 0
  storage.get.mockImplementation(async (keys, callback) => {
    const data = await get(keys, callback)
    if (Array.isArray(keys) && keys.includes('webToken') && ++reads === 3) await release.promise
    return data
  })
  const verifying = sessionClient.requestSession({ kind: 'verify' }).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(10)
  expect(reads).toBe(3)
  audio.dispatchEvent(new Event('timeupdate'))
  await storage.set({ volume: 0 })
  await vi.advanceTimersByTimeAsync(10)
  expect(audio.volume).toBe(0)
  await vi.advanceTimersByTimeAsync(15_000)
  expect(await verifying).toMatchObject({ kind: 'timeout' })
  page.api.commands.onCommand.emit('010-play-pause')
  await vi.advanceTimersByTimeAsync(10)
  expect(audio.paused).toBe(true)
  release.resolve()
  await vi.advanceTimersByTimeAsync(10)
  expect(page.snapshot()).toMatchObject({ userId: '1', volume: 0, played: false })
})

it.each(['abort', 'timeout'])('releases Chrome mute after %s of a stalled document lookup during account retirement', async mode => {
  const { page, audio, sessionClient } = await setup({ offscreen: true, logout: false, playbackId: 'media' })
  const gate = await startupGate(true)
  const { startListeningStorageEvents } = await import('../../packages/service-worker/src/listeners/storage')
  startListeningStorageEvents(gate)
  expect(await gate.start()).toBe(true)
  audio.volume = 0.5
  const lookup = deferred<Array<{ documentUrl: string }>>()
  const contexts = page.api.runtime.getContexts
  contexts.mockClear().mockReturnValueOnce(lookup.promise)
  const controller = new AbortController()
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(10)
  expect(contexts).toHaveBeenCalledOnce()
  if (mode === 'abort') controller.abort()
  else await vi.advanceTimersByTimeAsync(15_000)
  expect(await verifying).toMatchObject(mode === 'abort' ? { name: 'AbortError' } : { kind: 'timeout' })
  await page.api.storage.local.set({ volume: 0 })
  await vi.advanceTimersByTimeAsync(10)
  expect(audio.volume).toBe(0)
  lookup.resolve([{ documentUrl: 'offscreen.html' }])
  await vi.advanceTimersByTimeAsync(100)
  expect(audio.paused).toBe(false)
  expect(audio.volume).toBe(0)
  expect(audio.load).not.toHaveBeenCalled()
  expect(page.snapshot()).toMatchObject({ userId: '1', playbackId: 'media', volume: 0, played: true })
})

it.each([true, false])('starts the next track muted if volume changes during the permission check with offscreen=%s', async offscreen => {
  const { page, audio } = await setup({ offscreen, logout: false, playbackId: 'media' })
  const gate = await startupGate(offscreen)
  const { startListeningStorageEvents } = await import('../../packages/service-worker/src/listeners/storage')
  startListeningStorageEvents(gate)
  expect(await gate.start()).toBe(true)
  audio.volume = 0.5
  const { commandClient, commonTypes } = await import('@vk-audiopad/common')
  const { listenToAudio } = await import('../../packages/offscreen/src/audio-element')
  const started = vi.fn()
  listenToAudio(element => {
    const playing = () => { started(element.volume) }
    element.addEventListener('playing', playing)
    return () => { element.removeEventListener('playing', playing) }
  })
  const permission = deferred<boolean>()
  page.api.permissions.contains.mockReturnValueOnce(permission.promise)
  page.api.commands.onCommand.emit('030-next')
  await vi.advanceTimersByTimeAsync(10)
  expect(page.api.permissions.contains).toHaveBeenCalledOnce()
  const identity = deferred<void>()
  const storage = page.api.storage.local
  const get = storage.get.getMockImplementation()!
  storage.get.mockImplementationOnce(async (keys, callback) => {
    await identity.promise
    return await get(keys, callback)
  })
  const repeat = commandClient.requestCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.REPEAT })
  await storage.set({ volume: 0 })
  await vi.advanceTimersByTimeAsync(10)
  permission.resolve(true)
  await vi.advanceTimersByTimeAsync(10)
  identity.resolve()
  await vi.advanceTimersByTimeAsync(10)
  expect(await repeat).toMatchObject({ ok: true })
  expect(page.snapshot()).toMatchObject({ volume: 0, activeTrack: { id: '1_2' } })
  expect(started.mock.calls).toEqual([[0]])
  expect((await import('../../packages/offscreen/src/audio-element')).audioElement.volume).toBe(0)
})

it.each([true, false])('keeps mute available and retires the old Chrome player after slow discovery, logout=%s', async logout => {
  const { page, audio, session, sessionClient } = await setup({ offscreen: true, logout, playbackId: 'media' })
  const gate = await startupGate(true)
  const { startListeningStorageEvents } = await import('../../packages/service-worker/src/listeners/storage')
  startListeningStorageEvents(gate)
  expect(await gate.start()).toBe(true)
  audio.volume = 0.5
  const lookup = deferred<Array<{ documentUrl: string }>>()
  page.api.runtime.getContexts.mockClear().mockReturnValueOnce(lookup.promise)
  const verifying = sessionClient.requestSession({ kind: 'verify' }).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(10)
  expect(page.api.runtime.getContexts).toHaveBeenCalledOnce()
  await page.api.storage.local.set({ volume: 0 })
  await vi.advanceTimersByTimeAsync(10)
  expect(audio.volume).toBe(0)
  await vi.advanceTimersByTimeAsync(2100)
  expect(page.snapshot().userId).toBe('1')
  expect(audio.paused).toBe(false)
  lookup.resolve([{ documentUrl: 'offscreen.html' }])
  await vi.advanceTimersByTimeAsync(10)
  expect(await verifying).toMatchObject({ identity: { userId: logout ? '' : '2' } })
  expect(page.snapshot().userId).toBe(logout ? undefined : '2')
  expect(audio.paused).toBe(true)
  expect(audio.load).toHaveBeenCalledOnce()
  expect(session.metadata).toBeNull()
  expect(page.api.offscreen.createDocument).not.toHaveBeenCalled()
})

it('accepts a slow Chrome lookup confirming no player during a verified account change', async () => {
  const { page, sessionClient } = await setup({ offscreen: true, logout: false, playbackId: null, delayed: true })
  const lookup = deferred<Array<{ documentUrl: string }>>()
  page.api.runtime.getContexts.mockReturnValueOnce(lookup.promise)
  const verifying = sessionClient.requestSession({ kind: 'verify' }).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(10_000)
  lookup.resolve([])
  await vi.advanceTimersByTimeAsync(10)
  expect(await verifying).toMatchObject({ identity: { userId: '2' } })
  expect(page.snapshot().userId).toBe('2')
  expect(page.api.offscreen.createDocument).not.toHaveBeenCalled()
})

it.each(['switch', 'logout', 'abort'])('does not queue a Chrome session %s behind repeated volume edits', async mode => {
  const { page, audio, session, sessionClient } = await setup({ offscreen: true, logout: mode === 'logout', playbackId: 'media' })
  const gate = await startupGate(true)
  const { startListeningStorageEvents } = await import('../../packages/service-worker/src/listeners/storage')
  startListeningStorageEvents(gate)
  expect(await gate.start()).toBe(true)
  const delayed = async (delay: number) => {
    await new Promise(resolve => setTimeout(resolve, delay))
    return [{ documentUrl: 'offscreen.html' }]
  }
  page.api.runtime.getContexts.mockImplementation(() => delayed(1950))
  const controller = new AbortController()
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  for (let i = 1; i <= 8; i++) {
    await vi.advanceTimersByTimeAsync(125)
    await page.api.storage.local.set({ volume: (8 - i) / 10 })
  }
  if (mode === 'abort') {
    controller.abort()
    expect(await verifying).toMatchObject({ name: 'AbortError' })
    const { commandClient, commonTypes } = await import('@vk-audiopad/common')
    const repeat = commandClient.requestCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.REPEAT })
    await vi.advanceTimersByTimeAsync(3000)
    expect(page.snapshot()).toMatchObject({ userId: '1', repeat: 1 })
    expect(await repeat).toMatchObject({ ok: true })
    expect(audio.paused).toBe(false)
    expect(audio.volume).toBe(0)
    expect(audio.load).not.toHaveBeenCalled()
  } else {
    await vi.advanceTimersByTimeAsync(15_000)
    expect(await verifying).toMatchObject({ identity: { userId: mode === 'logout' ? '' : '2' } })
    expect(audio.paused).toBe(true)
    expect(audio.load).toHaveBeenCalledOnce()
    expect(session.metadata).toBeNull()
  }
  expect(page.snapshot().volume).toBe(0)
})

it('releases the writer when a cancelled Chrome reset is waiting behind an outstanding volume reply', async () => {
  const { page, audio, sessionClient } = await setup({ offscreen: true, logout: false, playbackId: 'media' })
  const gate = await startupGate(true)
  expect(await gate.start()).toBe(true)
  const { commandClient, commonTypes } = await import('@vk-audiopad/common')
  const { updateVolume } = await import('../../packages/service-worker/src/offscreen/update-volume')
  const reply = deferred<void>()
  const send = page.api.runtime.sendMessage.getMockImplementation()!
  page.api.runtime.sendMessage.mockImplementation(async input => {
    const response = await send(input)
    if (typeof input === 'object' && input != null && 'type' in input && input.type === commonTypes.MessageType.CHANGE_VOLUME) await reply.promise
    return response
  })
  const muting = updateVolume(0)
  await vi.advanceTimersByTimeAsync(10)
  expect(audio.volume).toBe(0)
  const controller = new AbortController()
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(10)
  controller.abort()
  expect(await verifying).toMatchObject({ name: 'AbortError' })
  const repeat = commandClient.requestCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.REPEAT })
  await vi.advanceTimersByTimeAsync(100)
  expect(page.snapshot()).toMatchObject({ userId: '1', repeat: 1 })
  expect(await repeat).toMatchObject({ ok: true })
  reply.resolve()
  await muting
  await vi.advanceTimersByTimeAsync(100)
  expect(audio.load).not.toHaveBeenCalled()
  expect(audio.paused).toBe(false)
})

it.each([true, false])('clears Chrome playback during a burst of delayed system seeks, logout=%s', async logout => {
  const { page, audio, session, handlers, sessionClient } = await setup({ offscreen: true, logout, playbackId: 'media' })
  const gate = await startupGate(true)
  expect(await gate.start()).toBe(true)
  page.api.runtime.getContexts.mockImplementation(async () => {
    await new Promise(resolve => setTimeout(resolve, 1950))
    return [{ documentUrl: 'offscreen.html' }]
  })
  for (let i = 1; i <= 10; i++) {
    handlers.get('seekto')?.({ action: 'seekto', seekTime: 30 + i })
    await vi.advanceTimersByTimeAsync(100)
  }
  const verifying = sessionClient.requestSession({ kind: 'verify' }).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(16_000)
  expect(await verifying).toMatchObject({ identity: { userId: logout ? '' : '2' } })
  expect(audio.paused).toBe(true)
  expect(audio.load).toHaveBeenCalledOnce()
  expect(session.metadata).toBeNull()
  expect(page.api.offscreen.createDocument).not.toHaveBeenCalled()
})

it('releases commands after cancelled Chrome recovery when the failed player loses its reset reply', async () => {
  const { page, audio, session, sessionClient } = await setup({ offscreen: true, logout: false, playbackId: 'media' })
  const gate = await startupGate(true)
  expect(await gate.start()).toBe(true)
  const { commandClient, commonTypes } = await import('@vk-audiopad/common')
  const { runtime } = page.api
  const reply = deferred<void>()
  const send = runtime.sendMessage.getMockImplementation()!
  runtime.sendMessage.mockImplementation(async input => {
    const result = await send(input)
    if (typeof input === 'object' && input != null && 'type' in input && input.type === commonTypes.MessageType.RESET_PLAYER) await reply.promise
    return result
  })
  const lookup = deferred<Array<{ documentUrl: string }>>()
  runtime.getContexts.mockReturnValueOnce(lookup.promise)
  const controller = new AbortController()
  const verifying = sessionClient.requestSession({ kind: 'verify' }, controller.signal).catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(10)
  audio.dispatchEvent(new Event('error'))
  await vi.advanceTimersByTimeAsync(5)
  runtime.getContexts.mockImplementationOnce(async () => {
    await new Promise(resolve => setTimeout(resolve, 800))
    return [{ documentUrl: 'offscreen.html' }]
  })
  controller.abort()
  await vi.advanceTimersByTimeAsync(10)
  expect(await verifying).toMatchObject({ name: 'AbortError' })
  const repeat = commandClient.requestCommand({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.REPEAT })
  await vi.advanceTimersByTimeAsync(3000)
  expect(page.snapshot()).toMatchObject({ userId: '1', repeat: 1, played: false, playbackRequested: false, playbackId: null })
  expect(await repeat).toMatchObject({ ok: true })
  expect(session.metadata).toBeNull()
  reply.resolve()
  lookup.resolve([])
  await vi.advanceTimersByTimeAsync(30_000)
  expect(page.snapshot()).toMatchObject({ userId: '1', repeat: 1, playbackId: null })
  expect(page.fetchTrack).not.toHaveBeenCalled()
})
