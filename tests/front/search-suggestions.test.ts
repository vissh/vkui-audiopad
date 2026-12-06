// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createChrome } from '../helpers/chrome'
import { controlledFetch } from '../helpers/fetch'

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true })))
})
afterEach(cleanup)

const reply = (...titles: string[]) => Response.json({ response: { suggestions: titles.map(title => ({ title })) } })

const setup = async () => {
  const browser = createChrome({
    userId: '1',
    activeTab: { tab: 'general' },
    webToken: { userId: '1', accessToken: 'synthetic', expires: Number.MAX_SAFE_INTEGER, error: null }
  })
  const network = controlledFetch()
  const { startSessionService } = await import('../../packages/service-worker/src/session')
  startSessionService()
  vi.resetModules()
  const { ConfigProvider, AdaptivityProvider, Platform } = await import('@vkontakte/vkui')
  const { SessionQueryProvider } = await import('@/app/SessionQueryProvider')
  const { SearchInput } = await import('@/features/search')
  render(createElement(SessionQueryProvider, {
    children: createElement(ConfigProvider, { platform: Platform.ANDROID, children: createElement(AdaptivityProvider, { density: 'compact' }, createElement(SearchInput)) })
  }))
  const input = await screen.findByRole<HTMLInputElement>('combobox', { name: 'Поиск музыки' })
  return { ...browser, input, requests: network.requests }
}

it('suggests while typing, preserves input focus and submits the highlighted option on Enter', async () => {
  const { input, requests, snapshot } = await setup()
  expect(requests).toHaveLength(0)
  fireEvent.change(input, { target: { value: 'мел' } })
  expect(requests).toHaveLength(0)
  await waitFor(() => { expect(requests).toHaveLength(1) })
  expect(snapshot().activeTab).toMatchObject({ tab: 'general' })
  expect(new URLSearchParams(String(requests[0].init?.body)).get('query')).toBe('мел')
  await act(async () => { requests[0].resolve(reply('мелодия', 'мелодия сна')) })
  const firstOption = await screen.findByRole('option', { name: 'мелодия' })
  expect(input.value).toBe('мел')
  expect(document.activeElement).toBe(input)
  expect(input.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id)
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  expect(input.getAttribute('aria-activedescendant')).toBe(firstOption.id)
  expect(firstOption.getAttribute('aria-selected')).toBe('true')
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() => { expect(snapshot().activeTab).toMatchObject({ tab: 'search', value: 'мелодия сна' }) })
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('suppresses obsolete and dismissed replies, then still accepts a free search', async () => {
  const { input, requests, snapshot } = await setup()
  fireEvent.change(input, { target: { value: 'мел' } })
  await waitFor(() => { expect(requests).toHaveLength(1) })
  fireEvent.change(input, { target: { value: 'син' } })
  await waitFor(() => { expect(requests).toHaveLength(2) })
  expect(requests[0].init?.signal?.aborted).toBe(true)
  await act(async () => { requests[0].resolve(reply('мелодия')) })
  expect(screen.queryByRole('listbox')).toBeNull()
  fireEvent.keyDown(input, { key: 'Escape' })
  await waitFor(() => { expect(requests[1].init?.signal?.aborted).toBe(true) })
  await act(async () => { requests[1].resolve(reply('синтезатор')) })
  expect(input.value).toBe('син')
  expect(document.activeElement).toBe(input)
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() => { expect(snapshot().activeTab).toMatchObject({ tab: 'search', value: 'син' }) })
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('accepts an inline completion with ArrowRight and submits a clicked suggestion', async () => {
  const { input, requests, snapshot } = await setup()
  fireEvent.change(input, { target: { value: 'мел' } })
  await waitFor(() => { expect(requests).toHaveLength(1) })
  await act(async () => { requests[0].resolve(reply('мелодия', 'мелодия сна')) })
  await screen.findByRole('option', { name: 'мелодия' })
  fireEvent.keyDown(input, { key: 'ArrowRight' })
  expect(input.value).toBe('мелодия')
  expect(snapshot().activeTab).toMatchObject({ tab: 'general' })
  fireEvent.change(input, { target: { value: 'мелод' } })
  await waitFor(() => { expect(requests).toHaveLength(2) })
  await act(async () => { requests[1].resolve(reply('мелодия сна')) })
  fireEvent.click(await screen.findByRole('option', { name: 'мелодия сна' }))
  await waitFor(() => { expect(snapshot().activeTab).toMatchObject({ tab: 'search', value: 'мелодия сна' }) })
})

it('keeps compatible suggestions visible while the prefix changes and closes on blur', async () => {
  const { input, requests, snapshot } = await setup()
  fireEvent.change(input, { target: { value: 'мел' } })
  await waitFor(() => { expect(requests).toHaveLength(1) })
  await act(async () => { requests[0].resolve(reply('мелодия', 'меланхолия')) })
  await screen.findByRole('option', { name: 'меланхолия' })
  const list = screen.getByRole('listbox')

  fireEvent.change(input, { target: { value: 'мело' } })
  expect(screen.getByRole('listbox')).toBe(list)
  expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['мелодия'])
  await waitFor(() => { expect(requests).toHaveLength(2) })
  expect(screen.getByRole('listbox')).toBe(list)
  await act(async () => { requests[1].resolve(reply('мелодия сна')) })
  await screen.findByRole('option', { name: 'мелодия сна' })
  expect(screen.getByRole('listbox')).toBe(list)

  fireEvent.change(input, { target: { value: 'мел' } })
  expect(screen.getByRole('listbox')).toBe(list)
  expect(screen.getByRole('option', { name: 'мелодия сна' })).not.toBeNull()

  act(() => { input.blur() })
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(input.value).toBe('мел')
  expect(snapshot().activeTab).toMatchObject({ tab: 'general' })
})

it('skips single-character suggestions and allows Find after a failed request', async () => {
  const { input, requests, snapshot } = await setup()
  vi.useFakeTimers()
  fireEvent.change(input, { target: { value: 'м' } })
  await act(async () => { await vi.advanceTimersByTimeAsync(300) })
  expect(requests).toHaveLength(0)
  vi.useRealTimers()

  fireEvent.change(input, { target: { value: 'мел' } })
  await waitFor(() => { expect(requests).toHaveLength(1) })
  await act(async () => { requests[0].resolve(new Response('', { status: 503 })) })
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(input.value).toBe('мел')
  expect(snapshot().activeTab).toMatchObject({ tab: 'general' })
  fireEvent.click(screen.getByRole('button', { name: 'Найти' }))
  await waitFor(() => { expect(snapshot().activeTab).toMatchObject({ tab: 'search', value: 'мел' }) })
})
