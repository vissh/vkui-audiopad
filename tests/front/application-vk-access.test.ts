// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createChrome } from '../helpers/chrome'
import { deferred } from '../helpers/deferred'
import { playlist } from '../helpers/playback'

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('ResizeObserver', class { observe () {} unobserve () {} disconnect () {} })
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true })))
})
afterEach(cleanup)

const setup = async () => {
  const browser = createChrome({
    activeTab: { tab: 'search', value: 'аниме' },
    userId: '1',
    sessionEpoch: 'fixture',
    webToken: { userId: '1', accessToken: 'synthetic', expires: Number.MAX_SAFE_INTEGER, logoutHash: '', error: null },
    currentPlaylist: playlist(['1_1'])
  })
  const { Application } = await import('@/app/Application')
  return { ...browser, mount: () => render(createElement(Application)) }
}

it.each(['denied', 'unavailable'])('keeps startup requests dormant when checking VK access returns %s', async result => {
  const browser = await setup()
  const before = browser.snapshot()
  const permission = deferred<boolean>()
  browser.api.permissions.contains.mockReturnValueOnce(permission.promise)
  browser.mount()
  await waitFor(() => { expect(browser.api.permissions.contains).toHaveBeenCalledWith({ origins: ['*://*.vk.ru/*'] }) })
  expect(screen.getByRole('status', { name: 'Загрузка плеера' })).not.toBeNull()
  expect(browser.api.runtime.sendMessage).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  expect(screen.queryByRole('combobox')).toBeNull()

  await act(async () => {
    if (result === 'denied') permission.resolve(false)
    else permission.reject(new Error('Permission status unavailable'))
  })
  expect(await screen.findByRole('dialog', { name: 'Разрешение доступа к VK' })).not.toBeNull()
  expect(screen.queryByText('Не удалось проверить подключение к VK')).toBeNull()
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(browser.api.runtime.sendMessage).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  expect(browser.snapshot()).toEqual(before)
})

it('starts session verification and restored search after VK access is granted', async () => {
  const browser = await setup()
  const { startSessionService } = await import('../../packages/service-worker/src/session')
  startSessionService()
  const network = vi.fn(async (input: string, options?: RequestInit) => {
    const url = new URL(input)
    if (url.hostname === 'login.vk.ru') return Response.json({ type: 'okay', data: { user_id: 1, access_token: 'synthetic', expires: Number.MAX_SAFE_INTEGER, logout_hash: '' } })
    if (url.pathname === '/method/account.getProfileNavigationInfo') return Response.json({ response: {} })
    if (url.pathname === '/al_audio.php' && options?.body instanceof FormData && options.body.get('section') === 'search') {
      expect(options.body.get('q')).toBe('аниме')
      return Response.json({ payload: [0, ['', { blockIds: [], playlists: [] }]] })
    }
    throw new Error('Unexpected VK request')
  })
  vi.stubGlobal('fetch', network)
  const permission = deferred<boolean>()
  browser.api.permissions.contains.mockReturnValueOnce(permission.promise)
  browser.mount()
  await waitFor(() => { expect(browser.api.permissions.contains).toHaveBeenCalledOnce() })
  expect(network).not.toHaveBeenCalled()

  await act(async () => { permission.resolve(true) })
  expect(await screen.findByRole('combobox', { name: 'Поиск музыки' })).not.toBeNull()
  await waitFor(() => {
    expect(network.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(expect.arrayContaining(['/', '/al_audio.php', '/method/account.getProfileNavigationInfo']))
  })
  expect(screen.queryByRole('dialog', { name: 'Разрешение доступа к VK' })).toBeNull()
  expect(screen.queryByText('Не удалось проверить подключение к VK')).toBeNull()
})
