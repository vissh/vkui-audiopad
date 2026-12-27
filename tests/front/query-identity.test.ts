// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { type FetchAlbumsResult } from '../../packages/front/src/pages/albums/model/types'
import { createChrome } from '../helpers/chrome'
import { deferred } from '../helpers/deferred'
import { playlist } from '../helpers/playback'

afterEach(() => {
  cleanup()
  vi.doUnmock('../../packages/front/src/pages/general/api/fetchers')
  vi.doUnmock('@/shared/api')
  vi.doUnmock('../../packages/front/src/pages/albums/api/fetchers')
  vi.doUnmock('@/shared/ui/tooltip-icon-button')
})
const queryWrapper = async () => {
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return { client, wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client, children }) }
}

it('does not reuse another account\'s general query or adopt its late response', async () => {
  const first = deferred<{ sectionId: string, nextFrom: string, blocks: [] }>()
  const second = deferred<{ sectionId: string, nextFrom: string, blocks: [] }>()
  const fetchGeneral = vi.fn(async (user: string) => await (user === '1' ? first.promise : second.promise))
  vi.doMock('../../packages/front/src/pages/general/api/fetchers', () => ({ fetchGeneral, fetchMore: vi.fn() }))
  const { useGeneralData } = await import('../../packages/front/src/pages/general/model/hooks')
  const { wrapper } = await queryWrapper()
  const view = renderHook(({ userId }) => useGeneralData(userId, true), { initialProps: { userId: '1' }, wrapper })
  await waitFor(() => { expect(fetchGeneral).toHaveBeenCalledOnce() })
  view.rerender({ userId: '2' })
  await waitFor(() => { expect(fetchGeneral).toHaveBeenCalledTimes(2) })
  await act(async () => { second.resolve({ sectionId: 'second', nextFrom: '', blocks: [] }) })
  await waitFor(() => { expect(view.result.current.data?.sectionId).toBe('second') })
  await act(async () => { first.resolve({ sectionId: 'first', nextFrom: '', blocks: [] }) })
  expect(view.result.current.data?.sectionId).toBe('second')
})

it('separates equal playlist IDs belonging to different owners', async () => {
  const fetchPlaylist = vi.fn(async ({ playlist: source }: { playlist: ReturnType<typeof playlist> }) => ({ playlist: source }))
  vi.doMock('@/shared/api', async importOriginal => ({ ...await importOriginal<typeof import('@/shared/api')>(), fetchPlaylist }))
  const { useBlockPlaylistData } = await import('../../packages/front/src/pages/playlist-tracks/model/hooks')
  const { wrapper } = await queryWrapper()
  const first = { ...playlist([], 'same'), ownerId: '1', blockId: 'block-1' }
  const second = { ...playlist([], 'same'), ownerId: '2', blockId: 'block-2' }
  const view = renderHook(({ source }) => useBlockPlaylistData('1', source, '1'), { initialProps: { source: first }, wrapper })
  await waitFor(() => { expect(view.result.current.data?.playlist.ownerId).toBe('1') })
  view.rerender({ source: second })
  await waitFor(() => { expect(view.result.current.data?.playlist.ownerId).toBe('2') })
  expect(fetchPlaylist).toHaveBeenCalledTimes(2)
})

it('retries a playlist page after an unexpected response format', async () => {
  const { vkApiClient } = await import('@vk-audiopad/common')
  const source = playlist([], '10')
  const fetchPlaylist = vi.fn(async () => ({ playlist: source }))
  fetchPlaylist.mockRejectedValueOnce(new vkApiClient.VKApiError('format', { operation: 'load_section', stage: 'response' }))
  vi.doMock('@/shared/api', async importOriginal => ({ ...await importOriginal<typeof import('@/shared/api')>(), fetchPlaylist }))
  const { useBlockPlaylistData } = await import('../../packages/front/src/pages/playlist-tracks/model/hooks')
  const { client, wrapper } = await queryWrapper()
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retryDelay: 0 } })
  const view = renderHook(() => useBlockPlaylistData('1', source, '1'), { wrapper })
  await waitFor(() => { expect(view.result.current.data?.playlist).toEqual(source) })
  expect(fetchPlaylist).toHaveBeenCalledTimes(2)
})

