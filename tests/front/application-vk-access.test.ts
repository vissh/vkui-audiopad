// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { createElement, Profiler, type ReactNode } from 'react'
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
  const { Application, createVkAccessCheck } = await import('@/app/Application')
  return { ...browser, Application, createVkAccessCheck, mount: () => render(createElement(Application)) }
}

it('checks VK access before rendering the popup and shares the pending check with Application', async () => {
  const browser = await setup()
  const permission = deferred<boolean>()
  browser.api.permissions.contains.mockReturnValueOnce(permission.promise)
  const mount = vi.fn((node: ReactNode) => render(node))
  vi.doMock('react-dom/client', () => ({ createRoot: () => ({ render: mount }) }))
  vi.doMock('@/app/usage-counter', () => ({ registerUsageCounter: vi.fn() }))
  const container = document.createElement('div')
  container.id = 'root'
  document.body.append(container)
  try {
    await import('../../packages/front/src/index')
    expect(browser.api.permissions.contains).toHaveBeenCalledBefore(mount)
    expect(browser.api.permissions.contains).toHaveBeenCalledExactlyOnceWith({ origins: ['*://*.vk.ru/*'] })
    expect(screen.getByRole('status', { name: 'Загрузка плеера' })).not.toBeNull()
    expect(browser.api.runtime.sendMessage).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    await act(async () => { permission.resolve(false) })
    expect(await screen.findByRole('dialog', { name: 'Разрешение доступа к VK' })).not.toBeNull()
    expect(browser.api.permissions.contains).toHaveBeenCalledOnce()
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    container.remove()
    vi.doUnmock('react-dom/client')
    vi.doUnmock('@/app/usage-counter')
  }
})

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

it.each([true, false])('ignores a late permission result (%s) after closing and rechecks on the next opening', async allowed => {
  const browser = await setup()
  const previous = deferred<boolean>()
  const current = deferred<boolean>()
  browser.api.permissions.contains.mockReturnValueOnce(previous.promise).mockReturnValueOnce(current.promise)
  const open = () => {
    const initialAccess = browser.createVkAccessCheck()
    const pending = initialAccess.start()
    const view = render(createElement(browser.Application, { initialAccess }))
    return { pending, view }
  }
  const first = open()
  first.view.unmount()
  const second = open()
  await act(async () => { previous.resolve(allowed); await first.pending })
  expect(browser.api.permissions.contains).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('status', { name: 'Загрузка плеера' })).not.toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(browser.api.runtime.sendMessage).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  await act(async () => { current.resolve(false); await second.pending })
  expect(await screen.findByRole('dialog', { name: 'Разрешение доступа к VK' })).not.toBeNull()
})

it.each(['before', 'after'])('starts session verification and restored search when access is granted %s mounting', async timing => {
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
  if (timing === 'before') {
    const initialAccess = browser.createVkAccessCheck()
    const pending = initialAccess.start()
    permission.resolve(true)
    await pending
    expect(browser.api.permissions.contains).toHaveBeenCalledOnce()
    expect(network).not.toHaveBeenCalled()
    const ready: boolean[] = []
    const onRender = () => { ready.push(document.getElementById('vkap-content') != null) }
    render(createElement(Profiler, { id: 'startup', onRender }, createElement(browser.Application, { initialAccess })))
    expect(ready[0]).toBe(true)
  } else {
    browser.mount()
    await waitFor(() => { expect(browser.api.permissions.contains).toHaveBeenCalledOnce() })
    expect(network).not.toHaveBeenCalled()
    await act(async () => { permission.resolve(true) })
  }
  expect(await screen.findByRole('combobox', { name: 'Поиск музыки' })).not.toBeNull()
  await waitFor(() => {
    expect(network.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(expect.arrayContaining(['/', '/al_audio.php', '/method/account.getProfileNavigationInfo']))
  })
  expect(screen.queryByRole('dialog', { name: 'Разрешение доступа к VK' })).toBeNull()
  expect(screen.queryByText('Не удалось проверить подключение к VK')).toBeNull()
})
