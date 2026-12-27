// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { createElement, Fragment } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { createChrome } from '../helpers/chrome'
import { track } from '../helpers/playback'

type Subscribe = (notify: () => void) => () => void

afterEach(() => {
  cleanup()
  vi.doUnmock('react')
})

const setup = async () => {
  const browser = createChrome({ activeTrack: track('1_1'), played: false })
  let subscriptions = 0
  let notifications = 0
  // Count store notifications before React skips unchanged snapshots.
  vi.doMock('react', async importOriginal => {
    const react = await importOriginal<typeof import('react')>()
    return {
      ...react,
      useSyncExternalStore: <T>(subscribe: Subscribe, snapshot: () => T) => {
        const observe = react.useCallback((notify: () => void) => {
          subscriptions++
          return subscribe(() => { notifications++; notify() })
        }, [subscribe])
        return react.useSyncExternalStore(observe, snapshot)
      }
    }
  })
  const { useTrackPlayback } = await import('@/entities/active-track')
  const states = new Map<number, string | null>()
  const Probe = ({ id, index }: { id: string, index: number }) => {
    states.set(index, useTrackPlayback(id))
    return null
  }
  const probes = (ids: string[]) => createElement(Fragment, {}, ids.map((id, index) => createElement(Probe, { key: index, id, index })))
  const change = async (values: Record<string, unknown>) => {
    notifications = 0
    await act(async () => { await browser.api.storage.local.set(values) })
    return notifications
  }
  return { change, states, probes, subscriptionCount: () => subscriptions }
}

it('notifies only the active track on pause and the previous and next IDs on selection', async () => {
  const { change, states, probes, subscriptionCount } = await setup()
  const view = render(probes(Array.from({ length: 5000 }, (_, index) => `1_${index + 1}`)))
  expect(await change({ played: true })).toBe(1)
  expect(states.get(0)).toBe('played')
  expect(await change({ activeTrack: { ...track('1_1'), artwork: 'https://img.invalid/fresh' } })).toBe(0)
  expect(await change({ activeTrack: track('1_5000') })).toBe(2)
  expect(states.get(0)).toBeNull()
  expect(states.get(4999)).toBe('played')
  expect(await change({ played: false })).toBe(1)
  expect(states.get(4999)).toBe('paused')
  expect(await change({ activeTrack: null })).toBe(1)
  expect(states.get(4999)).toBeNull()
  expect(await change({ played: true })).toBe(0)
  expect(await change({ activeTrack: track('2_1') })).toBe(0)
  expect(subscriptionCount()).toBe(5000)
  view.unmount()
  expect(await change({ activeTrack: track('1_1') })).toBe(0)
})

it('keeps duplicate observers independent across ID changes, removals and remounts', async () => {
  const { change, states, probes } = await setup()
  const view = render(probes(['1_1', '1_1', '1_1']))
  expect(await change({ played: true })).toBe(3)
  expect([...states.values()]).toEqual(['played', 'played', 'played'])
  view.rerender(probes(['1_1', '1_2']))
  expect(states.get(1)).toBeNull()
  expect(await change({ played: false })).toBe(1)
  expect(states.get(0)).toBe('paused')
  expect(await change({ activeTrack: track('1_2') })).toBe(2)
  expect(states.get(0)).toBeNull()
  expect(states.get(1)).toBe('paused')
  view.rerender(probes([]))
  expect(await change({ played: true })).toBe(0)
  view.rerender(probes(['1_2', '1_2']))
  expect([...states.values()].slice(0, 2)).toEqual(['played', 'played'])
  expect(await change({ activeTrack: null })).toBe(2)
})
