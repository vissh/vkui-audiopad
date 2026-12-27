// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, Fragment, startTransition, Suspense, useState, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { commonTypes } from '@vk-audiopad/common'
import { createChrome } from '../helpers/chrome'
import { deferred } from '../helpers/deferred'
import { playlist, track } from '../helpers/playback'

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true })))
})

afterEach(() => {
  cleanup()
  vi.doUnmock('@/entities/track')
  vi.doUnmock('@/widgets/navigation')
  vi.doUnmock('@/features/add-to-my-music')
  vi.doUnmock('@/features/delete-from-my-music')
})

const setup = async (currentPlaylist?: commonTypes.Playlist, showActions = false) => {
  const browser = createChrome({ userId: '1', currentPlaylist })
  browser.api.runtime.onMessage.addListener(() => {})
  const renders: string[] = []
  vi.doMock('@/widgets/navigation', () => ({ Navigation: () => null }))
  vi.doMock('@/entities/track', async importOriginal => ({
    ...await importOriginal<typeof import('@/entities/track')>(),
    TrackCell: ({ title, onClick, actions, editMode, onRemove }: { title: string, onClick?: () => void, actions?: ReactNode, editMode?: boolean, onRemove?: () => void }) => {
      renders.push(title)
      if (editMode) return createElement('div', {}, actions, createElement('button', { onClick: onRemove }, 'Remove ' + title))
      return createElement(Fragment, {}, createElement('button', { onClick }, title), showActions && actions)
    }
  }))
  const { ConfigProvider, AdaptivityProvider, Platform } = await import('@vkontakte/vkui')
  const { QueryClientProvider, QueryClient } = await import('@tanstack/react-query')
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, {
    client,
    children: createElement(ConfigProvider, {
      platform: Platform.ANDROID,
      children: createElement(AdaptivityProvider, { children })
    })
  })
  const play = (button: HTMLElement, source: commonTypes.Playlist, trackId = '1_1') => {
    browser.api.runtime.sendMessage.mockClear()
    fireEvent.click(button)
    expect(browser.api.runtime.sendMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: commonTypes.MessageType.ACTIVE_TRACK, trackId, playlist: source }))
  }
  return { browser, renders, wrapper, play }
}

it.each(['list', 'gallery'])('opens a large cached %s in batches while ordinary pages append immediately', async kind => {
  const idle = vi.fn((_callback: IdleRequestCallback) => 1)
  vi.stubGlobal('requestIdleCallback', idle)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const { wrapper, play } = await setup()
  const { TrackList, TrackGallery } = await import('@/widgets/track-list')
  const source = { ...playlist(Array.from({ length: 600 }, (_, i) => '1_' + (i + 1))), catalogLayout: 'list' }
  const tree = (playlist: commonTypes.Playlist) => kind === 'list'
    ? createElement(TrackList, { playlist, isPending: false })
    : createElement(TrackGallery, { playlist, isPending: false, mode: 'plain', userId: '1', hideTitle: true })
  const view = render(tree(source), { wrapper })
  const rows = () => view.container.querySelectorAll('[role=list] button')
  expect(rows()).toHaveLength(12)
  const first = rows()[0] as HTMLButtonElement
  first.focus()
  play(first, source)
  await act(async () => { idle.mock.calls[0][0]({ didTimeout: false, timeRemaining: () => 30 }) })
  expect(rows()).toHaveLength(600)
  expect(document.activeElement).toBe(first)
  const next = { ...source, tracks: [...source.tracks, track('1_601')] }
  view.rerender(tree(next))
  expect(rows()).toHaveLength(601)
  expect(rows()[0]).toBe(first)
  play(first, next)
})

