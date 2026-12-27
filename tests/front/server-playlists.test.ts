// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement, Fragment, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { type commonTypes as CommonTypes } from '@vk-audiopad/common'
import { createChrome } from '../helpers/chrome'
import { controlledFetch } from '../helpers/fetch'
import { track } from '../helpers/playback'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe () {} unobserve () {} disconnect () {} })
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true })))
})
afterEach(cleanup)

const session = async () => {
  const browser = createChrome({ userId: '1', webToken: { userId: '1', accessToken: 'synthetic', expires: Number.MAX_SAFE_INTEGER, error: null }, audiosIds: [['1_10', ''], ['-2_20', 'source-key']], currentPlaylist: { tracks: [track('1_10'), { ...track('-2_20'), accessKey: 'source-key' }] } })
  const { startSessionService } = await import('../../packages/service-worker/src/session')
  startSessionService()
  vi.resetModules()
  return browser
}
const saved = { id: 10, owner_id: 1, title: 'My playlist', count: 0 }

const mount = async (content: ReactNode) => {
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const { ConfigProvider, AdaptivityProvider, Platform } = await import('@vkontakte/vkui')
  const { PlaylistDialogs } = await import('@/features/manage-playlists')
  const { Notification } = await import('@/shared/ui/notification')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const ui = render(createElement(QueryClientProvider, { client, children: createElement(ConfigProvider, { platform: Platform.ANDROID, children: createElement(AdaptivityProvider, { children: createElement(Fragment, {}, content, createElement(PlaylistDialogs), createElement(Notification)) }) }) }))
  return { ...ui, client }
}

it('saves the complete queue once, including unloaded IDs, without changing playback storage', async () => {
  const browser = await session()
  const network = controlledFetch()
  const { SaveQueueButton } = await import('@/features/manage-playlists')
  await mount(createElement(SaveQueueButton))
  await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Сохранить как плейлист' }).disabled).toBe(false) })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить как плейлист' }))
  const title = await screen.findByLabelText('Название')
  fireEvent.change(title, { target: { value: 'Full queue' } })
  fireEvent.change(screen.getByLabelText('Описание'), { target: { value: 'Saved on VK' } })
  const save = screen.getByRole('button', { name: 'Сохранить' })
  save.focus()
  fireEvent.click(save)
  fireEvent.submit(save.closest('form')!)
  await waitFor(() => { expect(network.requests).toHaveLength(1) })
  expect(document.activeElement).toBe(save)
  expect(new URLSearchParams(String(network.requests[0].init?.body)).get('audio_ids')).toBe('-2_20_source-key,1_10')
  await act(async () => { network.requests[0].resolve(Response.json({ response: { ...saved, count: 2 } })) })
  expect(await screen.findByText('Плейлист сохранён в VK')).not.toBeNull()
  expect(browser.api.storage.local.set).not.toHaveBeenCalled()
})

it('adds a track to an existing owned playlist and invalidates account-scoped caches', async () => {
  await session()
  const calls: Array<{ url: string, body: URLSearchParams }> = []
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    calls.push({ url: input, body: new URLSearchParams(String(init?.body)) })
    return Response.json({ response: input.includes('getPlaylists') ? { count: 1, items: [saved] } : [{ audio_id: 20 }] })
  }))
  const { AddTrackToPlaylistButton } = await import('@/features/manage-playlists')
  const { client } = await mount(createElement(AddTrackToPlaylistButton, { track: { ...track('-2_20'), accessKey: 'source-key' } }))
  client.setQueryData(['myMusic', '1'], { value: 'old' })
  client.setQueryData(['myMusic', '2'], { value: 'another account' })
  client.setQueryData(['albums', '1', '/music/catalog/library'], { value: 'old albums' })
  client.setQueryData(['albums', '2', '/music/catalog/library'], { value: 'another account' })
  await screen.findByRole('button', { name: 'Добавить в плейлист' })
  fireEvent.click(screen.getByRole('button', { name: 'Добавить в плейлист' }))
  fireEvent.click(await screen.findByText('My playlist'))
  expect(await screen.findByText('Трек добавлен в плейлист')).not.toBeNull()
  const add = calls.filter(call => call.url.includes('addToPlaylist'))
  expect(add).toHaveLength(1)
  expect(Object.fromEntries(add[0].body)).toMatchObject({ owner_id: '1', playlist_id: '10', audio_ids: '-2_20_source-key' })
  expect(client.getQueryState(['myMusic', '1'])?.isInvalidated).toBe(true)
  expect(client.getQueryState(['myMusic', '2'])?.isInvalidated).toBe(false)
  expect(client.getQueryState(['albums', '1', '/music/catalog/library'])?.isInvalidated).toBe(true)
  expect(client.getQueryState(['albums', '2', '/music/catalog/library'])?.isInvalidated).toBe(false)
})

