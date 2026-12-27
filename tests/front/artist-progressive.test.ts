// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { commonTypes, messageValidation } from '@vk-audiopad/common'
import { createChrome } from '../helpers/chrome'
import { deferred } from '../helpers/deferred'

beforeEach(() => {
  createChrome({ userId: '1' })
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('ResizeObserver', class { observe () {} unobserve () {} disconnect () {} })
  vi.stubGlobal('matchMedia', vi.fn((media: string) => ({ matches: false, media, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
})

afterEach(() => {
  cleanup()
  vi.doUnmock('@/features/play-or-pause')
  vi.doUnmock('@/widgets/navigation')
})

const catalog = (artist: string, url = 'https://audio.invalid/track', second = false) => ({
  response: {
    artists: [
      { id: 'different', domain: 'other', photo: [{ width: 2000, url: 'https://images.invalid/wrong' }] },
      { id: 'artist-id', domain: artist, photo: [{ width: 795, url: 'https://images.invalid/small' }, { width: 1590, url: 'https://images.invalid/wide' }] }
    ],
    section: { id: 'section-' + artist, blocks: [{ data_type: 'music_audios', id: 'top', title: 'Top', audios_ids: second ? ['2_10', '2_11'] : ['2_10'] }] },
    audios: (second ? [10, 11] : [10]).map(id => ({
      id,
      owner_id: 2,
      title: id === 10 ? artist : 'Extra',
      artist: 'Artist',
      access_key: 'key',
      duration: 120,
      url: id === 10 ? url : 'https://audio.invalid/extra',
      thumb: { photo_135: 'https://images.invalid/icon', photo_600: 'https://images.invalid/art' }
    }))
  }
})

const legacy = (flags: commonTypes.TrackFlagMask = commonTypes.TrackFlagBit.CAN_ADD, ids = [10], blockId = 'top'): commonTypes.VKApiResponse => {
  const list = ids.map(id => [id, 2, '', id === 10 ? 'First' : 'Extra', 'Artist', 120, null, null, null, null, flags, null, null, 'hash/edit/action/delete/replace/url/restore', 'https://images.invalid/other', '', '', '', null, null, 'code', null, null, null, 'key'])
  return {
    payload: [0, [[`<div data-id="${blockId}" data-type="music_audios"></div>`], {
      blockIds: [blockId],
      playlists: [{ id: 'old', blockId, title: 'Top', ownerId: '2', list }]
    }]]
  }
}

const mount = async (url?: string, second = false) => {
  const { vkApiClient, vkClient } = await import('@vk-audiopad/common')
  const later = deferred<commonTypes.VKApiResponse>()
  const token = vi.spyOn(vkApiClient, 'getArtistCatalog').mockImplementation(async id => catalog(id, url, second))
  const details = vi.spyOn(vkClient, 'request').mockImplementation(async () => later.promise)
  const play = vi.fn()
  vi.doMock('@/features/play-or-pause', async importOriginal => ({ ...await importOriginal<typeof import('@/features/play-or-pause')>(), playOrPause: play }))
  vi.doMock('@/widgets/navigation', () => ({ Navigation: ({ children }: { children: React.ReactNode }) => children }))
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const { ConfigProvider, AdaptivityProvider, Platform } = await import('@vkontakte/vkui')
  const { ArtistResult } = await import('@/pages/artist')
  const client = new QueryClient()
  const tree = (id: string) => createElement(QueryClientProvider, { client, children: createElement(ConfigProvider, { platform: Platform.ANDROID, children: createElement(AdaptivityProvider, { children: id ? createElement(ArtistResult, { userId: '1', artistId: id, artistName: id }) : null }) }) })
  const view = render(tree('First'))
  await waitFor(() => { expect(details).toHaveBeenCalledOnce() })
  return { client, details, token, play, later, open: (id: string) => { view.rerender(tree(id)) } }
}

it('plays from the first artist response, then adopts legacy actions without replacing the trigger or reloading artwork', async () => {
  const { client, token, details, play, later, open } = await mount()
  const title = () => screen.getByRole('button', { name: 'Воспроизвести First' })
  const button = title()
  expect(client.getQueryData(['artist', '1', 'First'])).toMatchObject({ backgroundImage: 'url("https://images.invalid/wide")' })
  act(() => { button.focus() })
  const image = document.querySelector('.vkap_track_cover img')
  expect(image?.getAttribute('src')).toBe('https://images.invalid/icon')
  fireEvent.click(button)
  expect(play).toHaveBeenCalledWith('normal', '2_10', expect.objectContaining({ tracks: [expect.objectContaining({ fromAct: false, accessKey: 'key' })] }))
  expect(messageValidation.isPlaylist(play.mock.calls[0][2])).toBe(true)
  const add = () => screen.queryByRole('button', { name: 'Добавить в мою музыку' })
  expect(add()).toBeNull()
  expect(screen.queryByRole('button', { name: 'Добавить в плейлист' })).toBeNull()
  await act(async () => { later.resolve(legacy()) })
  await waitFor(() => { expect(add()).toBeTruthy() })
  play.mockClear()
  fireEvent.click(title())
  expect(play).toHaveBeenCalledWith('normal', '2_10', expect.objectContaining({ tracks: [expect.objectContaining({ fromAct: true, addHash: 'hash', artwork: 'https://images.invalid/art' })] }))
  expect(messageValidation.isPlaylist(play.mock.calls[0][2])).toBe(true)
  expect(document.activeElement).toBe(button)
  expect(title()).toBe(button)
  expect(document.querySelector('.vkap_track_cover img')).toBe(image)
  open('')
  open('First')
  expect(title()).toBeTruthy()
  expect(token).toHaveBeenCalledOnce()
  expect(details).toHaveBeenCalledOnce()
})

it('keeps unresolved artist tracks unavailable while waiting for the legacy restriction flag', async () => {
  const { later, play } = await mount('', true)
  expect(screen.queryByRole('button', { name: 'Воспроизвести Extra' })).toBeNull()
  await act(async () => { later.resolve(legacy(commonTypes.TrackFlagBit.CLAIMED, [10, 11])) })
  const item = await screen.findByRole<HTMLButtonElement>('button', { name: 'Воспроизвести First' })
  expect(item.disabled).toBe(true)
  fireEvent.click(item)
  expect(play).not.toHaveBeenCalled()
})

it('keeps music after optional details fail and ignores retired artist responses', async () => {
  const { details, open, later, play } = await mount()
  const pending = details.mock.calls[0][2]
  details.mockRejectedValueOnce(new Error('Details unavailable'))
  open('Second')
  await waitFor(() => { expect(details).toHaveBeenCalledTimes(2) })
  expect(pending?.aborted).toBe(true)
  await act(async () => { later.resolve(legacy()) })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Воспроизвести First' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Воспроизвести Second' }))
  expect(play).toHaveBeenCalledWith('normal', '2_10', expect.objectContaining({ tracks: [expect.objectContaining({ title: 'Second' })] }))
})

it('selects only the requested artist and accepts only HTTPS artwork', async () => {
  const { artistBackgroundImage } = await import('@/shared/lib/token-catalog')
  const response = catalog('First')
  expect(artistBackgroundImage(response, 'artist-id')).toBe('url("https://images.invalid/wide")')
  expect(artistBackgroundImage(response, 'missing')).toBe('')
  expect(artistBackgroundImage({ response: { artists: [{ id: 10, photo: [{ url: 'http://images.invalid/insecure' }] }] } }, '10')).toBe('')
})

it('preserves the primary order and enriches the same IDs when the details arrive in reverse order', async () => {
  const { play, later } = await mount(undefined, true)
  const button = screen.getByRole('button', { name: 'Воспроизвести First' })
  act(() => { button.focus() })
  await act(async () => { later.resolve(legacy(commonTypes.TrackFlagBit.CAN_ADD, [11, 10], 'legacy')) })
  await waitFor(() => { expect(screen.getAllByRole('button', { name: 'Добавить в мою музыку' })).toHaveLength(2) })
  expect(document.activeElement).toBe(button)
  fireEvent.click(button)
  expect(play).toHaveBeenCalledWith('normal', '2_10', expect.objectContaining({
    tracks: [expect.objectContaining({ id: '2_10', fromAct: true }), expect.objectContaining({ id: '2_11', fromAct: true })]
  }))
})

it('keeps unresolved tracks disabled if an unrelated playlist has the same title', async () => {
  const { later } = await mount('')
  await act(async () => { later.resolve(legacy(commonTypes.TrackFlagBit.CAN_ADD, [11], 'other')) })
  const button = await screen.findByRole<HTMLButtonElement>('button', { name: 'Воспроизвести First' })
  expect(button.disabled).toBe(true)
  expect(screen.queryByRole('button', { name: 'Воспроизвести Extra' })).toBeNull()
})

it('only exposes confirmed action controls when late metadata disallows a playable preview', async () => {
  const { later, play } = await mount()
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Воспроизвести First' })
  expect(button.disabled).toBe(false)
  const picker = () => screen.queryByRole('button', { name: 'Добавить в плейлист' })
  expect(picker()).toBeNull()
  await act(async () => { later.resolve(legacy(commonTypes.TrackFlagBit.CLAIMED)) })
  await waitFor(() => { expect(button.disabled).toBe(true) })
  fireEvent.click(button)
  expect(play).not.toHaveBeenCalled()
  expect(picker()).toBeNull()
})