it.each(['list', 'gallery', 'horizontal'])('keeps previous %s rows and plays from the latest complete playlist after paging and source changes', async kind => {
  const { renders, wrapper, play } = await setup()
  const { TrackList, TrackGallery } = await import('@/widgets/track-list')
  const first = { ...playlist(['1_1', '1_2']), catalogLayout: kind === 'horizontal' ? 'grid' : 'list', hasMore: true, nextOffset: 'next' }
  const page = { ...first, tracks: [...first.tracks, track('1_3')], hasMore: false, nextOffset: '' }
  const tree = (source: commonTypes.Playlist) => kind === 'list'
    ? createElement(TrackList, { playlist: source, isPending: false })
    : createElement(TrackGallery, { playlist: source, isPending: false, mode: 'plain', userId: '1', hideTitle: true })
  const view = render(tree(first), { wrapper })
  const button = screen.getByRole('button', { name: '1_1' })
  act(() => { button.focus() })
  renders.length = 0
  view.rerender(tree(page))
  expect(renders).toEqual(['1_3'])
  expect(document.activeElement).toBe(button)
  play(button, page)
  const other = { ...page, id: 'other', ownerId: '2', blockId: 'new', tracks: [page.tracks[0]] }
  renders.length = 0
  view.rerender(tree(other))
  expect(renders).toEqual([])
  play(button, other)
  view.rerender(tree({ ...other, isRadio: true }))
  expect(renders).toEqual(['1_1'])
})

it('keeps a local library copy across paging and returns to the updated source after removing it', async () => {
  vi.doMock('@/features/add-to-my-music', () => ({
    AddToMyMusicButton: ({ onAfterAdd }: { onAfterAdd: (item: commonTypes.TrackItem) => void }) => createElement('button', { onClick: () => { onAfterAdd(track('1_1')) } }, 'Add copy')
  }))
  vi.doMock('@/features/delete-from-my-music', () => ({
    DeleteFromMyMusicButton: ({ onAfterDelete }: { onAfterDelete: () => void }) => createElement('button', { onClick: onAfterDelete }, 'Delete copy')
  }))
  const { browser, wrapper, play } = await setup(undefined, true)
  const { TrackList } = await import('@/widgets/track-list')
  const first = playlist(['2_1'])
  const view = render(createElement(TrackList, { playlist: first, isPending: false }), { wrapper })
  fireEvent.click(screen.getByRole('button', { name: 'Add copy' }))
  const page = { ...first, tracks: [{ ...first.tracks[0], title: 'Updated source' }, track('2_2')] }
  view.rerender(createElement(TrackList, { playlist: page, isPending: false }))
  const copiedRow = screen.getByRole('button', { name: '1_1' })
  play(copiedRow, page, '2_1')
  await act(async () => { await browser.api.storage.local.set({ activeTrack: track('2_1'), played: true }) })
  browser.api.runtime.sendMessage.mockClear()
  fireEvent.click(copiedRow)
  expect(browser.api.runtime.sendMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: commonTypes.MessageType.TOGGLE_PLAYBACK }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete copy' }))
  expect(screen.getByRole('button', { name: 'Updated source' })).toBeTruthy()
})

it('does not expose an uncommitted playlist to an existing row during a suspended transition', async () => {
  const { wrapper, play } = await setup()
  const { TrackList } = await import('@/widgets/track-list')
  const first = playlist(['1_1'])
  const next = { ...first, tracks: [...first.tracks, track('1_2')] }
  const ready = deferred<void>()
  let pending = true
  const Block = vi.fn(() => {
    if (pending) throw ready.promise
    return null
  })
  const App = () => {
    const [source, setSource] = useState(first)
    return createElement(Suspense, { fallback: null },
      createElement('button', { onClick: () => { startTransition(() => { setSource(next) }) } }, 'Append'),
      createElement(TrackList, { playlist: source, isPending: false }),
      source === next && createElement(Block))
  }
  render(createElement(App), { wrapper })
  const button = screen.getByRole('button', { name: '1_1' })
  fireEvent.click(screen.getByRole('button', { name: 'Append' }))
  expect(Block).toHaveBeenCalled()
  play(button, first)
  pending = false
  await act(async () => { ready.resolve() })
  expect(screen.getByRole('button', { name: '1_2' })).toBeTruthy()
  play(button, next)
})