it('keeps the form after ambiguous failure, shows safe feedback and does not replay it', async () => {
  await session()
  const network = vi.fn(async () => { throw new Error('synthetic-private-value') })
  vi.stubGlobal('fetch', network)
  const { SaveQueueButton } = await import('@/features/manage-playlists')
  await mount(createElement(SaveQueueButton))
  await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Сохранить как плейлист' }).disabled).toBe(false) })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить как плейлист' }))
  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Keep this title' } })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Проверьте плейлисты в VK')
  expect(screen.getByLabelText<HTMLInputElement>('Название').value).toBe('Keep this title')
  expect(document.body.textContent).not.toContain('synthetic-private-value')
  expect(network).toHaveBeenCalledOnce()
})

it('creates a playlist containing the selected source track directly from the picker', async () => {
  await session()
  const network = vi.fn(async (input: string, _init?: RequestInit) => Response.json({ response: input.includes('getPlaylists') ? { count: 0, items: [] } : { ...saved, count: 1 } }))
  vi.stubGlobal('fetch', network)
  const { AddTrackToPlaylistButton } = await import('@/features/manage-playlists')
  await mount(createElement(AddTrackToPlaylistButton, { track: track('-2_20') }))
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить в плейлист' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Создать плейлист' }))
  fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'New' } })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  await screen.findByText('Плейлист сохранён в VK')
  const creates = network.mock.calls.filter(([input]) => input.includes('createPlaylist'))
  expect(creates).toHaveLength(1)
  expect(new URLSearchParams(String(creates[0][1]?.body)).get('audio_ids')).toBe('-2_20')
})

it('refreshes the initiating account cache without notifying a retired UI after a pending save', async () => {
  await session()
  const network = controlledFetch()
  const { SaveQueueButton } = await import('@/features/manage-playlists')
  const { unmount, client } = await mount(createElement(SaveQueueButton))
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить как плейлист' }))
  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'New' } })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => { expect(network.requests).toHaveLength(1) })
  client.setQueryData(['myMusic', '1'], { value: 'old' })
  client.setQueryData(['myMusic', '2'], { value: 'another account' })
  client.setQueryData(['albums', '1', '/music/catalog/library'], { value: 'old albums' })
  client.setQueryData(['albums', '2', '/music/catalog/library'], { value: 'another account' })
  unmount()
  await act(async () => { network.requests[0].resolve(Response.json({ response: { ...saved, count: 2 } })) })
  expect(client.getQueryState(['myMusic', '1'])?.isInvalidated).toBe(true)
  expect(client.getQueryState(['myMusic', '2'])?.isInvalidated).toBe(false)
  expect(client.getQueryState(['albums', '1', '/music/catalog/library'])?.isInvalidated).toBe(true)
  expect(client.getQueryState(['albums', '2', '/music/catalog/library'])?.isInvalidated).toBe(false)
  const { useNotification } = await import('@/shared/model')
  const { renderHook } = await import('@testing-library/react')
  const notification = renderHook(useNotification)
  expect(notification.result.current).toBeNull()
})