it('ignores a late response when a refetch has replaced the cached cursor', async () => {
  const page = deferred<{ sectionId: string, nextFrom: string, blocks: [] }>()
  const fetchMore = vi.fn(async () => await page.promise)
  vi.doMock('../../packages/front/src/pages/general/api/fetchers', () => ({ fetchGeneral: vi.fn(), fetchMore }))
  const { useLoadMoreGeneralDataMutation } = await import('../../packages/front/src/pages/general/model/hooks')
  const { client, wrapper } = await queryWrapper()
  const original = { sectionId: 'section', nextFrom: 'A', blocks: [] }
  Object.freeze(original.blocks)
  Object.freeze(original)
  client.setQueryData(['general', '1'], original)
  const view = renderHook(useLoadMoreGeneralDataMutation, { wrapper })
  let pending: Promise<unknown>
  act(() => { pending = view.result.current.mutateAsync({ userId: '1', sectionId: 'section', nextFrom: 'A' }) })
  const refreshed = { sectionId: 'section', nextFrom: 'B', blocks: [] }
  client.setQueryData(['general', '1'], refreshed)
  await act(async () => { page.resolve({ sectionId: 'section', nextFrom: 'C', blocks: [] }); await pending })
  expect(client.getQueryData(['general', '1'])).toEqual(refreshed)
  expect(original.nextFrom).toBe('A')
})

it('applies an albums response to its originating link/account and does not mutate frozen cache or response arrays', async () => {
  const { CatalogBlockDataType } = await import('@/shared/types')
  const album = (id: string, ownerId = '1') => ({ ...playlist([], id), ownerId, coverUrl: '', gridCoverUrls: [], authorLine: '', authorName: '', infoLine: '' })
  const previous = { sectionId: 'section', nextFrom: 'A', blocks: [{ blockId: 'old', dataType: CatalogBlockDataType.ALBUMS, title: '', showAllLink: 'link-A', albums: [album('1')] }] }
  const response = { sectionId: 'section', nextFrom: 'B', blocks: [{ blockId: 'new', dataType: CatalogBlockDataType.ALBUMS, title: '', showAllLink: 'link-A', albums: [album('1'), album('2'), album('1', '2')] }] }
  Object.freeze(previous.blocks[0].albums)
  Object.freeze(previous.blocks)
  Object.freeze(response.blocks[0].albums)
  Object.freeze(response.blocks)
  vi.doMock('../../packages/front/src/pages/albums/api/fetchers', () => ({ fetchAlbums: vi.fn(), fetchMoreAlbums: vi.fn(async () => response) }))
  const { useLoadMoreAlbumsDataMutation } = await import('../../packages/front/src/pages/albums/model/hooks')
  const { client, wrapper } = await queryWrapper()
  client.setQueryData(['albums', '1', 'link-A'], previous)
  client.setQueryData(['albums', '2', 'link-A'], { sectionId: 'other', nextFrom: 'A', blocks: [] })
  client.setQueryData(['albums', '1', 'link-B'], { sectionId: 'other', nextFrom: 'A', blocks: [] })
  const view = renderHook(useLoadMoreAlbumsDataMutation, { wrapper })
  await act(async () => { await view.result.current.mutateAsync({ userId: '1', showAllLink: 'link-A', sectionId: 'section', nextFrom: 'A' }) })
  const merged = client.getQueryData<typeof previous>(['albums', '1', 'link-A'])!
  expect(merged.blocks[0].albums.map(value => `${value.ownerId}_${value.id}`)).toEqual(['1_1', '1_2', '2_1'])
  expect(previous.blocks[0].albums).toHaveLength(1)
  expect(response.blocks[0].albums).toHaveLength(3)
  expect(client.getQueryData(['albums', '2', 'link-A'])).toEqual({ sectionId: 'other', nextFrom: 'A', blocks: [] })
  expect(client.getQueryData(['albums', '1', 'link-B'])).toEqual({ sectionId: 'other', nextFrom: 'A', blocks: [] })
})

it('does not recreate a retired cache when its old page mutation finishes', async () => {
  const response = deferred<{ sectionId: string, nextFrom: string, blocks: [] }>()
  vi.doMock('../../packages/front/src/pages/general/api/fetchers', () => ({ fetchGeneral: vi.fn(), fetchMore: vi.fn(async () => await response.promise) }))
  const { useLoadMoreGeneralDataMutation } = await import('../../packages/front/src/pages/general/model/hooks')
  const { client, wrapper } = await queryWrapper()
  client.setQueryData(['general', '1'], { sectionId: 'section', nextFrom: 'A', blocks: [] })
  const view = renderHook(useLoadMoreGeneralDataMutation, { wrapper })
  let pending: Promise<unknown>
  act(() => { pending = view.result.current.mutateAsync({ userId: '1', sectionId: 'section', nextFrom: 'A' }) })
  client.clear()
  await act(async () => { response.resolve({ sectionId: 'section', nextFrom: 'B', blocks: [] }); await pending })
  expect(client.getQueryCache().getAll()).toHaveLength(0)
})

