// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { commonTypes } from '@vk-audiopad/common'
import { createChrome } from '../helpers/chrome'
import { playlist, track } from '../helpers/playback'

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true })))
})

afterEach(() => {
  cleanup()
  for (const path of ['@/widgets/navigation', '../../packages/front/src/widgets/track-list/ui/Track', '@/shared/ui/infinity-content', '@/shared/api', '../../packages/front/src/pages/current-playlist/ui/EditableTrack']) vi.doUnmock(path)
})

const queryWrapper = async () => {
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client, children })
}

const editor = async (queue = playlist(['A', 'B', 'C'])) => {
  const pagination = vi.fn(({ children, hasMore }: { children: ReactNode, hasMore: boolean, loadMoreArgs: commonTypes.Playlist | null }) => createElement('div', { 'data-testid': 'pagination', 'data-has-more': hasMore }, children))
  const browser = createChrome({ currentPlaylist: queue })
  const commands = vi.fn()
  const rowRenders: string[] = []
  browser.api.runtime.onMessage.addListener(message => commands(message))
  vi.doMock('@/widgets/navigation', () => ({ Navigation: () => null }))
  vi.doMock('../../packages/front/src/widgets/track-list/ui/Track', () => ({
    Track: ({ track, isRadio }: { track: commonTypes.TrackItem, isRadio: boolean }) => {
      rowRenders.push(track.id)
      return createElement('span', { 'data-testid': 'track', 'data-radio': isRadio }, track.id, createElement('input', { 'aria-label': 'Draft ' + track.id, defaultValue: '' }))
    }
  }))
  vi.doMock('@/shared/ui/infinity-content', () => ({ InfinityContent: pagination }))
  vi.doMock('@/shared/api', () => ({ fetchMorePlaylistTracks: vi.fn() }))
  vi.doMock('../../packages/front/src/pages/current-playlist/ui/EditableTrack', () => ({
    EditableTrack: ({ track, indexOf, onRemove, onDragFinish }: { track: commonTypes.TrackItem, indexOf: (track: commonTypes.TrackItem) => number, onRemove: (index: number) => void, onDragFinish: (args: { from: number, to: number }) => void }) => createElement('div', {},
      createElement('button', { onClick: () => { onRemove(indexOf(track)) } }, `Remove ${track.id}`),
      createElement('button', { onClick: () => { onDragFinish({ from: indexOf(track), to: indexOf(track) + 1 }) } }, `Down ${track.id}`),
      createElement('button', { onClick: () => { onDragFinish({ from: indexOf(track), to: 0 }) } }, `Move ${track.id}`))
  }))
  const { ConfigProvider, AdaptivityProvider, Platform } = await import('@vkontakte/vkui')
  const { CurrentPlaylist } = await import('../../packages/front/src/pages/current-playlist/ui/CurrentPlaylist')
  const Query = await queryWrapper()
  const tree = (active: boolean) => createElement(Query, { children: createElement(ConfigProvider, { platform: Platform.ANDROID, children: createElement(AdaptivityProvider, { children: createElement(CurrentPlaylist, { active }) }) }) })
  const view = render(tree(true))
  await act(async () => { await browser.api.storage.local.get() })
  return { ...browser, queue, commands, rowRenders, view, pagination, setActive: (active: boolean) => { view.rerender(tree(active)) } }
}

it('sends an edit command and renders the worker snapshot instead of writing playlist state', async () => {
  const browser = await editor()
  fireEvent.click(screen.getByRole('button', { name: 'Режим редактирования' }))
  fireEvent.click(screen.getByRole('button', { name: 'Move B' }))
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
  expect(browser.commands).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.EDIT_CURRENT_PLAYLIST, oldPlaylist: browser.queue, playlist: playlist(['B', 'A', 'C']), actions: [['move', 1, 0]] }))
  expect(browser.api.storage.local.set).not.toHaveBeenCalled()
  expect(screen.getAllByTestId('track').map(item => item.textContent)).toEqual(['A', 'B', 'C'])
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: playlist(['B', 'A', 'C']) }) })
  expect(screen.getAllByTestId('track').map(item => item.textContent)).toEqual(['B', 'A', 'C'])
})