it('cancels and reopens creation with a fresh empty form without issuing a mutation', async () => {
  await session()
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  const { MyPlaylists } = await import('@/features/manage-playlists')
  await mount(createElement(MyPlaylists, { userId: '1', active: false }))
  await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Создать плейлист' }).disabled).toBe(false) })
  fireEvent.click(screen.getByRole('button', { name: 'Создать плейлист' }))
  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Discarded' } })
  fireEvent.click(screen.getAllByRole('button', { name: 'Отмена' })[1])
  fireEvent.click(screen.getByRole('button', { name: 'Создать плейлист' }))
  await waitFor(() => { expect(screen.getByLabelText<HTMLInputElement>('Название').value).toBe('') })
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Сохранить' }).disabled).toBe(true)
  expect(network).not.toHaveBeenCalled()
})

it('offers an explicit playlist-list retry after failure without automatically repeating requests', async () => {
  await session()
  const network = vi.fn(async () => Response.json({ response: { count: 1, items: [saved] } }))
  network.mockRejectedValueOnce(new Error('synthetic-private-value'))
  vi.stubGlobal('fetch', network)
  const { MyPlaylists } = await import('@/features/manage-playlists')
  await mount(createElement(MyPlaylists, { userId: '1', active: true }))
  const retry = await screen.findByRole('button', { name: 'Повторить' })
  expect(network).toHaveBeenCalledOnce()
  fireEvent.click(retry)
  expect(await screen.findByText('My playlist')).not.toBeNull()
  expect(network).toHaveBeenCalledTimes(2)
  expect(document.body.textContent).not.toContain('synthetic-private-value')
})

it('opens a saved empty server playlist with its title and a useful empty state', async () => {
  await session()
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ payload: [0, [{ id: '10', ownerId: '1', title: 'Empty playlist', list: [], hasMore: false, nextOffset: '' }]] })))
  const { PlaylistTracks } = await import('@/pages/playlist-tracks')
  const { vkPlaylists } = await import('@vk-audiopad/common')
  const source = vkPlaylists.toPlaybackPlaylist({ id: '10', ownerId: '1', title: 'Empty playlist', description: '', count: 0, accessKey: '' })
  await mount(createElement(PlaylistTracks, { userId: '1', fromId: '1', playlist: source }))
  expect(await screen.findByText(/В плейлисте пока нет треков/)).not.toBeNull()
  expect(screen.getByRole('heading', { name: 'Empty playlist' })).not.toBeNull()
})

