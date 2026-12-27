// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createChrome } from '../helpers/chrome'
import { playlist } from '../helpers/playback'
import { deferred } from '../helpers/deferred'

afterEach(() => { cleanup() })

it.each(['event', 'removal', 'local'])('does not overwrite a newer %s with a delayed initial read', async change => {
  const browser = createChrome({ volume: 0.2 })
  const read = browser.api.storage.local.get.getMockImplementation()!
  const release = deferred<void>()
  browser.api.storage.local.get.mockImplementationOnce(async (keys, callback) => {
    const items = await read(keys)
    await release.promise
    callback?.(items)
    return items
  })
  const { storageAtom, flushStorageReads } = await import('@/shared/lib/atom')
  const ready = vi.fn()
  const value = storageAtom({ key: 'volume', initial: 0, compareObjects: false, onReady: ready })
  flushStorageReads()
  await browser.api.storage.local.get()
  if (change === 'local') value.set(0.8)
  else if (change === 'event') await browser.api.storage.local.set({ volume: 0.8 })
  else await browser.api.storage.local.remove('volume')
  release.resolve()
  await vi.waitFor(() => { expect(ready).toHaveBeenCalledOnce() })
  expect(value.get()).toBe(change === 'removal' ? 0 : 0.8)
})

it('recovers from an initial read failure and rolls back a failed optimistic write', async () => {
  const browser = createChrome({ volume: 0.2 })
  const { storageAtom } = await import('@/shared/lib/atom')
  browser.failNextStorageOperation('Read unavailable')
  const ready = vi.fn()
  const value = storageAtom({ key: 'volume', initial: 0, compareObjects: false, onReady: ready })
  await vi.waitFor(() => { expect(ready).toHaveBeenCalledOnce() })
  browser.failNextStorageOperation('Quota exceeded')
  value.set(0.8)
  await vi.waitFor(() => { expect(value.get()).toBe(0.2) })
  expect(browser.snapshot().volume).toBe(0.2)
})

it('hydrates a React subscriber and synchronizes local and external storage changes', async () => {
  const browser = createChrome({ volume: 0.4 })
  const { storageAtom, useAtom } = await import('@/shared/lib/atom')
  const volume = storageAtom({ key: 'volume', initial: 0, compareObjects: false })
  const { result, unmount } = renderHook(() => useAtom(volume))
  await act(async () => { await browser.api.storage.local.get('volume') })
  expect(result.current[0]).toBe(0.4)
  await act(async () => { await browser.api.storage.local.set({ volume: 0.9 }) })
  expect(result.current[0]).toBe(0.9)
  act(() => { result.current[1](0.2) })
  await act(async () => { await browser.api.storage.local.get('volume') })
  expect(browser.snapshot().volume).toBe(0.2)
  await act(async () => { await browser.api.storage.local.remove('volume') })
  expect(result.current[0]).toBe(0)
  unmount()
})

it('unsubscribes a React listener after unmount', async () => {
  createChrome()
  const { atom, useAtomValue } = await import('@/shared/lib/atom')
  const state = atom(0)
  let renders = 0
  const { result, unmount } = renderHook(() => {
    renders++
    return useAtomValue(state)
  })
  act(() => { state.set(1) })
  expect(result.current).toBe(1)
  unmount()
  const before = renders
  state.set(2)
  expect(renders).toBe(before)
})

it('observes playlist order changes when identity and length stay unchanged', async () => {
  const browser = createChrome({ currentPlaylist: playlist(['A', 'B']) })
  const { useCurrentPlaylist } = await import('@/entities/active-track')
  const { result } = renderHook(() => useCurrentPlaylist('rows'))
  await act(async () => { await browser.api.storage.local.get() })
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: playlist(['B', 'A']) }) })
  expect(result.current?.tracks.map(track => track.id)).toEqual(['B', 'A'])
})

it('shares unchanged queue rows in the stored snapshot while retaining external event identity', async () => {
  const browser = createChrome({ currentPlaylist: playlist(['A', 'B']) })
  const { useCurrentPlaylist } = await import('@/entities/active-track')
  const page = renderHook(() => useCurrentPlaylist('rows'))
  const observer = renderHook(useCurrentPlaylist)
  await act(async () => { await browser.api.storage.local.get() })
  const first = page.result.current!
  const clone = structuredClone(first)
  act(() => { browser.api.storage.local.onChanged.emit({ currentPlaylist: { newValue: clone } }, 'local') })
  expect(page.result.current).toBe(observer.result.current)
  expect(page.result.current).not.toBe(first)
  expect(page.result.current?.tracks).toBe(first.tracks)
  expect(clone.tracks[0]).not.toBe(first.tracks[0])

  const next = playlist(['A', 'B', 'C'])
  next.tracks[1].artwork = 'https://images.invalid/new'
  next.tracks[1].mainArtists = [{ id: 'artist', name: 'Updated' }]
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: next }) })
  expect(page.result.current).toBe(observer.result.current)
  expect(page.result.current).toEqual(next)
  expect(page.result.current?.tracks[0]).toBe(first.tracks[0])
  expect(page.result.current?.tracks[1]).not.toBe(first.tracks[1])
  expect(first.tracks[1].mainArtists).toEqual([])
  await act(async () => { await browser.api.storage.local.set({ currentPlaylist: { ...next, ownerId: 'other' } }) })
  expect(page.result.current?.tracks[0]).not.toBe(first.tracks[0])
  await act(async () => { await browser.api.storage.local.remove('currentPlaylist') })
  expect(page.result.current).toBeNull()
})

