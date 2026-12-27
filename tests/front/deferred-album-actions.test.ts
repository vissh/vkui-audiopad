// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { intersectionMockInstance, mockAllIsIntersecting, mockIsIntersecting, resetIntersectionMocking, setupIntersectionMocking } from 'react-intersection-observer/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { type Album } from '@/shared/types'
import { createChrome } from '../helpers/chrome'
import { deferred } from '../helpers/deferred'
import { playlist } from '../helpers/playback'

beforeEach(() => {
  setupIntersectionMocking(vi.fn)
  vi.stubGlobal('matchMedia', vi.fn((media: string) => ({ matches: false, media, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: () => true })))
  vi.stubGlobal('ResizeObserver', class { observe () {} unobserve () {} disconnect () {} })
})

afterEach(() => {
  cleanup()
  resetIntersectionMocking()
  vi.doUnmock('@vk-audiopad/common')
  vi.doUnmock('@/shared/api')
})

const album = (id: string, ownerId: string): Album => ({
  ...playlist(['1_1'], id),
  ownerId,
  canFollow: ownerId !== '1',
  coverUrl: '',
  gridCoverUrls: [],
  authorName: '',
  authorLine: '',
  infoLine: '',
  trackCount: 1
})

const mount = async (albums: Album[]) => {
  const browser = createChrome({ userId: '1' })
  const getPlaylist = vi.fn(async (ownerId: string, id: string) => ({ ownerId, id, title: id, description: '', count: 1, accessKey: '' }))
  vi.doMock('@vk-audiopad/common', async importOriginal => {
    const original = await importOriginal<typeof import('@vk-audiopad/common')>()
    return { ...original, vkPlaylists: { ...original.vkPlaylists, getPlaylist } }
  })
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const { ConfigProvider, AdaptivityProvider, Platform } = await import('@vkontakte/vkui')
  const { AlbumList } = await import('@/widgets/album-list')
  const client = new QueryClient()
  const view = render(createElement(QueryClientProvider, {
    client,
    children: createElement(ConfigProvider, {
      platform: Platform.ANDROID,
      children: createElement(AdaptivityProvider, {
        children: createElement(AlbumList, { isPending: false, userId: '1', albums })
      })
    })
  }))
  await act(async () => { await browser.api.storage.local.get() })
  return { ...view, getPlaylist, client, browser }
}

const open = (id: string) => screen.getByRole('button', { name: `Открыть «${id}»` })
const cover = (id: string) => open(id).closest('.vkap_album_cover')!
const play = (id: string) => screen.queryByRole('button', { name: `Воспроизвести: ${id}` })

const libraryItem = (id: string) => ({
  id,
  ownerId: '1',
  title: id,
  count: 2,
  editable: true,
  description: '',
  accessKey: '',
  covers: [`https://images.invalid/${id}.jpg`],
  authorName: 'Author',
  authorAvatarUrl: `https://images.invalid/author-${id}.jpg`
})

const mountLibrary = async (length: number) => {
  createChrome({ userId: '1' })
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const { ConfigProvider } = await import('@vkontakte/vkui')
  const { MyPlaylists } = await import('@/features/manage-playlists')
  const client = new QueryClient()
  const renderAction = vi.fn(({ id }: { id: string }) => createElement('button', null, `Play ${id}`))
  const items = Array.from({ length }, (_, i) => libraryItem(String(i + 1)))
  const setItems = (...pages: Array<typeof items>) => client.setQueryData(['ownedPlaylists', '1', 'library'], {
    pages: pages.map(items => ({ items, nextOffset: null })),
    pageParams: pages.map((_, i) => i * 100)
  })
  setItems(items)
  const view = render(createElement(QueryClientProvider, {
    client,
    children: createElement(ConfigProvider, {
      children: createElement(MyPlaylists, { userId: '1', active: true, renderAction })
    })
  }))
  return { ...view, client, renderAction, items, setItems }
}