it('opens a saved playlist by its original when VK cannot load the library copy', async () => {
  vi.stubGlobal('IntersectionObserver', class { observe () {} unobserve () {} disconnect () {} })
  const browser = await session()
  const { commonTypes, messageValidation, vkPlaylists } = await import('@vk-audiopad/common')
  const { PlaylistTracks } = await import('@/pages/playlist-tracks')
  const { PlayPlaylistButton } = await import('@/features/play-or-pause-album')
  const tuple: CommonTypes.JSONValue[] = []
  tuple[commonTypes.AudioTupleIndex.ID] = 73
  tuple[commonTypes.AudioTupleIndex.OWNER_ID] = -20
  tuple[commonTypes.AudioTupleIndex.TITLE] = 'Track from the original'
  tuple[commonTypes.AudioTupleIndex.HASHES] = '//////'
  const nextTrack = [...tuple]
  nextTrack[commonTypes.AudioTupleIndex.ID] = 74
  nextTrack[commonTypes.AudioTupleIndex.TITLE] = 'Track from the next page'
  const lookups: unknown[] = []
  const savedCopy = { ...saved, title: 'Saved copy', count: 1, access_key: 'copy-key', original: { owner_id: -20, playlist_id: 30, access_key: 'original-key' } }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('audio.getPlaylists')) {
      return Response.json({ response: { count: 1, items: [savedCopy] } })
    }
    if (url.includes('audio.getPlaylistById')) return Response.json({ response: savedCopy })
    const body = init?.body
    if (url.includes('act=load_block_playlist') && body instanceof FormData && body.get('block_id') === 'continuation' && body.get('start_from') === '1') {
      return Response.json({ payload: [0, [{ id: '30', ownerId: '-20', blockId: 'continuation', list: [nextTrack] }]] })
    }
    if (!url.includes('act=load_section') || !(body instanceof FormData)) throw new Error('Unexpected playlist request')
    lookups.push([body.get('owner_id'), body.get('playlist_id'), body.get('access_hash')])
    if (body.get('owner_id') === '1') return Response.json({ payload: [0, [false]] })
    return Response.json({ payload: [0, [{ id: '30', ownerId: '-20', title: 'Saved copy', blockId: 'continuation', hasMore: true, nextOffset: '1', list: [tuple] }]] })
  }))
  const page = await vkPlaylists.getPlaylists('1', 0, undefined, 'library')
  const source = vkPlaylists.toPlaybackPlaylist(page.items[0])
  const view = await mount(createElement(PlaylistTracks, { userId: '1', fromId: '1', playlist: { ...source, tracks: [track('1_1')] } }))
  expect(await screen.findByText('Track from the original')).not.toBeNull()
  expect(lookups).toEqual([['1', '10', 'copy-key'], ['-20', '30', 'original-key']])
  fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }))
  expect(await screen.findByText('Track from the next page')).not.toBeNull()
  expect(screen.getByText('Track from the original')).not.toBeNull()
  expect(view.client.getMutationCache().getAll().map(mutation => mutation.state)).toContainEqual(expect.objectContaining({
    variables: { userId: '1', fromId: '1', source, playlist: expect.objectContaining({ nextOffset: '1', tracks: [] }) },
    data: { playlist: expect.objectContaining({ tracks: [expect.objectContaining({ id: '-20_74' })] }) }
  }))
  expect(view.client.getQueryData(['blockPlaylist', '1', '1', '10', '', '1'])).toMatchObject({
    playlist: { accessHash: 'original-key', followedPlaylist: { ownerId: '1', id: '10' } }
  })

  view.unmount()
  browser.api.runtime.onMessage.addListener((message, _sender, reply) => {
    if (messageValidation.isPlayerCommand(message) && 'requestId' in message) {
      reply({ requestId: message.requestId, ok: true, outcome: 'handled' })
    }
  })
  await mount(createElement(PlayPlaylistButton, { userId: '1', album: source }))
  fireEvent.click(screen.getByRole('button', { name: 'Воспроизвести: Saved copy' }))
  await waitFor(() => {
    expect(browser.api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: commonTypes.MessageType.ACTIVE_TRACK,
      playlist: expect.objectContaining({
        ownerId: '-20',
        id: '30',
        accessHash: 'original-key',
        followedPlaylist: { ownerId: '1', id: '10' },
        tracks: [expect.objectContaining({ id: '-20_73' })]
      })
    }))
  })
  const selection = browser.api.runtime.sendMessage.mock.calls.map(([message]) => message).find(message =>
    typeof message === 'object' && message != null && 'type' in message && message.type === commonTypes.MessageType.ACTIVE_TRACK
  )
  if (!selection || typeof selection !== 'object' || !('playlist' in selection) || !messageValidation.isPlaylist(selection.playlist)) throw new Error('Expected valid playlist selection')
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: selection.playlist, playbackRequested: true }) })
  fireEvent.click(await screen.findByRole('button', { name: 'Приостановить: Saved copy' }))
  expect(browser.api.runtime.sendMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: commonTypes.MessageType.TOGGLE_PLAYBACK }))
  expect(lookups).toHaveLength(4)
})

