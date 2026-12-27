// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, useState, type ReactNode } from 'react'
import { intersectionMockInstance, mockAllIsIntersecting, mockIsIntersecting, resetIntersectionMocking, setupIntersectionMocking } from 'react-intersection-observer/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createChrome } from '../helpers/chrome'

beforeEach(() => {
  createChrome()
  vi.useFakeTimers()
  setupIntersectionMocking(vi.fn)
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true })))
})

afterEach(() => {
  cleanup()
  resetIntersectionMocking()
  vi.useRealTimers()
})

const mount = async (extra: { editMode?: boolean, removed?: boolean, image?: string } = {}, actions: ReactNode = createElement('button', {}, 'Действие')) => {
  const { ConfigProvider, AdaptivityProvider, Platform } = await import('@vkontakte/vkui')
  const { TrackCell } = await import('@/entities/track')
  const view = render(createElement(ConfigProvider, {
    platform: Platform.ANDROID,
    children: createElement(AdaptivityProvider, {
      children: createElement('div', { role: 'list' }, createElement(TrackCell, { title: 'Трек', artist: 'Артист', duration: 180, image: '', trackState: 'normal', onClick: vi.fn(), actions, ...extra }))
    })
  }))
  return { ...view, row: screen.getByRole('listitem') }
}

it('loads a nearby cover before preparing actions and keeps its decoded image across scrolling', async () => {
  const image = 'https://img.invalid/a?size=160x160'
  const { row } = await mount({ image })
  expect(row.querySelector('.vkap_track_cover')).not.toBeNull()
  expect(row.querySelector('img')).toBeNull()
  expect(screen.getByRole('button', { name: 'Воспроизвести Трек' })).toBeTruthy()
  act(() => { mockIsIntersecting(row, true) })
  const thumbnail = row.querySelector('img')
  expect(thumbnail?.src).toBe(image)
  expect(screen.queryByRole('button', { name: 'Действие' })).toBeNull()
  act(() => { vi.advanceTimersByTime(150) })
  expect(screen.getByRole('button', { name: 'Действие' })).toBeTruthy()
  act(() => { mockIsIntersecting(row, false) })
  act(() => { vi.advanceTimersByTime(800) })
  expect(screen.queryByRole('button', { name: 'Действие' })).toBeNull()
  expect(row.querySelector('img')).toBe(thumbnail)
})

