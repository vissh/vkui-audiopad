// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { type CatalogBlock } from '@/shared/types'
import { createChrome } from '../helpers/chrome'
import { controlledFetch } from '../helpers/fetch'
import { playlist } from '../helpers/playback'

afterEach(() => {
  cleanup()
  vi.doUnmock('@/widgets/navigation')
  vi.doUnmock('@/widgets/catalog-gallery')
  vi.doUnmock('@/pages/general')
  vi.doUnmock('../../packages/front/src/pages/search-result/model/hooks')
})

it('starts one complete search on Enter without waiting for suggestions and reuses the result on return', async () => {
  createChrome({ userId: '1', activeTab: { tab: 'general' } })
  const { requests } = controlledFetch()
  vi.stubGlobal('matchMedia', vi.fn((media: string) => ({ matches: false, media, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  vi.stubGlobal('ResizeObserver', class { observe () {} unobserve () {} disconnect () {} })
  vi.stubGlobal('scrollTo', vi.fn())
  const { commonTypes } = await import('@vk-audiopad/common')
  const { ConfigProvider, AdaptivityProvider, Platform } = await import('@vkontakte/vkui')
  const { SessionQueryProvider } = await import('@/app/SessionQueryProvider')
  const { setActiveTab } = await import('@/shared/model')
  const { SearchInput } = await import('@/features/search')
  vi.doMock('@/pages/general', () => ({ General: SearchInput }))
  vi.doMock('@/widgets/navigation', () => ({ Navigation: SearchInput }))
  const { Pages } = await import('../../packages/front/src/app/Pages')
  render(createElement(SessionQueryProvider, {
    children: createElement(ConfigProvider, { platform: Platform.ANDROID, children: createElement(AdaptivityProvider, { children: createElement(Pages) }) })
  }))
  const field = () => screen.getByRole('combobox', { name: 'Поиск музыки' })
  const submit = () => {
    const input = field()
    fireEvent.change(input, { target: { value: '  Artist  ' } })
    fireEvent.keyDown(input, { key: 'Enter' })
  }
  await screen.findByRole('combobox', { name: 'Поиск музыки' })
  vi.useFakeTimers()
  submit()
  expect(requests).toHaveLength(1)
  const body = requests[0].init?.body
  if (!(body instanceof FormData)) throw new Error('Expected a section request')
  expect(Object.fromEntries(body)).toMatchObject({ act: 'section', section: 'search', q: 'Artist', owner_id: '1', is_layer: '0' })
  fireEvent.keyDown(field(), { key: 'Enter' })
  await act(async () => { await vi.advanceTimersByTimeAsync(300) })
  expect(requests).toHaveLength(1)
  vi.useRealTimers()
  const html = '<div data-id="top" data-type="music_audios"></div>'
  const tracks = { id: 'top', blockId: 'top', ownerId: '2', title: 'Top', list: [[10, 2, '', 'Song', 'Artist', 180, null, null, null, null, 2, null, null, '']] }
  await act(async () => { requests[0].resolve(Response.json({ payload: [0, [html, { blockIds: ['top'], playlists: [tracks] }]] })) })
  const song = { name: 'Воспроизвести Song' }
  await screen.findByRole('button', song)
  act(() => { setActiveTab({ tab: commonTypes.ContentTab.GENERAL }) })
  expect(screen.queryByRole('button', song)).toBeNull()
  submit()
  expect(screen.getByRole('button', song)).toBeTruthy()
  expect(requests).toHaveLength(1)
})

it('renders all ready search groups immediately, retains focused controls and clears loading on failure', async () => {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true })))
  const { CatalogBlockDataType } = await import('@/shared/types')
  const groups = (prefix: string): CatalogBlock[] => [0, 1, 2].map(index => ({ dataType: CatalogBlockDataType.TRACKS, blockId: prefix + index, playlist: playlist(['1_' + index], prefix + index) }))
  let blocks: CatalogBlock[] | undefined = groups('first-')
  let failed = false
  vi.doMock('@/widgets/navigation', () => ({ Navigation: () => null }))
  vi.doMock('@/widgets/catalog-gallery', () => ({ CatalogGallery: ({ catalogBlock, isPending, loadingBlock }: { catalogBlock: CatalogBlock | null, isPending: boolean, loadingBlock: string }) => catalogBlock == null ? null : createElement('section', { 'data-testid': catalogBlock.blockId, 'data-loading-kind': loadingBlock }, isPending ? 'Loading' : createElement('button', {}, catalogBlock.blockId)) }))
  vi.doMock('../../packages/front/src/pages/search-result/model/hooks', () => ({ useSearchData: () => ({ data: blocks, isPending: false, error: failed ? new Error('Synthetic search failure') : null }) }))
  const { SearchResult } = await import('@/pages/search-result')
  const view = render(createElement(SearchResult, { userId: '1', searchValue: 'first' }))
  const first = screen.getByRole('button', { name: 'first-0' })
  first.focus()
  expect(screen.getAllByRole('button').map(element => element.textContent)).toEqual(['first-0', 'first-1', 'first-2'])
  expect(screen.queryByRole('status', { name: 'Загрузка подборки' })).toBeNull()
  view.rerender(createElement(SearchResult, { userId: '1', searchValue: 'first' }))
  expect(screen.getByRole('button', { name: 'first-0' })).toBe(first)
  expect(document.activeElement).toBe(first)
  blocks = groups('second-')
  view.rerender(createElement(SearchResult, { userId: '1', searchValue: 'second' }))
  expect(screen.getByRole('button', { name: 'second-0' })).not.toBeNull()
  expect(screen.getAllByRole('button').map(element => element.textContent)).toEqual(['second-0', 'second-1', 'second-2'])
  blocks = undefined
  failed = true
  vi.spyOn(console, 'error').mockImplementation(() => {})
  view.rerender(createElement(SearchResult, { userId: '1', searchValue: 'failed' }))
  expect(screen.queryByRole('status', { name: 'Загрузка подборки' })).toBeNull()
})