it.each([
  { value: false, kind: 'unavailable' },
  { value: 'private-upstream-value', kind: 'format' }
])('reports a playlist response failure with a safe $kind reason', async ({ value, kind }) => {
  const { vkPlaylists } = await import('@vk-audiopad/common')
  const { fetchPlaylist } = await import('@/shared/api')
  const { createErrorReport } = await import('@/shared/lib/error-report')
  const source = vkPlaylists.toPlaybackPlaylist({ ownerId: '1', id: '10', title: 'Private playlist title', description: '', count: 0, accessKey: 'private-key' })
  const network = vi.fn(async () => Response.json({ payload: [0, [value]] }))
  vi.stubGlobal('fetch', network)
  const error: unknown = await fetchPlaylist({ fromId: '1', playlist: source }).catch(error => error)
  const report = createErrorReport(error)
  expect(report.error).toMatchObject({ kind, operation: 'load_section', stage: 'response' })
  expect(JSON.stringify(report)).not.toMatch(/private-(upstream-value|key)|Private playlist title/)
  expect(network).toHaveBeenCalledOnce()
})

it.each([
  { kind: 'network', response: async () => { throw new Error('Network failed') } },
  { kind: 'http', response: async () => Response.json({ payload: [0, [false]] }, { status: 503 }) },
  { kind: 'format', response: async () => Response.json({ payload: [1, [false]] }) }
])('does not fall back after a $kind failure of the saved copy', async ({ kind, response }) => {
  const { vkPlaylists } = await import('@vk-audiopad/common')
  const { fetchPlaylist } = await import('@/shared/api')
  const network = vi.fn(response)
  vi.stubGlobal('fetch', network)
  const source = vkPlaylists.toPlaybackPlaylist({
    ownerId: '1',
    id: '10',
    title: 'Saved copy',
    description: '',
    count: 1,
    accessKey: 'copy-key',
    original: { ownerId: '-20', id: '30' }
  })
  await expect(fetchPlaylist({ fromId: '1', playlist: source })).rejects.toMatchObject({ kind, operation: 'load_section', playlistSource: 'copy' })
  expect(network).toHaveBeenCalledOnce()
})

it('stops when VK cannot open either playlist and identifies the original lookup in the copyable report', async () => {
  await session()
  const { vkPlaylists } = await import('@vk-audiopad/common')
  const { PlaylistTracks } = await import('@/pages/playlist-tracks')
  const source = vkPlaylists.toPlaybackPlaylist({
    ownerId: '1',
    id: '10',
    title: 'Unavailable playlist',
    description: '',
    count: 1,
    accessKey: 'private-copy-key',
    original: { ownerId: '-20', id: '30' }
  })
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('audio.getPlaylistById')) return Response.json({ error: { error_code: 15 } })
    const body = init?.body
    if (!url.includes('act=load_section') || !(body instanceof FormData)) throw new Error('Unexpected playlist request')
    requests.push(String(body.get('playlist_id')))
    return Response.json({ payload: ['0', [false]] })
  }))
  await mount(createElement(PlaylistTracks, { userId: '1', fromId: '1', playlist: source }))
  await screen.findByText(/^VK не открыл плейлист\./)
  fireEvent.click(screen.getByText('Информация об ошибке', { selector: 'summary' }))
  const report = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Информация об ошибке' }).value
  expect(JSON.parse(report).error).toMatchObject({ kind: 'unavailable', operation: 'load_section', stage: 'response', playlistSource: 'original' })
  expect(report).not.toContain('private-copy-key')
  expect(requests).toEqual(['10', '30'])
})

it('cancels a pending original playlist lookup when the caller leaves', async () => {
  const { vkPlaylists } = await import('@vk-audiopad/common')
  const { fetchPlaylist } = await import('@/shared/api')
  const network = controlledFetch()
  const controller = new AbortController()
  const reason = new Error('Caller left the playlist')
  const source = vkPlaylists.toPlaybackPlaylist({
    ownerId: '1',
    id: '10',
    title: 'Saved copy',
    description: '',
    count: 1,
    accessKey: '',
    original: { ownerId: '-20', id: '30' }
  })
  const failure = expect(fetchPlaylist({ fromId: '1', playlist: source }, controller.signal)).rejects.toBe(reason)
  network.requests[0].resolve(Response.json({ payload: [0, [false]] }))
  await vi.waitFor(() => { expect(network.requests).toHaveLength(2) })
  controller.abort(reason)
  await failure
  expect(network.requests[1].init?.signal?.aborted).toBe(true)
})