it('does not send a late queue page to the worker after the account changes, even for the same playlist and cursor', async () => {
  const base = { ...playlist([], 'shared'), ownerId: '9', nextOffset: '100', hasMore: true }
  const browser = createChrome({ userId: '1', currentPlaylist: base })
  const response = deferred<{ playlist: ReturnType<typeof playlist> }>()
  const fetchMorePlaylistTracks = vi.fn(async () => await response.promise)
  vi.doMock('@/shared/api', () => ({ fetchMorePlaylistTracks }))
  const { SessionQueryProvider } = await import('../../packages/front/src/app/SessionQueryProvider')
  const { useSessionUserId } = await import('@/entities/session')
  const { useLoadMorePlaylistTracksMutation } = await import('../../packages/front/src/pages/current-playlist/model/hooks')
  const view = renderHook(() => ({ userId: useSessionUserId(), page: useLoadMorePlaylistTracksMutation() }), { wrapper: SessionQueryProvider })
  await waitFor(() => { expect(view.result.current?.userId).toBe('1') })
  let pending: Promise<unknown>
  act(() => { pending = view.result.current.page.mutateAsync(base) })
  await waitFor(() => { expect(fetchMorePlaylistTracks).toHaveBeenCalledOnce() })
  await act(async () => { await browser.api.storage.local.set({ userId: '2', currentPlaylist: base }) })
  expect(view.result.current.userId).toBe('2')
  await act(async () => {
    response.resolve({ playlist: { ...base, tracks: playlist(['9_2']).tracks, nextOffset: '200' } })
    await pending
  })
  expect(browser.api.runtime.sendMessage).not.toHaveBeenCalled()
})

it('reuses a fresh show-all cursor on return and refreshes expired content in the background', async () => {
  const { catalogStaleTime } = await import('@/shared/api')
  const first = { sectionId: 'section', nextFrom: 'A', blocks: [], tokenCatalog: true }
  const next = { ...first, nextFrom: 'B' }
  const fetchAlbums = vi.fn(async () => first)
  vi.doMock('../../packages/front/src/pages/albums/api/fetchers', () => ({ fetchAlbums, fetchMoreAlbums: vi.fn(async () => next) }))
  const { useAlbumsData, useLoadMoreAlbumsDataMutation } = await import('../../packages/front/src/pages/albums/model/hooks')
  const { client, wrapper } = await queryWrapper()
  const key = ['albums', '1', 'link']
  client.setQueryDefaults(['albums'], { gcTime: Infinity })
  const view = renderHook(() => useAlbumsData('1', 'link'), { wrapper })
  await waitFor(() => { expect(view.result.current.data).toEqual(first) })
  const pages = renderHook(useLoadMoreAlbumsDataMutation, { wrapper })
  await act(async () => { await pages.result.current.mutateAsync({ userId: '1', showAllLink: 'link', sectionId: 'section', nextFrom: 'A', tokenCatalog: true }) })
  view.unmount()
  const quickReturn = renderHook(() => useAlbumsData('1', 'link'), { wrapper })
  expect(quickReturn.result.current.data).toEqual(next)
  expect(fetchAlbums).toHaveBeenCalledOnce()
  quickReturn.unmount()
  client.setQueryData(key, next, { updatedAt: Date.now() - catalogStaleTime - 1 })
  const staleReturn = renderHook(() => useAlbumsData('1', 'link'), { wrapper })
  expect(staleReturn.result.current.data).toEqual(next)
  await waitFor(() => { expect(staleReturn.result.current.data).toEqual(first) })
  expect(fetchAlbums).toHaveBeenCalledTimes(2)
  client.clear()
})