it('cancels a draft when a newer queue arrives and discards its stale actions', async () => {
  const browser = await editor()
  fireEvent.click(screen.getByRole('button', { name: 'Режим редактирования' }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove B' }))
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: playlist(['A', 'D', 'B', 'C']) }) })
  expect(screen.queryByRole('button', { name: 'Применить' })).toBeNull()
  expect(screen.getAllByTestId('track').map(item => item.textContent)).toEqual(['A', 'D', 'B', 'C'])
  fireEvent.click(screen.getByRole('button', { name: 'Режим редактирования' }))
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
  expect(browser.commands).not.toHaveBeenCalled()
})

it('cancels a draft even when an external queue event contains an equal snapshot', async () => {
  const browser = await editor()
  fireEvent.click(screen.getByRole('button', { name: 'Режим редактирования' }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove B' }))
  act(() => {
    browser.api.storage.local.onChanged.emit({ currentPlaylist: { newValue: structuredClone(browser.queue) } }, 'local')
  })
  expect(screen.queryByRole('button', { name: 'Применить' })).toBeNull()
  expect(screen.getAllByTestId('track').map(item => item.textContent)).toEqual(['A', 'B', 'C'])
  expect(browser.commands).not.toHaveBeenCalled()
})

it('keeps a rapid sequence of draft edits and its action list consistent', async () => {
  const browser = await editor()
  fireEvent.click(screen.getByRole('button', { name: 'Режим редактирования' }))
  const remove = screen.getByRole('button', { name: 'Remove A' })
  act(() => {
    fireEvent.click(remove)
    fireEvent.click(remove)
  })
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
  expect(browser.commands).toHaveBeenCalledWith(expect.objectContaining({ playlist: playlist(['C']), actions: [['remove', 0], ['remove', 0]] }))
})

it('sends a page merge command without mutating its response or writing storage', async () => {
  const base = playlist(['A', 'B'])
  const page = playlist(['C'])
  const browser = createChrome({ currentPlaylist: base })
  const commands = vi.fn()
  browser.api.runtime.onMessage.addListener(message => commands(message))
  vi.doMock('@/shared/api', () => ({ fetchMorePlaylistTracks: vi.fn(async () => ({ playlist: page })) }))
  const { useLoadMorePlaylistTracksMutation } = await import('../../packages/front/src/pages/current-playlist/model/hooks')
  const { result } = renderHook(() => useLoadMorePlaylistTracksMutation(), { wrapper: await queryWrapper() })
  await act(async () => { await result.current.mutateAsync(base) })
  expect(commands).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ target: commonTypes.MessageTarget.SERVICE_WORKER, type: commonTypes.MessageType.APPEND_CURRENT_PLAYLIST, basePlaylist: base, playlist: page }))
  expect(page.tracks).toEqual([track('C')])
  expect(browser.api.storage.local.set).not.toHaveBeenCalled()
})