it('shares unchanged rows across cloned queue snapshots and preserves real metadata and editor updates', async () => {
  const first = playlist(['1_1', '1_2'])
  const { browser, wrapper, renders, play } = await setup(first)
  const { CurrentPlaylist } = await import('../../packages/front/src/pages/current-playlist/ui/CurrentPlaylist')
  render(createElement(CurrentPlaylist, { active: true }), { wrapper })
  const button = await screen.findByRole('button', { name: '1_1' })
  button.focus()
  const page = playlist(['1_1', '1_2', '1_3'])
  renders.length = 0
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: page }) })
  expect(renders).toEqual(['1_3'])
  expect(document.activeElement).toBe(button)
  play(button, page)
  const changed = structuredClone(page)
  changed.tracks[1].title = 'Updated'
  changed.tracks[1].mainArtists = [{ id: '123', name: 'New' }]
  renders.length = 0
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: changed }) })
  expect(renders).toEqual(['Updated'])
  play(button, changed)
  fireEvent.click(screen.getByRole('button', { name: 'Режим редактирования' }))
  const last = screen.getByRole('button', { name: 'Выше: 1_3' })
  last.focus()
  renders.length = 0
  fireEvent.click(screen.getByRole('button', { name: 'Ниже: 1_1' }))
  expect(renders.sort()).toEqual(['1_1', 'Updated'])
  expect(document.activeElement).toBe(last)
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))
  play(screen.getByRole('button', { name: '1_1' }), changed)
})

it('reuses shifted queue rows after play-next, removal and reordering without losing metadata changes', async () => {
  const { browser, wrapper, renders, play } = await setup(playlist(['1_1', '1_2', '1_3', '2_3']))
  const { CurrentPlaylist } = await import('../../packages/front/src/pages/current-playlist/ui/CurrentPlaylist')
  render(createElement(CurrentPlaylist, { active: true }), { wrapper })
  const button = await screen.findByRole('button', { name: '2_3' })
  button.focus()
  const update = async (next: commonTypes.Playlist, expected: string[]) => {
    renders.length = 0
    await act(async () => { await browser.api.storage.local.set({ currentPlaylist: structuredClone(next) }) })
    expect(renders).toEqual(expected)
    expect(document.activeElement).toBe(button)
    play(button, next, '2_3')
  }
  await update(playlist(['1_1', '1_4', '1_2', '1_3', '2_3']), ['1_4'])
  await update(playlist(['1_1', '1_2', '1_3', '2_3']), [])
  const reordered = playlist(['1_1', '1_3', '1_2', '2_3'])
  reordered.tracks[1].mainArtists = [{ id: '3', name: 'Updated' }]
  await update(reordered, ['1_3'])
})

it('updates only changed editor boundaries after removal and uses current positions for later actions', async () => {
  const { browser, renders, wrapper } = await setup(playlist(['1_1', '1_2', '1_3', '1_4', '1_5']))
  const { CurrentPlaylist } = await import('../../packages/front/src/pages/current-playlist/ui/CurrentPlaylist')
  render(createElement(CurrentPlaylist, { active: true }), { wrapper })
  const click = (name: string) => { fireEvent.click(screen.getByRole('button', { name })) }
  fireEvent.click(await screen.findByRole('button', { name: 'Режим редактирования' }))
  const middle = screen.getByRole('button', { name: 'Ниже: 1_3' })
  middle.focus()
  renders.length = 0
  click('Remove 1_1')
  expect(renders).toEqual(['1_2'])
  expect(document.activeElement).toBe(middle)
  expect(screen.getByRole('button', { name: 'Выше: 1_2' }).getAttribute('aria-disabled')).toBe('true')
  renders.length = 0
  fireEvent.click(middle)
  expect(renders).toEqual([])
  click('Remove 1_5')
  expect(middle.getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(middle)
  click('Remove 1_4')
  click('Применить')
  expect(browser.api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
    type: commonTypes.MessageType.EDIT_CURRENT_PLAYLIST,
    playlist: playlist(['1_2', '1_3']),
    actions: [['remove', 0], ['move', 1, 2], ['remove', 3], ['remove', 1]]
  }))
})