it('prepares library actions on approach, releases untouched controls and keeps focused actions', async () => {
  const { renderAction } = await mountLibrary(6)
  expect(renderAction).toHaveBeenCalledTimes(4)
  const button = open('5')
  const tile = button.closest('.vkap_playlist_tile_cover')!
  const avatar = () => tile.parentElement?.querySelector<HTMLImageElement>('.vkap_album_author img')
  expect(tile.querySelector('img')).toBeNull()
  expect(avatar()).toBeNull()
  act(() => { mockIsIntersecting(tile, true) })
  const image = tile.querySelector('img')
  expect(image).toBeTruthy()
  expect(avatar()?.src).toBe(libraryItem('5').authorAvatarUrl)
  expect(screen.getByText('Play 5')).toBeTruthy()
  act(() => { mockIsIntersecting(tile, false) })
  expect(tile.querySelector('img')).toBe(image)
  expect(avatar()?.src).toBe(libraryItem('5').authorAvatarUrl)
  expect(screen.queryByText('Play 5')).toBeNull()
  fireEvent.pointerEnter(button)
  const action = screen.getByText('Play 5')
  act(() => { action.focus() })
  act(() => { mockAllIsIntersecting(false) })
  expect(document.activeElement).toBe(action)
  expect(open('5')).toBe(button)
  act(() => { screen.getByRole('button', { name: '6' }).focus() })
  expect(screen.getByText('Play 6')).toBeTruthy()
  expect(open('6').closest('.vkap_playlist_tile_cover')?.querySelector('.vkap_playlist_edit')).toBeTruthy()
})

it('does not transfer the cover focus ring to the horizontal scroll container', async () => {
  await mountLibrary(6)
  const button = open('6')
  const rail = button.closest('.vkuiHorizontalScroll__in')!
  fireEvent.keyDown(document, { key: 'Tab' })
  act(() => { button.focus() })
  expect(document.activeElement).toBe(button)
  expect(rail.classList.contains('vkuistyles__focusVisibleFocused')).toBe(false)
  expect(screen.getByText('Play 6')).toBeTruthy()
  act(() => { button.blur() })
  expect(rail.classList.contains('vkuistyles__focusVisibleFocused')).toBe(false)
})

it('reuses library actions between pages, keeping distinct owners and updating changed items', async () => {
  const { setItems, items, renderAction, client } = await mountLibrary(4)
  const first = open('1')
  act(() => { first.focus() })
  renderAction.mockClear()
  const more = [{ ...libraryItem('1'), ownerId: '2', title: 'Other' }, libraryItem('5')]
  act(() => { setItems(items, more) })
  await screen.findByRole('button', { name: 'Открыть «Other»' })
  expect(document.activeElement).toBe(first)
  expect(renderAction).not.toHaveBeenCalled()
  act(() => { setItems(items, [...more, { ...items[1], title: 'Changed' }]) })
  await screen.findByRole('button', { name: 'Открыть «Changed»' })
  expect(renderAction).toHaveBeenCalledOnce()
  expect(document.querySelectorAll('.vkap_playlist_tile_item')).toHaveLength(6)
  expect(client.isFetching()).toBe(0)
})

it.each(['grid', 'library'])('mounts a large cached %s incrementally without losing access to the first album', async kind => {
  let resume: (() => void) | undefined
  vi.stubGlobal('requestIdleCallback', (fn: () => void) => { resume = fn; return 1 })
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const total = 150
  if (kind === 'library') await mountLibrary(total)
  else {
    createChrome({ userId: '1' })
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
    const { ConfigProvider } = await import('@vkontakte/vkui')
    const { Albums } = await import('@/pages/albums')
    const client = new QueryClient()
    const albums = Array.from({ length: total }, (_, i) => album(String(i + 1), '2'))
    client.setQueryData(['albums', '1', 'test'], {
      nextFrom: 'next', sectionId: 'one', blocks: [{ dataType: 'albums', albums }]
    })
    render(createElement(QueryClientProvider, {
      client,
      children: createElement(ConfigProvider, {
        children: createElement(Albums, { userId: '1', showAllLink: 'test' })
      })
    }))
  }
  const buttons = () => document.querySelectorAll<HTMLButtonElement>('.vkap_album_cover_button')
  expect(buttons().length).toBe(24)
  expect(screen.queryByText('Показать ещё')).toBeNull()
  const first = buttons()[0]
  act(() => { first.focus() })
  expect(resume).toBeTypeOf('function')
  await act(async () => { resume?.() })
  expect(buttons()).toHaveLength(total)
  expect(document.activeElement).toBe(first)
  if (kind === 'grid') expect(screen.getByText('Показать ещё')).toBeTruthy()
})

