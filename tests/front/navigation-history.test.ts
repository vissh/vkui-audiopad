// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { commonTypes, commonUtils } from '@vk-audiopad/common'
import { createElement } from 'react'
import { afterEach, expect, it } from 'vitest'
import { createChrome } from '../helpers/chrome'
import { playlist } from '../helpers/playback'

afterEach(cleanup)

it('stores each breadcrumb once when walking through a long catalog', async () => {
  const browser = createChrome({ activeTab: { tab: 'general' } })
  const { openAlbumsPage } = await import('@/shared/model')
  const { get } = browser.api.storage.local
  await get()
  for (let i = 1; i <= 12; i++) {
    openAlbumsPage('Catalog ' + i, 'https://vk.ru/audios' + i)
    const { activeTab } = await get('activeTab')
    expect(activeTab).toMatchObject({ title: 'Catalog ' + i, history: expect.any(Array) })
    expect(JSON.stringify(activeTab).match(/"tab":/g)).toHaveLength(i + 1)
  }
})

it('restores the prefix from legacy and flat breadcrumbs and branches from the selected page', async () => {
  const search = { tab: commonTypes.ContentTab.SEARCH, value: 'Music' }
  const artist = { tab: commonTypes.ContentTab.ARTIST, name: 'Artist', id: '42', history: [search] }
  const albums = { tab: commonTypes.ContentTab.ALBUMS, title: 'Albums', showAllLink: 'albums', history: [search, artist] }
  const browser = createChrome({ activeTab: { tab: 'playlist', playlist: playlist(['1_1']), fromId: '1', history: [search, artist, albums] } })
  const { openPlaylistPage, useActiveTab } = await import('@/shared/model')
  const { History } = await import('../../packages/front/src/widgets/navigation/ui/History')
  const Navigation = () => {
    const activeTab = useActiveTab()
    return commonUtils.isTabWithHistory(activeTab) ? createElement(History, { activeTab }) : null
  }
  render(createElement(Navigation))
  fireEvent.click(await screen.findByRole('button', { name: 'Albums' }))
  const flatArtist = { ...artist, history: [] }
  expect((await browser.api.storage.local.get()).activeTab).toEqual({ ...albums, history: [search, flatArtist] })
  fireEvent.click(screen.getByRole('button', { name: 'Artist' }))
  expect((await browser.api.storage.local.get()).activeTab).toEqual(artist)
  const branch = playlist(['1_2'], 'Another playlist')
  act(() => { openPlaylistPage('1', branch) })
  expect((await browser.api.storage.local.get()).activeTab).toEqual({ tab: 'playlist', playlist: branch, fromId: '1', history: [search, flatArtist] })
  fireEvent.click(screen.getByRole('button', { name: 'Результаты поиска' }))
  expect((await browser.api.storage.local.get()).activeTab).toEqual(search)
})

it('drops remote playlist previews from the current route and legacy breadcrumbs but preserves their request identity', async () => {
  const remote = { ...playlist(['2_10', '2_11'], '10'), ownerId: '2', blockId: 'albums', accessHash: 'hash' }
  const old = { tab: commonTypes.ContentTab.PLAYLIST, playlist: remote, fromId: '1', history: [{ tab: commonTypes.ContentTab.GENERAL }] }
  const browser = createChrome({ activeTab: old })
  const { openPlaylistPage } = await import('@/shared/model')
  await browser.api.storage.local.get()
  openPlaylistPage('1', remote)
  const small = { ...remote, tracks: [] }
  expect((await browser.api.storage.local.get()).activeTab).toEqual({
    ...old, playlist: small, history: [...old.history, { ...old, playlist: small, history: [] }]
  })
  expect(remote.tracks).toHaveLength(2)
})

it.each([{ blockId: '10' }, { blockId: 'radio', isRadio: true }, { blockId: 'mix', isVkMix: true }])('retains immediately playable sources in history for %o', async variant => {
  const browser = createChrome({ activeTab: { tab: 'general' } })
  const { openPlaylistPage, openAlbumsPage } = await import('@/shared/model')
  await browser.api.storage.local.get()
  const source = { ...playlist(['1_1'], '10'), ...variant }
  openPlaylistPage('1', source)
  openAlbumsPage('More', 'albums')
  expect((await browser.api.storage.local.get()).activeTab).toMatchObject({ history: [{ tab: 'general' }, { tab: 'playlist', playlist: source }] })
})