it('edits all server tracks, stages order and removals, and submits the complete remaining sequence once', async () => {
  const browser = await session()
  const edits: URLSearchParams[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const body = new URLSearchParams(String(init?.body))
    if (input.includes('editPlaylist')) { edits.push(body); return Response.json({ response: 1 }) }
    if (input.includes('getPlaylistById')) return Response.json({ response: { ...saved, count: 2, description: 'Original', no_discover: 1 } })
    if (input.includes('/audio.get?')) return Response.json({ response: { count: 2, items: [{ owner_id: 1, id: 20, title: 'First', artist: 'Artist', duration: 60 }, { owner_id: -2, id: 30, title: 'Second', artist: 'Artist', duration: 90, access_key: 'key' }] } })
    return Response.json({ response: { count: 1, items: [saved] } })
  }))
  const { MyPlaylists } = await import('@/features/manage-playlists')
  await mount(createElement(MyPlaylists, { userId: '1', active: true }))
  fireEvent.click(await screen.findByRole('button', { name: 'Редактировать плейлист' }))
  const title = await screen.findByLabelText<HTMLInputElement>('Название')
  expect(title.value).toBe('My playlist')
  expect(screen.getByLabelText<HTMLInputElement>('Скрыть из поиска и рекомендаций').checked).toBe(true)
  fireEvent.change(title, { target: { value: 'Edited' } })
  fireEvent.click(screen.getByRole('button', { name: 'Выше: Second' }))
  fireEvent.click(screen.getByRole('button', { name: 'Убрать: First' }))
  expect(edits).toHaveLength(0)
  const save = screen.getByRole('button', { name: 'Сохранить' })
  fireEvent.click(save)
  fireEvent.submit(save.closest('form')!)
  await screen.findByText('Плейлист сохранён в VK')
  expect(edits).toHaveLength(1)
  expect(Object.fromEntries(edits[0])).toMatchObject({ title: 'Edited', description: 'Original', audio_ids: '-2_30_key', no_discover: '1' })
  expect(browser.api.storage.local.set).not.toHaveBeenCalled()
})

it('retains followed playlists and release albums in one library rail without editing controls', async () => {
  const browser = await session()
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    response: {
      count: 3,
      items: [
        saved,
        { ...saved, id: 11, title: 'Followed', original: { owner_id: -2, playlist_id: 5 } },
        { ...saved, id: 12, title: 'Release', type: 'album', main_artists: [{ id: 'synthetic-artist', name: 'Release artist' }] }
      ],
      groups: [{ id: 2, name: 'Original curator' }]
    }
  })))
  const { MyPlaylists } = await import('@/features/manage-playlists')
  await mount(createElement(MyPlaylists, { userId: '1', active: true }))
  await screen.findByText('Followed')
  expect(screen.getByText('Release')).not.toBeNull()
  expect(screen.getAllByRole('heading', { name: 'Плейлисты' })).toHaveLength(1)
  expect(screen.getAllByRole('button', { name: 'Редактировать плейлист' })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Original curator' }))
  await waitFor(() => { expect(browser.snapshot().activeTab).toMatchObject({ tab: 'albums', showAllLink: 'https://vk.ru/audios-2' }) })
  fireEvent.click(screen.getByRole('button', { name: 'Release artist' }))
  await waitFor(() => { expect(browser.snapshot().activeTab).toMatchObject({ tab: 'artist', id: 'synthetic-artist' }) })
  fireEvent.click(screen.getByRole('button', { name: 'Followed' }))
  await waitFor(() => { expect(browser.snapshot().activeTab).toMatchObject({ tab: 'playlist', playlist: { ownerId: '1', id: '11' } }) })
})