it('defers the remaining queue in one transition, keeps focused rows, pauses when inactive and gates metadata paging', async () => {
  const pending = new Map<number, IdleRequestCallback>()
  let id = 0
  vi.stubGlobal('requestIdleCallback', vi.fn((onIdle: IdleRequestCallback) => { pending.set(++id, onIdle); return id }))
  vi.stubGlobal('cancelIdleCallback', vi.fn((id: number) => { pending.delete(id) }))
  const queue = { ...playlist(Array.from({ length: 100 }, (_, index) => '1_' + index)), hasMore: true }
  const browser = await editor(queue)
  const firstCount = screen.getAllByTestId('track').length
  expect(firstCount).toBeGreaterThan(0)
  expect(firstCount).toBeLessThan(queue.tracks.length)
  expect(screen.getByRole('status', { name: 'Загрузка треков' })).not.toBeNull()
  expect(screen.getByTestId('pagination').getAttribute('data-has-more')).toBe('false')
  const input = screen.getByRole('textbox', { name: 'Draft 1_0' })
  fireEvent.change(input, { target: { value: 'Keep me' } })
  input.focus()
  browser.setActive(false)
  expect(pending.size).toBe(0)
  expect(screen.getAllByTestId('track')).toHaveLength(firstCount)
  browser.setActive(true)
  const entry = pending.entries().next().value
  if (entry == null) throw new Error('Missing idle task')
  const [idleId, onIdle] = entry
  pending.delete(idleId)
  await act(async () => { onIdle({ didTimeout: false, timeRemaining: () => 30 }) })
  expect(pending.size).toBe(0)
  expect(screen.getAllByTestId('track').map(item => item.textContent)).toEqual(queue.tracks.map(item => item.id))
  expect(browser.rowRenders).toEqual(queue.tracks.map(item => item.id))
  expect(screen.getByRole('textbox', { name: 'Draft 1_0' })).toBe(input)
  expect(document.activeElement).toBe(input)
  expect((input as HTMLInputElement).value).toBe('Keep me')
  expect(screen.queryByRole('status', { name: 'Загрузка треков' })).toBeNull()
  expect(screen.getByTestId('pagination').getAttribute('data-has-more')).toBe('true')
  expect(browser.pagination.mock.lastCall?.[0].loadMoreArgs).toEqual({ ...queue, tracks: [] })
  browser.setActive(false)
  expect(screen.getByTestId('pagination').getAttribute('data-has-more')).toBe('false')
  browser.setActive(true)
  expect(screen.getByTestId('pagination').getAttribute('data-has-more')).toBe('true')
  expect(screen.getByRole('textbox', { name: 'Draft 1_0' })).toBe(input)
  expect(browser.commands).not.toHaveBeenCalled()
  expect(browser.api.storage.local.set).not.toHaveBeenCalled()
})

it('opens a loaded queue editor progressively and keeps a focused move across its visible boundary', async () => {
  const idle = vi.fn((_callback: IdleRequestCallback) => 1)
  vi.stubGlobal('requestIdleCallback', idle)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const ids = Array.from({ length: 400 }, (_, i) => `1_${i}`)
  const browser = await editor({ ...playlist(ids), hasMore: true })
  await act(async () => { idle.mock.calls[0][0]({ didTimeout: false, timeRemaining: () => 30 }) })
  expect(screen.getAllByTestId('track')).toHaveLength(ids.length)
  fireEvent.click(screen.getByRole('button', { name: 'Режим редактирования' }))
  const rows = () => screen.getAllByText(/^Down /)
  const count = rows().length
  expect(count).toBeLessThan(ids.length)
  expect(screen.getByTestId('pagination').getAttribute('data-has-more')).toBe('false')
  const button = rows()[count - 1]
  button.focus()
  fireEvent.click(button)
  expect(rows()[count]).toBe(button)
  expect(document.activeElement).toBe(button)
  fireEvent.click(button)
  expect(rows()[count + 1]).toBe(button)
  expect(document.activeElement).toBe(button)
  fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
  const reordered = [...ids]
  reordered.splice(count + 1, 0, ...reordered.splice(count - 1, 1))
  expect(browser.commands).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    oldPlaylist: browser.queue,
    playlist: { ...browser.queue, tracks: playlist(reordered).tracks },
    actions: [['move', count - 1, count], ['move', count, count + 1]]
  }))
  expect(screen.getAllByTestId('track').length).toBeLessThan(ids.length)
  expect(screen.getByTestId('pagination').getAttribute('data-has-more')).toBe('false')
})

it('reuses the common prefix of queue snapshots and refreshes radio controls even when tracks are unchanged', async () => {
  const browser = await editor(playlist(['A', 'B']))
  const page = playlist(['A', 'B', 'C'])
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: page }) })
  expect(browser.rowRenders).toEqual(['A', 'B', 'C'])
  expect(screen.getAllByTestId('track').map(row => row.dataset.radio)).toEqual(['false', 'false', 'false'])
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: { ...page, isRadio: true } }) })
  expect(screen.getAllByTestId('track').map(row => row.dataset.radio)).toEqual(['true', 'true', 'true'])
})