it('keeps show-all invalidation and the first-page timestamp across valid and obsolete continuations', async () => {
  const initial = { sectionId: 'section', nextFrom: 'A', blocks: [] }
  const fetchAlbums = vi.fn(async () => initial)
  const fetchMoreAlbums = vi.fn(async () => ({ ...initial, nextFrom: 'B' }))
  vi.doMock('../../packages/front/src/pages/albums/api/fetchers', () => ({ fetchAlbums, fetchMoreAlbums }))
  const { useAlbumsData, useLoadMoreAlbumsDataMutation } = await import('../../packages/front/src/pages/albums/model/hooks')
  const { client, wrapper } = await queryWrapper()
  const key = ['albums', '1', 'link']
  const updatedAt = Date.now() - 1000
  client.setQueryDefaults(['albums'], { gcTime: Infinity })
  client.setQueryData(key, initial, { updatedAt })
  await client.invalidateQueries({ queryKey: ['albums', '1'], refetchType: 'none' })
  const pages = renderHook(useLoadMoreAlbumsDataMutation, { wrapper })
  const request = { userId: '1', showAllLink: 'link', sectionId: 'section', nextFrom: 'A' }
  await act(async () => { await pages.result.current.mutateAsync(request) })
  const afterPage = client.getQueryState(key)
  expect(afterPage).toMatchObject({ data: { nextFrom: 'B' }, dataUpdatedAt: updatedAt, isInvalidated: true })
  await act(async () => { await pages.result.current.mutateAsync(request) })
  expect(client.getQueryState(key)).toBe(afterPage)
  const reopened = renderHook(() => useAlbumsData('1', 'link'), { wrapper })
  expect(reopened.result.current.data?.nextFrom).toBe('B')
  await waitFor(() => { expect(reopened.result.current.data).toEqual(initial) })
  expect(fetchAlbums).toHaveBeenCalledOnce()
  client.clear()
})

it.each([
  { action: 'follow', cached: true },
  { action: 'follow', cached: false },
  { action: 'edit', cached: true },
  { action: 'edit', cached: false }
])('rejects a first page started before a playlist $action (cached: $cached)', async ({ action, cached }) => {
  const { catalogStaleTime } = await import('@/shared/api')
  const obsolete = deferred<FetchAlbumsResult>()
  const fresh = deferred<FetchAlbumsResult>()
  const fetchAlbums = vi.fn((_link: string, _signal: AbortSignal) => fresh.promise).mockReturnValueOnce(obsolete.promise)
  vi.doMock('../../packages/front/src/pages/albums/api/fetchers', () => ({ fetchAlbums }))
  const { useAlbumsData } = await import('../../packages/front/src/pages/albums/model/hooks')
  const { client, wrapper } = await queryWrapper()
  const key = ['albums', '1', 'link']
  const otherAccount = ['albums', '2', 'link']
  const current = { sectionId: 'section', nextFrom: 'B', blocks: [] }
  client.setQueryDefaults(['albums'], { gcTime: Infinity })
  client.setQueryData(otherAccount, current)
  if (cached) client.setQueryData(key, current, { updatedAt: Date.now() - catalogStaleTime - 1 })
  const open = () => renderHook(() => useAlbumsData('1', 'link'), { wrapper })
  const view = open()
  expect(fetchAlbums).toHaveBeenCalledOnce()

  if (action === 'follow') {
    createChrome({ userId: '1' })
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ payload: [0, [{ is_followed: true }]] })))
    vi.doMock('@/shared/ui/tooltip-icon-button', () => ({
      AsyncTooltipIconButton: ({ onClick, text }: { onClick: () => Promise<void>, text: string }) => createElement('button', { onClick }, text)
    }))
    const { FollowIcon } = await import('@/features/follow-album')
    render(createElement(FollowIcon, { album: { ...playlist([], '50'), ownerId: '2', followHash: 'synthetic' } }), { wrapper })
    fireEvent.click(await screen.findByRole('button', { name: 'Добавить плейлист в мою музыку' }))
    await screen.findByRole('button', { name: 'Удалить плейлист из моей музыки' })
  } else {
    const { useRefreshPlaylists } = await import('../../packages/front/src/features/manage-playlists/api/playlists')
    const refresh = renderHook(() => useRefreshPlaylists('1'), { wrapper })
    await act(async () => { refresh.result.current() })
  }

  expect(fetchAlbums.mock.calls[0][1].aborted).toBe(true)
  await act(async () => { obsolete.resolve({ ...current, nextFrom: 'stale' }) })
  expect(client.getQueryState(key)).toMatchObject({ data: cached ? current : undefined, isInvalidated: true })
  if (action === 'follow' && cached) {
    expect(client.getQueryState(key)?.fetchStatus).toBe('idle')
    expect(fetchAlbums).toHaveBeenCalledOnce()
    view.unmount()
    open()
  }
  expect(fetchAlbums).toHaveBeenCalledTimes(2)
  const updated = { ...current, nextFrom: 'fresh' }
  await act(async () => { fresh.resolve(updated) })
  expect(client.getQueryState(key)).toMatchObject({ data: updated, isInvalidated: false, fetchStatus: 'idle' })
  expect(client.getQueryState(otherAccount)).toMatchObject({ data: current, isInvalidated: false })
  client.clear()
})