it('keeps offscreen track content discoverable and only releases passive actions after a sustained departure', async () => {
  const { row } = await mount()
  expect(screen.getByRole('button', { name: 'Воспроизвести Трек' })).toBeTruthy()
  expect(screen.getByText('Артист')).toBeTruthy()
  expect(row.querySelector('.vkap_track_cover svg')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Действие' })).toBeNull()
  act(() => { mockIsIntersecting(row, true) })
  const overlay = row.querySelector('.vkap_track_cover_overlay')!
  expect(row.querySelector('.vkuiIcon--song_outline_28')).not.toBeNull()
  expect(overlay.querySelector('svg')).toBeNull()
  act(() => { vi.advanceTimersByTime(150) })
  const action = screen.getByRole('button', { name: 'Действие' })
  expect(overlay.querySelector('.vkuiIcon--play_circle_32')).not.toBeNull()
  act(() => { mockIsIntersecting(row, false) })
  act(() => { vi.advanceTimersByTime(749) })
  act(() => { mockIsIntersecting(row, true) })
  act(() => { vi.advanceTimersByTime(750) })
  expect(screen.getByRole('button', { name: 'Действие' })).toBe(action)
  act(() => { mockIsIntersecting(row, false) })
  act(() => { vi.advanceTimersByTime(750) })
  expect(screen.queryByRole('button', { name: 'Действие' })).toBeNull()
  expect(overlay.querySelector('svg')).toBeNull()
  expect(screen.getByRole('button', { name: 'Воспроизвести Трек' })).toBeTruthy()
  act(() => { mockIsIntersecting(row, true) })
  act(() => { vi.advanceTimersByTime(150) })
  expect(screen.getByRole('button', { name: 'Действие' })).not.toBe(action)
})

it('mounts actions on keyboard focus before the next Tab, even without an observer delivery', async () => {
  const { row } = await mount()
  act(() => { screen.getByRole('button', { name: 'Воспроизвести Трек' }).focus() })
  expect(row.querySelector('.vkuiIcon--play_circle_32')).not.toBeNull()
  const action = screen.getByRole('button', { name: 'Действие' })
  act(() => { action.focus() })
  act(() => { mockAllIsIntersecting(true); mockAllIsIntersecting(false) })
  act(() => { vi.advanceTimersByTime(1000) })
  expect(document.activeElement).toBe(action)
})

it.each(['pointerEnter', 'pointerDown'] as const)('prepares actions synchronously on %s', async event => {
  const { row } = await mount()
  act(() => { mockIsIntersecting(row, true) })
  fireEvent[event](screen.getByRole('button', { name: 'Воспроизвести Трек' }))
  expect(row.querySelector('.vkuiIcon--play_circle_32')).not.toBeNull()
  expect(screen.getByRole('button', { name: 'Действие' })).toBeTruthy()
  act(() => { mockAllIsIntersecting(false) })
  act(() => { vi.advanceTimersByTime(1000) })
  expect(screen.queryByRole('button', { name: 'Действие' }) != null).toBe(event === 'pointerDown')
})

it.each([{ editMode: true }, { removed: true }])('keeps editor and restore controls immediately available for %j', async props => {
  const { row } = await mount(props)
  expect(screen.getByRole('button', { name: 'Действие' })).toBeTruthy()
  expect(row.classList.contains('vkap_track_cell_contained')).toBe(!props.editMode)
})

it('retains action state and focus after scrolling away and returning', async () => {
  const Action = () => {
    const [pending, setPending] = useState(false)
    return createElement('button', { onClick: event => { event.stopPropagation(); setPending(true) } }, pending ? 'Сохранение' : 'Действие')
  }
  const { row } = await mount({}, createElement(Action))
  act(() => { mockIsIntersecting(row, true) })
  act(() => { vi.advanceTimersByTime(150) })
  const action = screen.getByRole('button', { name: 'Действие' })
  act(() => { mockIsIntersecting(row, false) })
  fireEvent.click(action)
  act(() => { vi.advanceTimersByTime(1000) })
  expect(screen.getByRole('button', { name: 'Сохранение' })).toBe(action)
  act(() => { action.focus() })
  act(() => { mockAllIsIntersecting(false) })
  act(() => { vi.advanceTimersByTime(1000) })
  act(() => { mockAllIsIntersecting(true) })
  expect(screen.getByRole('button', { name: 'Сохранение' })).toBe(action)
  expect(document.activeElement).toBe(action)
})

it('releases actions even when the row leaves before React commits their preparation', async () => {
  const { row } = await mount()
  act(() => { mockIsIntersecting(row, true) })
  act(() => {
    vi.advanceTimersByTime(150)
    mockIsIntersecting(row, false)
  })
  act(() => { vi.advanceTimersByTime(750) })
  expect(screen.queryByRole('button', { name: 'Действие' })).toBeNull()
})

it('cancels preparation for rows that pass through the viewport during fast scrolling', async () => {
  const { row } = await mount()
  act(() => { mockIsIntersecting(row, true) })
  act(() => { vi.advanceTimersByTime(100) })
  act(() => { mockIsIntersecting(row, false) })
  act(() => { vi.advanceTimersByTime(100) })
  expect(screen.queryByRole('button', { name: 'Действие' })).toBeNull()
  act(() => { mockIsIntersecting(row, true) })
  act(() => { vi.advanceTimersByTime(150) })
  expect(screen.getByRole('button', { name: 'Действие' })).toBeTruthy()
})

it('disconnects the observer and cancels pending preparation on unmount', async () => {
  const actionRender = vi.fn(() => createElement('button', {}, 'Действие'))
  const view = await mount({}, createElement(actionRender))
  const observer = intersectionMockInstance(view.row)
  act(() => { mockIsIntersecting(view.row, true) })
  view.unmount()
  expect(observer.unobserve).toHaveBeenCalledWith(view.row)
  act(() => { vi.advanceTimersByTime(150) })
  expect(actionRender).not.toHaveBeenCalled()
})

it('observes a large vertical playlist as one viewport and follows reordered and hidden rows', async () => {
  const resize = vi.fn()
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor (public callback: () => void) { resize.mockImplementation(callback) }
    observe () {}
    disconnect = disconnect
  })
  const { observeTrackRow } = await import('../../packages/front/src/entities/track/model/observe-track-row')
  const list = document.createElement('div')
  list.className = 'vkap_track_rows'
  const rows = Array.from({ length: 1000 }, () => document.createElement('div'))
  list.append(...rows)
  const panel = document.createElement('div')
  panel.setAttribute('role', 'tabpanel')
  panel.append(list)
  document.body.append(panel)
  let scroll = 0
  let hidden = false
  const rect = (index: number, height: number) => new DOMRect(0, index * 60 - scroll, 700, hidden ? 0 : height)
  list.getBoundingClientRect = () => rect(0, 60000)
  let reads = 0
  rows.forEach(row => {
    row.getBoundingClientRect = () => {
      reads++
      return rect(Array.prototype.indexOf.call(list.children, row), 60)
    }
  })
  const visible = new Set<number>()
  const retained = new Set<number>()
  const cleanups = rows.map((row, index) => observeTrackRow(row, near => {
    if (near === 'release') retained.delete(index)
    else if (near) {
      visible.add(index)
      retained.add(index)
    } else visible.delete(index)
  }))
  const nextFrame = async () => { await vi.advanceTimersByTimeAsync(32) }
  await nextFrame()
  expect(visible.has(0)).toBe(true)
  expect(visible.has(999)).toBe(false)
  expect(reads).toBeLessThan(60)
  reads = 0
  scroll = 59000
  window.dispatchEvent(new Event('scroll'))
  await nextFrame()
  expect(visible.has(999)).toBe(true)
  expect(visible.has(0)).toBe(false)
  expect(reads).toBeLessThan(60)
  list.prepend(rows[999])
  await nextFrame()
  expect(visible.has(999)).toBe(false)
  expect(visible.has(998)).toBe(true)
  hidden = true
  resize()
  await nextFrame()
  expect(visible.size).toBe(0)
  hidden = false
  panel.hidden = true
  const bounds = vi.spyOn(list, 'getBoundingClientRect')
  resize()
  await nextFrame()
  expect(visible.size).toBe(0)
  expect(bounds).not.toHaveBeenCalled()
  panel.hidden = false
  resize()
  await nextFrame()
  expect(visible.has(998)).toBe(true)
  expect(retained.has(0)).toBe(true)
  for (scroll = 56000; scroll >= 26000; scroll -= 900) {
    window.dispatchEvent(new Event('scroll'))
    await nextFrame()
  }
  expect(visible.size).toBeGreaterThan(0)
  expect(retained.has(0)).toBe(false)
  expect(retained.size).toBeLessThan(200)
  expect([...visible].every(index => retained.has(index))).toBe(true)
  cleanups.forEach(stop => { stop() })
  expect(disconnect).toHaveBeenCalledOnce()
  reads = 0
  window.dispatchEvent(new Event('scroll'))
  await nextFrame()
  expect(reads).toBe(0)
  panel.remove()
})