it('retains row identity and focus when a queue update moves a track across a render batch boundary', async () => {
  const idle = vi.fn((_callback: IdleRequestCallback) => 1)
  const frame = vi.fn((_callback: FrameRequestCallback) => 1)
  vi.stubGlobal('requestIdleCallback', idle)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  vi.stubGlobal('requestAnimationFrame', frame)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const ids = Array.from({ length: 1040 }, (_, index) => '1_' + index)
  const browser = await editor(playlist(ids))
  await act(async () => { idle.mock.calls[0][0]({ didTimeout: false, timeRemaining: () => 30 }) })
  const rows = () => browser.view.container.querySelectorAll('[data-testid="track"]')
  const boundary = rows().length
  expect(boundary).toBeLessThan(ids.length)
  const input = rows()[boundary - 1].querySelector('input')
  if (input == null) throw new Error('Missing row input')
  fireEvent.change(input, { target: { value: 'Keep me' } })
  input.focus()
  await act(async () => { frame.mock.calls[0][0](16) })
  expect(browser.rowRenders).toEqual(ids)
  expect(document.activeElement).toBe(input)
  const reordered = [ids[ids.length - 1], ...ids.slice(0, -1)]
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: playlist(reordered) }) })
  expect(Array.from(rows(), row => row.textContent)).toEqual(reordered)
  expect(rows()[boundary].querySelector('input')).toBe(input)
  expect(document.activeElement).toBe(input)
  expect(input.value).toBe('Keep me')
})

it('cancels queued rendering on unmount and supports browsers without idle callbacks', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('requestIdleCallback', undefined)
  const { useProgressiveCount } = await import('@/shared/lib/use-progressive-count')
  const view = renderHook(({ total, active, scope }) => useProgressiveCount(total, active, scope), { initialProps: { total: 100, active: true, scope: 'first' } })
  const first = view.result.current
  await act(async () => { await vi.advanceTimersByTimeAsync(16) })
  expect(view.result.current).toBeGreaterThan(first)
  view.rerender({ total: 3, active: true, scope: 'first' })
  expect(view.result.current).toBe(3)
  expect(vi.getTimerCount()).toBe(0)
  view.rerender({ total: 100, active: false, scope: 'first' })
  expect(view.result.current).toBe(first)
  expect(vi.getTimerCount()).toBe(0)
  view.rerender({ total: 100, active: true, scope: 'first' })
  expect(vi.getTimerCount()).toBe(1)
  view.rerender({ total: 100, active: true, scope: 'second' })
  expect(view.result.current).toBe(first)
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['pointerup', 'pointercancel', 'blur'])('freezes the rendered draft until %s so drag targets stay stable', async event => {
  const idle = vi.fn((_callback: IdleRequestCallback) => 1)
  vi.stubGlobal('requestIdleCallback', idle)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const ids = Array.from({ length: 16 }, (_, i) => '1_' + i)
  await editor(playlist(ids))
  fireEvent.click(screen.getByText('Режим редактирования'))
  const rows = () => screen.getAllByText(/^Down /)
  const count = rows().length
  const pending = idle.mock.calls.at(-1)![0]
  fireEvent.pointerDown(rows()[0])
  // A transition that was already scheduled must not append DOM siblings during the drag.
  await act(async () => { pending({ didTimeout: false, timeRemaining: () => 30 }) })
  expect(rows()).toHaveLength(count)
  fireEvent(window, new Event(event))
  expect(rows()).toHaveLength(ids.length)
})

it('keeps the focused boundary row mounted when play next inserts before it', async () => {
  vi.stubGlobal('requestIdleCallback', () => 1)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const ids = Array.from({ length: 20 }, (_, i) => '1_' + i)
  const browser = await editor(playlist(ids))
  const row = screen.getAllByTestId('track').at(-1)!
  const input = row.querySelector('input')!
  input.focus()
  const next = playlist([...ids.slice(0, 3), '2_1', ...ids.slice(3)])
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: next }) })
  expect(document.activeElement).toBe(input)
  expect(screen.getAllByTestId('track').at(-1)).toBe(row)
})