it('starts the first grid covers immediately, loads the rest nearby and keeps them on scroll back', async () => {
  await mount(Array.from({ length: 6 }, (_, i) => ({
    ...album(String(i), '2'),
    coverUrl: `https://images.invalid/${i}.jpg`,
    gridCoverSrcSet: `https://images.invalid/${i}.jpg 300w, https://images.invalid/${i}-large.jpg 600w`
  })))
  expect(cover('0').querySelector('img')?.getAttribute('loading')).toBe('eager')
  expect(cover('3').querySelector('img')).toBeTruthy()
  const distant = cover('4')
  const button = open('4')
  expect(distant.querySelector('img')).toBeNull()
  act(() => { mockIsIntersecting(distant, true) })
  const img = distant.querySelector('img')!
  expect(img.getAttribute('sizes')).toBe('144px')
  expect(img.getAttribute('loading')).toBe('lazy')
  act(() => { mockIsIntersecting(distant, false) })
  expect(distant.querySelector('img')).toBe(img)
  expect(open('4')).toBe(button)
  act(() => { open('5').focus() })
  expect(cover('5').querySelector('img')).toBeTruthy()
})

it('defers collage backgrounds without replacing the focused button or hiding seen tiles', async () => {
  const gridCoverUrls = ['https://images.invalid/1', 'https://images.invalid/2']
  await mount(Array.from({ length: 6 }, (_, i) => ({ ...album(String(i), '2'), gridCoverUrls })))
  const tiles = (id: string) => cover(id).querySelectorAll('[style*="background-image"]')
  const button = open('4')
  expect(tiles('0')).toHaveLength(2)
  expect(tiles('4')).toHaveLength(0)
  act(() => { mockIsIntersecting(cover('4'), true) })
  expect(tiles('4')).toHaveLength(2)
  act(() => { mockIsIntersecting(cover('4'), false) })
  expect(tiles('4')).toHaveLength(2)
  expect(open('4')).toBe(button)
  act(() => { open('5').focus() })
  expect(tiles('5')).toHaveLength(2)
})

it('keeps the lead banner eager and requests distant original artwork once on approach', async () => {
  const { CatalogTiles } = await import('@/shared/ui/catalog-tiles')
  const items = Array.from({ length: 4 }, (_, i) => ({
    id: String(i), title: `Banner ${i}`, subtitle: '', href: '', image: `https://images.invalid/${i}.jpg`, colors: [], foreground: false
  }))
  const view = render(createElement(CatalogTiles, { items, layout: 'banners', onSelect: vi.fn() }))
  const banners = view.container.querySelectorAll('.vkap_catalog_banner img')
  expect(banners[0].getAttribute('fetchpriority')).toBe('high')
  expect(banners[0].getAttribute('loading')).toBe('eager')
  expect(banners[1].hasAttribute('fetchpriority')).toBe(false)
  expect(banners[2].hasAttribute('src')).toBe(false)
  act(() => { mockIsIntersecting(banners[2], true) })
  expect(banners[2].getAttribute('src')).toBe(items[2].image)
  expect(banners[3].hasAttribute('src')).toBe(false)
})

it('prepares distant category backgrounds without replacing their controls', async () => {
  const { CatalogTiles } = await import('@/shared/ui/catalog-tiles')
  const item = { id: 'item', title: 'Category', subtitle: '', href: '', image: 'https://images.invalid/category.jpg', colors: [], foreground: false }
  const onSelect = vi.fn()
  const view = render(createElement(CatalogTiles, { items: [item], layout: 'categories', onSelect }))
  const button = screen.getByRole('button', { name: item.title })
  const background = view.container.querySelector('.vkap_catalog_tile img')!
  expect(background.hasAttribute('src')).toBe(false)
  act(() => { mockIsIntersecting(background, true) })
  expect(background.getAttribute('src')).toBe(item.image)
  expect(screen.getByRole('button', { name: item.title })).toBe(button)
  fireEvent.click(button)
  expect(onSelect).toHaveBeenCalledWith(item)
})