it('skips sharing before the first queue list mounts and after the last one unmounts', async () => {
  const browser = createChrome({ currentPlaylist: playlist(['A']) })
  const { useCurrentPlaylist } = await import('@/entities/active-track')
  const observer = renderHook(useCurrentPlaylist)
  await act(async () => { await browser.api.storage.local.get() })
  const receiveClone = () => {
    const next = structuredClone(observer.result.current!)
    act(() => { browser.api.storage.local.onChanged.emit({ currentPlaylist: { newValue: next } }, 'local') })
    return observer.result.current!.tracks
  }
  const initial = observer.result.current!.tracks
  const before = receiveClone()
  expect(before).not.toBe(initial)
  const first = renderHook(() => useCurrentPlaylist('rows'))
  const second = renderHook(() => useCurrentPlaylist('rows'))
  expect(receiveClone()).toBe(before)
  first.unmount()
  expect(receiveClone()).toBe(before)
  second.unmount()
  expect(receiveClone()).not.toBe(before)
})

it('applies storage sharing only to accepted external values, leaving local writes unchanged', async () => {
  const browser = createChrome()
  const { storageAtom } = await import('@/shared/lib/atom')
  const shareFromStorage = vi.fn((_previous: { id: number }, next: { id: number }) => ({ ...next }))
  const state = storageAtom({ key: 'example', initial: { id: 0 }, compareObjects: (a, b) => a?.id === b?.id, shareFromStorage })
  const local = { id: 1 }
  state.set(local)
  await browser.api.storage.local.get()
  expect(state.get()).toBe(local)
  expect(shareFromStorage).not.toHaveBeenCalled()
  const next = { id: 2 }
  await browser.api.storage.local.set({ example: next })
  expect(shareFromStorage).toHaveBeenCalledExactlyOnceWith(local, next)
  expect(state.get()).toBe(shareFromStorage.mock.results[0].value)
})

it('hydrates concurrently created atoms with one key-limited read and reads later atoms afresh', async () => {
  const browser = createChrome({ volume: 0.4, repeat: 2, privateUnused: 'not requested' })
  const { storageAtom } = await import('@/shared/lib/atom')
  const volume = storageAtom({ key: 'volume', initial: 0, compareObjects: false })
  const repeat = storageAtom({ key: 'repeat', initial: 0, compareObjects: false })
  await vi.waitFor(() => { expect(volume.get()).toBe(0.4) })
  expect(repeat.get()).toBe(2)
  expect(browser.api.storage.local.get).toHaveBeenCalledExactlyOnceWith(['volume', 'repeat'])
  await browser.api.storage.local.set({ repeat: 1 })
  const later = storageAtom({ key: 'repeat', initial: 0, compareObjects: false })
  await vi.waitFor(() => { expect(later.get()).toBe(1) })
  expect(browser.api.storage.local.get).toHaveBeenCalledTimes(2)
})

it('keeps an explicit default write while hydrating another atom from the same delayed batch', async () => {
  const browser = createChrome({ volume: 0.4, repeat: 2 })
  const initial = deferred<Record<string, unknown>>()
  browser.api.storage.local.get.mockImplementationOnce(() => initial.promise)
  const { storageAtom } = await import('@/shared/lib/atom')
  const ready = vi.fn()
  const volume = storageAtom({ key: 'volume', initial: 0, compareObjects: false, onReady: ready })
  const repeat = storageAtom({ key: 'repeat', initial: 0, compareObjects: false, onReady: ready })
  await vi.waitFor(() => { expect(browser.api.storage.local.get).toHaveBeenCalledExactlyOnceWith(['volume', 'repeat']) })
  volume.set(0)
  await vi.waitFor(() => { expect(browser.snapshot().volume).toBe(0) })
  initial.resolve({ volume: 0.4, repeat: 2 })
  await vi.waitFor(() => { expect(ready).toHaveBeenCalledTimes(2) })
  expect(volume.get()).toBe(0)
  expect(repeat.get()).toBe(2)
})

it('completes every atom after a shared read failure and allows a later fresh read', async () => {
  const browser = createChrome({ volume: 0.4, repeat: 2 })
  const { storageAtom } = await import('@/shared/lib/atom')
  const ready = vi.fn()
  browser.failNextStorageOperation('Read unavailable')
  const volume = storageAtom({ key: 'volume', initial: 0, compareObjects: false, onReady: ready })
  const repeat = storageAtom({ key: 'repeat', initial: 0, compareObjects: false, onReady: ready })
  await vi.waitFor(() => { expect(ready).toHaveBeenCalledTimes(2) })
  expect(volume.get()).toBe(0)
  expect(repeat.get()).toBe(0)
  const later = storageAtom({ key: 'volume', initial: 0, compareObjects: false })
  await vi.waitFor(() => { expect(later.get()).toBe(0.4) })
  expect(browser.api.storage.local.get).toHaveBeenCalledTimes(2)
})

it('flushes startup reads before rendering without scheduling an extra empty read', async () => {
  const browser = createChrome({ volume: 0.4, repeat: 2 })
  const { storageAtom, flushStorageReads } = await import('@/shared/lib/atom')
  storageAtom({ key: 'volume', initial: 0, compareObjects: false })
  storageAtom({ key: 'repeat', initial: 0, compareObjects: false })
  flushStorageReads()
  expect(browser.api.storage.local.get).toHaveBeenCalledExactlyOnceWith(['volume', 'repeat'])
  await Promise.resolve()
  expect(browser.api.storage.local.get).toHaveBeenCalledOnce()
})