it('refreshes a cached show-all collection when it is reopened after a playlist mutation', async () => {
  const { CatalogBlockDataType } = await import('@/shared/types')
  const album = { ...playlist([], '10'), ownerId: '1', title: 'Old playlist', coverUrl: '', gridCoverUrls: [], authorLine: '', authorName: '', infoLine: '' }
  let created = false
  const fetchAlbums = vi.fn(async () => ({ sectionId: 'library', nextFrom: '', blocks: [{ blockId: 'playlists', dataType: CatalogBlockDataType.ALBUMS, title: 'Плейлисты', showAllLink: '', albums: created ? [album, { ...album, id: '11', title: 'New playlist' }] : [album] }] }))
  vi.doMock('../../packages/front/src/pages/albums/api/fetchers', () => ({ fetchAlbums }))
  const { useAlbumsData } = await import('../../packages/front/src/pages/albums/model/hooks')
  const { useRefreshPlaylists } = await import('../../packages/front/src/features/manage-playlists/api/playlists')
  const { client, wrapper } = await queryWrapper()
  client.setQueryDefaults(['albums'], { gcTime: Infinity })
  const first = renderHook(() => useAlbumsData('1', '/music/catalog/library'), { wrapper })
  await waitFor(() => { expect(first.result.current.data?.blocks).toHaveLength(1) })
  first.unmount()
  const otherAccount = ['albums', '2', '/music/catalog/library']
  client.setQueryData(otherAccount, { sectionId: 'other', blocks: [], nextFrom: '' })
  created = true
  const refresh = renderHook(() => useRefreshPlaylists('1'), { wrapper })
  await act(async () => { refresh.result.current() })
  expect(client.getQueryState(otherAccount)?.isInvalidated).toBe(false)
  const reopened = renderHook(() => useAlbumsData('1', '/music/catalog/library'), { wrapper })
  await waitFor(() => { expect(fetchAlbums).toHaveBeenCalledTimes(2) })
  await waitFor(() => { expect(reopened.result.current.data?.blocks[0]).toMatchObject({ albums: [{ title: 'Old playlist' }, { title: 'New playlist' }] }) })
  await act(async () => { client.clear() })
})

it('reuses a fresh server playlist including appended pages until it is invalidated', async () => {
  const source = { ...playlist([], '10'), blockId: 'grid' }
  const fetchPlaylist = vi.fn(async () => ({ playlist: { ...source, tracks: playlist(['1_1']).tracks } }))
  vi.doMock('@/shared/api', async importOriginal => ({ ...await importOriginal<typeof import('@/shared/api')>(), fetchPlaylist }))
  const { useBlockPlaylistData } = await import('../../packages/front/src/pages/playlist-tracks/model/hooks')
  const { client, wrapper } = await queryWrapper()
  client.setDefaultOptions({ queries: { gcTime: 60_000 } })
  const key = ['blockPlaylist', '1', source.ownerId, source.id, source.blockId, '1']
  const open = () => renderHook(() => useBlockPlaylistData('1', source, '1'), { wrapper })
  const initial = open()
  await waitFor(() => { expect(initial.result.current.data?.playlist.tracks).toHaveLength(1) })
  initial.unmount()
  client.setQueryData(key, { playlist: { ...source, tracks: playlist(['1_1', '1_2']).tracks } })
  const next = open()
  expect(next.result.current.data?.playlist.tracks).toHaveLength(2)
  expect(fetchPlaylist).toHaveBeenCalledOnce()
  await act(async () => { await client.invalidateQueries({ queryKey: ['blockPlaylist', '1'] }) })
  expect(fetchPlaylist).toHaveBeenCalledTimes(2)
  next.unmount()
  client.clear()
})