it('prepares offscreen recommendation artwork on approach or focus and keeps it on return', async () => {
  const { RecommendedPlaylist } = await import('@/entities/recommended-playlist')
  const coverUrl = 'https://images.invalid/background.jpg'
  const card = (id: string) => createElement(RecommendedPlaylist, { key: id, album: { ...album(id, '2'), coverUrl }, onClick: vi.fn(), action: null })
  const view = render(createElement('ul', {}, card('one'), card('two')))
  const [one, two] = Array.from(view.container.querySelectorAll<HTMLElement>('.vkap_recommended_playlist'))
  expect(one.style.backgroundImage).toBe('')
  expect(two.style.backgroundImage).toBe('')
  act(() => { mockIsIntersecting(one, true) })
  expect(one.style.backgroundImage).toContain(coverUrl)
  const button = screen.getByRole('button', { name: 'two' })
  act(() => { button.focus() })
  expect(document.activeElement).toBe(button)
  expect(two.style.backgroundImage).toContain(coverUrl)
  act(() => { button.blur() })
  expect(two.style.backgroundImage).toContain(coverUrl)
})

it('loads listening artwork on focus without fetching previews for an album with tracks', async () => {
  createChrome({ userId: '1' })
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const { ConfigProvider } = await import('@vkontakte/vkui')
  const { ListeningGallery } = await import('../../packages/front/src/widgets/catalog-gallery/ui/ListeningGallery')
  const coverUrl = 'https://images.invalid/listening.jpg'
  const source = { ...album('10', '2'), coverUrl }
  const client = new QueryClient()
  const view = render(createElement(QueryClientProvider, {
    client,
    children: createElement(ConfigProvider, {
      children: createElement(ListeningGallery, { userId: '1', title: 'Listening', albums: [source], showAllLink: '' })
    })
  }))
  const cover = view.container.querySelector('.vkap_listening_cover')!
  expect(cover.querySelector('img')).toBeNull()
  const opener = cover.querySelector<HTMLButtonElement>('.vkap_album_cover_button')!
  act(() => { opener.focus() })
  expect(cover.querySelector('img')?.src).toBe(coverUrl)
  expect(document.activeElement).toBe(opener)
  expect(client.isFetching()).toBe(0)
})

it('prepares only nearby albums and never creates edit queries for other owners', async () => {
  const { getPlaylist, client, unmount } = await mount([album('10', '1'), album('11', '1'), album('12', '2')])
  const distant = cover('11')
  const observer = intersectionMockInstance(distant)
  expect(play('10')).toBeNull()
  expect(getPlaylist).not.toHaveBeenCalled()
  act(() => { mockIsIntersecting(cover('12'), true) })
  expect(play('12')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Добавить плейлист в мою музыку' })).toBeTruthy()
  expect(client.getQueryCache().findAll({ queryKey: ['editablePlaylist'] })).toHaveLength(0)
  act(() => { mockIsIntersecting(cover('12'), false) })
  expect(play('12')).toBeNull()
  act(() => { mockIsIntersecting(cover('10'), true) })
  const edit = await screen.findByRole('button', { name: 'Редактировать плейлист' })
  act(() => { mockAllIsIntersecting(false) })
  expect(screen.getByRole('button', { name: 'Редактировать плейлист' })).toBe(edit)
  expect(getPlaylist).toHaveBeenCalledExactlyOnceWith('1', '10', expect.any(AbortSignal))
  expect(play('11')).toBeNull()
  unmount()
  expect(observer.unobserve).toHaveBeenCalledWith(distant)
})

it.each(['pointerEnter', 'pointerDown', 'focusCover', 'focusTitle'] as const)('shows actions on %s before observer delivery, including reverse keyboard navigation', async event => {
  await mount([album('12', '2')])
  const button = open('12')
  expect(play('12')).toBeNull()
  if (event === 'focusCover') act(() => { button.focus() })
  else if (event === 'focusTitle') act(() => { screen.getByRole('button', { name: '12' }).focus() })
  else fireEvent[event](button)
  const action = play('12')!
  expect(button.nextElementSibling?.contains(action)).toBe(true)
  act(() => { action.focus() })
  act(() => { mockAllIsIntersecting(false) })
  expect(document.activeElement).toBe(action)
})

it('keeps pending playback alive when its album scrolls away', async () => {
  const pending = deferred<{ playlist: Album }>()
  const fetchPlaylist = vi.fn((_source: unknown, _signal: AbortSignal) => pending.promise)
  vi.doMock('@/shared/api', () => ({ fetchPlaylist }))
  const source = album('12', '2')
  const { browser } = await mount([source])
  act(() => { mockIsIntersecting(cover('12'), true) })
  const button = play('12')!
  fireEvent.click(button)
  act(() => { mockAllIsIntersecting(false) })
  expect(play('12')).toBe(button)
  expect(button.getAttribute('aria-busy')).toBe('true')
  expect(fetchPlaylist.mock.calls[0][1].aborted).toBe(false)
  await act(async () => { pending.resolve({ playlist: source }) })
  expect(browser.api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'active-track', playlist: source }))
})