it('stages track selection during creation and requires explicit confirmation before deletion', async () => {
  await session()
  const mutations: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    if (input.includes('getPlaylistById')) return Response.json({ response: saved })
    if (input.includes('/audio.get?')) return Response.json({ response: { count: 0, items: [] } })
    if (input.includes('deletePlaylist')) { mutations.push('delete'); return Response.json({ response: 1 }) }
    return Response.json({ response: { count: 1, items: [saved] } })
  }))
  const { MyPlaylists } = await import('@/features/manage-playlists')
  await mount(createElement(MyPlaylists, { userId: '1', active: true }))
  fireEvent.click(await screen.findByRole('button', { name: 'Редактировать плейлист' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Удалить плейлист' }))
  expect(mutations).toEqual([])
  fireEvent.click(screen.getByRole('button', { name: 'Да, удалить плейлист' }))
  await screen.findByText('Плейлист удалён из VK')
  expect(mutations).toEqual(['delete'])
})

it('retries only cover attachment after playlist creation succeeded', async () => {
  await session()
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 400, height: 400, close: vi.fn() })))
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL () { return 'blob:synthetic-cover' }
    static revokeObjectURL () {}
  })
  let attachments = 0
  const network = vi.fn(async (url: string) => {
    if (url.includes('getAudioPlaylistCoverUploadServer')) return Response.json({ response: { upload_url: 'https://pu.vk.ru/synthetic-upload' } })
    if (url.startsWith('https://pu.vk.ru/')) return Response.json({ hash: 'hash', sha: 'sha', secret: 'secret', meta: {} })
    if (url.includes('createPlaylist')) return Response.json({ response: { ...saved, count: 2 } })
    if (url.includes('saveAudioPlaylistCover')) return Response.json({ response: { hash: 'saved', photo: { photo_300: 'https://images.invalid/cover.png' } } })
    if (++attachments === 1) throw new Error('synthetic-private-value')
    return Response.json({ response: { photo_300: 'https://images.invalid/cover.png' } })
  })
  vi.stubGlobal('fetch', network)
  const { SaveQueueButton } = await import('@/features/manage-playlists')
  await mount(createElement(SaveQueueButton))
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить как плейлист' }))
  fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Covered' } })
  const fileInput = document.querySelector<HTMLInputElement>('input[type=file]')
  if (fileInput == null) throw new Error('Missing cover input')
  fireEvent.change(fileInput, { target: { files: [new File(['synthetic-image'], 'cover.png', { type: 'image/png' })] } })
  await waitFor(() => { expect(network.mock.calls.some(([url]) => url.startsWith('https://pu.vk.ru/'))).toBe(true) })
  await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Сохранить' }).disabled).toBe(false) })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  const retry = await screen.findByRole('button', { name: 'Повторить сохранение обложки' })
  await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Плейлист сохранён') })
  fireEvent.click(retry)
  await screen.findByText('Плейлист сохранён в VK')
  expect(network.mock.calls.filter(([url]) => url.includes('createPlaylist'))).toHaveLength(1)
  expect(network.mock.calls.filter(([url]) => url.includes('saveAudioPlaylistCover'))).toHaveLength(1)
  expect(network.mock.calls.filter(([url]) => url.includes('setPlaylistCoverPhoto'))).toHaveLength(2)
})

it('resolves editable playlist details directly without depending on the first library page', async () => {
  await session()
  const network = vi.fn(async (input: string) => {
    if (!input.includes('getPlaylistById')) throw new Error('Unexpected library paging')
    return Response.json({ response: { ...saved, id: 300, title: 'Older playlist' } })
  })
  vi.stubGlobal('fetch', network)
  const { EditPlaylistButton } = await import('@/features/manage-playlists')
  const { vkPlaylists } = await import('@vk-audiopad/common')
  await mount(createElement(EditPlaylistButton, { userId: '1', playlist: vkPlaylists.toPlaybackPlaylist({ id: '300', ownerId: '1', title: 'Older playlist', description: '', count: 0, accessKey: '' }) }))
  expect(await screen.findByRole('button', { name: 'Редактировать плейлист' })).not.toBeNull()
  expect(network).toHaveBeenCalledOnce()
})