it.each(['no observer', 'no hover'])('keeps controls immediately available with %s', async mode => {
  if (mode === 'no observer') vi.stubGlobal('IntersectionObserver', undefined)
  else {
    const mediaQuery = matchMedia
    vi.stubGlobal('matchMedia', (media: string) => ({ ...mediaQuery(media), matches: media === '(hover: none)' }))
  }
  await mount([album('12', '2')])
  expect(play('12')).toBeTruthy()
  expect(screen.getByLabelText('Треков: 1')).toBeTruthy()
})

it('reuses fresh previews and edit permissions on return and refreshes both after a playlist edit', async () => {
  createChrome({ userId: '1' })
  const source = album('10', '1')
  const getPlaylist = vi.fn(async () => ({ id: '10', ownerId: '1', title: 'Owned', description: '', count: 1, accessKey: '' }))
  const fetchPlaylist = vi.fn(async () => ({ playlist: source }))
  vi.doMock('@vk-audiopad/common', async importOriginal => {
    const original = await importOriginal<typeof import('@vk-audiopad/common')>()
    return { ...original, vkPlaylists: { ...original.vkPlaylists, getPlaylist } }
  })
  vi.doMock('@/shared/api', async importOriginal => ({ ...await importOriginal<typeof import('@/shared/api')>(), fetchPlaylist }))
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const { ConfigProvider } = await import('@vkontakte/vkui')
  const { EditPlaylistButton } = await import('@/features/manage-playlists')
  const { useRefreshPlaylists } = await import('../../packages/front/src/features/manage-playlists/api/playlists')
  const { ListeningGallery } = await import('../../packages/front/src/widgets/catalog-gallery/ui/ListeningGallery')
  const client = new QueryClient()
  const Refresh = () => createElement('button', { onClick: useRefreshPlaylists('1') }, 'Refresh')
  const tree = () => createElement(QueryClientProvider, {
    client,
    children: createElement(ConfigProvider, null,
      createElement(EditPlaylistButton, { userId: '1', playlist: source }),
      createElement(ListeningGallery, { userId: '1', title: 'Listening', albums: [{ ...source, tracks: [] }], showAllLink: '' }),
      createElement(Refresh))
  })
  const show = async () => {
    const view = render(tree())
    await act(async () => { mockAllIsIntersecting(true) })
    await screen.findByRole('button', { name: 'Редактировать плейлист' })
    return view
  }
  const first = await show()
  expect(getPlaylist).toHaveBeenCalledOnce()
  expect(fetchPlaylist).toHaveBeenCalledOnce()
  first.unmount()
  await show()
  expect(getPlaylist).toHaveBeenCalledOnce()
  expect(fetchPlaylist).toHaveBeenCalledOnce()
  await act(async () => { fireEvent.click(screen.getByText('Refresh')) })
  expect(getPlaylist).toHaveBeenCalledTimes(2)
  expect(fetchPlaylist).toHaveBeenCalledTimes(2)
})