it('resolves unloaded queue metadata before showing the ordered save draft', async () => {
  const browser = await session()
  await browser.api.storage.local.set({ currentPlaylist: { tracks: [track('1_10')] } })
  const network = controlledFetch()
  const { SaveQueueButton } = await import('@/features/manage-playlists')
  await mount(createElement(SaveQueueButton))
  fireEvent.click(await screen.findByRole('button', { name: 'Сохранить как плейлист' }))
  await waitFor(() => { expect(network.requests).toHaveLength(1) })
  expect(network.requests[0].url).toContain('audio.getById')
  expect(new URLSearchParams(String(network.requests[0].init?.body)).get('audios')).toBe('-2_20_source-key')
  await act(async () => { network.requests[0].resolve(Response.json({ response: [{ id: 20, owner_id: -2, title: 'Unloaded queue song', artist: 'Guest artist', duration: 120 }] })) })
  expect(await screen.findByText('Unloaded queue song')).not.toBeNull()
  expect(screen.getByText('Guest artist')).not.toBeNull()
  expect(screen.queryByText('Трек 2')).toBeNull()
  expect(network.requests).toHaveLength(1)
})

it.each(['Source title', 'Different heading'])('keeps only distinct track headings below navigation for %s', async heading => {
  const browser = await session()
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ payload: [0, [{ id: '10', ownerId: '1', title: heading, list: [], hasMore: false, nextOffset: '' }]] })))
  const { PlaylistTracks } = await import('@/pages/playlist-tracks')
  const { openPlaylistPage } = await import('@/shared/model')
  const { vkPlaylists } = await import('@vk-audiopad/common')
  const source = vkPlaylists.toPlaybackPlaylist({ id: '10', ownerId: '1', title: 'Source title', description: '', count: 0, accessKey: '' })
  await act(async () => { await browser.api.storage.local.get(); openPlaylistPage('1', source) })
  await mount(createElement(PlaylistTracks, { userId: '1', fromId: '1', playlist: source }))
  await screen.findByText(/В плейлисте пока нет треков/)
  expect(screen.getAllByRole('heading', { name: 'Source title' })).toHaveLength(1)
  if (heading !== 'Source title') expect(screen.getByRole('heading', { name: heading })).not.toBeNull()
})

it.each(['save', 'close', 'escape'])('restores playlist-trigger focus without a lingering tooltip after %s', async method => {
  await session()
  vi.stubGlobal('fetch', vi.fn(async (input: string) => Response.json({ response: input.includes('getPlaylists') ? { count: 1, items: [saved] } : [{ audio_id: 20 }] })))
  const { AddTrackToPlaylistButton } = await import('@/features/manage-playlists')
  const { client } = await mount(createElement(AddTrackToPlaylistButton, { track: track('-2_20') }))
  const button = await screen.findByRole('button', { name: 'Добавить в плейлист' })
  act(() => { button.focus() })
  await screen.findByRole('tooltip', { hidden: true })
  fireEvent.click(button)
  const dialog = await screen.findByRole('dialog', { name: 'Добавить в плейлист' })
  await waitFor(() => { expect(dialog.contains(document.activeElement)).toBe(true) })
  if (method === 'save') fireEvent.click(await screen.findByText('My playlist'))
  else if (method === 'close') fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))
  else fireEvent.keyDown(document.activeElement ?? document, { key: 'Escape', code: 'Escape', keyCode: 27 })
  await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
  await waitFor(() => { expect(document.activeElement).toBe(button) })
  await waitFor(() => { expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull() })
  fireEvent.mouseOut(button, { relatedTarget: document.body })
  fireEvent.mouseOver(button)
  await screen.findByRole('tooltip', { hidden: true })
  fireEvent.mouseOut(button, { relatedTarget: document.body })
  act(() => { button.blur() })
  await waitFor(() => { expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull() })
  act(() => { button.focus() })
  await screen.findByRole('tooltip', { hidden: true })
  await act(async () => { client.clear() })
})
