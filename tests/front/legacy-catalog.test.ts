// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { commonTypes, converter, vkClient } from '@vk-audiopad/common'
import { fetchSearchTracks } from '@/pages/search-result/api/fetchers'
import { toAlbum, toTitlePlaylist } from '@/shared/lib/cast-to-types'
import { getArtistDetails, getCatalogBlocks } from '@/shared/lib/catalog-block'
import { parseCatalogBlocks } from '@/shared/lib/parse-html-block'

const source = () => {
  const tuple: commonTypes.JSONValue[] = []
  tuple[commonTypes.AudioTupleIndex.ID] = 10
  tuple[commonTypes.AudioTupleIndex.OWNER_ID] = 2
  tuple[commonTypes.AudioTupleIndex.TITLE] = 'Track'
  tuple[commonTypes.AudioTupleIndex.MAIN_ARTISTS] = [{ id: 'artist', name: 'Artist' }]
  tuple[commonTypes.AudioTupleIndex.HASHES] = ''
  return {
    id: '50',
    ownerId: '2',
    blockId: 'tracks',
    title: 'First &amp; second',
    list: [tuple],
    is_generated_playlist: true,
    authorLine: '<a href="/artist/artist">Artist</a>',
    infoLine: 'Original',
    coverUrl: 'https://images.invalid/cover.jpg'
  }
}

it('decodes a legacy playlist once while keeping its track, recommendation and album metadata independent', () => {
  const raw = source()
  const expectedPlaylist = toTitlePlaylist(raw)
  const [expectedAlbum] = [raw].map(toAlbum)
  const convert = vi.spyOn(converter, 'toTracksItems')
  const html = `<div class="CatalogBlock--divided">
    <div data-id="tracks" data-type="music_audios"></div>
    <div data-id="albums" data-type="music_playlists">
      <div data-id="2_50"><span class="audio_pl__year_subtitle">2026</span></div>
    </div>
  </div>`
  const [tracks, recommendations, albums] = getCatalogBlocks({ payload: [0, [html, { blockIds: ['tracks', 'albums'], playlists: [raw] }]] })
  expect(convert).toHaveBeenCalledOnce()
  if (tracks.dataType !== 'tracks' || recommendations.dataType !== 'recommendations' || albums.dataType !== 'albums') throw new Error('Unexpected legacy blocks')
  expect(tracks.playlist).toEqual(expectedPlaylist)
  expect(recommendations.albums).toEqual([expectedAlbum])
  expect(albums.albums).toEqual([{ ...expectedAlbum, blockId: 'albums', infoLine: '2026' }])
  const card = albums.albums[0]
  card.gridCoverUrls.pop()
  card.authorArtists![0].name = 'Changed'
  card.tracks[0].mainArtists[0].name = 'Changed'
  card.tracks.pop()
  expect(recommendations.albums).toEqual([expectedAlbum])
  recommendations.albums[0].tracks[0].title = 'Changed'
  expect(tracks.playlist).toEqual(expectedPlaylist)
})

it('skips album markup and duplicate conversions for a track-only source', () => {
  const raw = { ...source(), is_generated_playlist: false }
  const parse = vi.spyOn(DOMParser.prototype, 'parseFromString')
  const convert = vi.spyOn(converter, 'toTracksItems')
  const html = '<div data-id="tracks" data-type="music_audios"></div>'
  const unrelated = { ...raw, blockId: 'not-displayed', id: '300' }
  const blocks = getCatalogBlocks({ payload: [0, [html, { blockIds: ['tracks'], playlists: [unrelated, raw] }]] })
  expect(blocks).toMatchObject([{ dataType: 'tracks', playlist: { title: 'First & second', tracks: [{ id: '2_10' }] } }])
  expect(convert).toHaveBeenCalledOnce()
  expect(parse).not.toHaveBeenCalledWith(raw.authorLine, 'text/html')
})

it('preserves response order, exact ID matching and the first occurrence when indexing the detached document', () => {
  const html = `<div><span class="CatalogBlock__title">First</span></div>
    <section><div data-id="1" data-type="music_audios"></div></section>
    <div class="CatalogBlock--divided"><span class="CatalogBlock__title">Second</span>
      <div data-id="music:album" data-type="music_playlists"></div>
      <div data-id="1" data-type="music_playlists"></div>
    </div>`
  expect(parseCatalogBlocks(['music:album', 'missing', '1'], html)).toMatchObject([
    { blockId: 'music:album', title: 'Second', dataType: 'albums' },
    { blockId: '1', title: 'First', dataType: 'tracks' }
  ])
})

it('keeps generated entries in source order and uses the last non-empty track block for repeated IDs', () => {
  const first = source()
  const second = { ...source(), title: 'Second' }
  const empty = { ...source(), title: 'Empty', list: [] }
  const html = '<div data-id="tracks" data-type="music_audios"></div>'
  const blocks = getCatalogBlocks({ payload: [0, [html, { blockIds: ['tracks'], playlists: [first, second, empty] }]] })
  expect(blocks).toMatchObject([
    { dataType: 'tracks', playlist: { title: 'Second' } },
    { dataType: 'recommendations', albums: [{ title: 'First & second' }, { title: 'Second' }, { title: 'Empty' }] }
  ])
})

it('reads the artist cover and ordered track blocks from one inert document without converting albums', () => {
  const parse = vi.spyOn(DOMParser.prototype, 'parseFromString')
  const convert = vi.spyOn(converter, 'toTracksItems')
  const first = { ...source(), title: 'Tracks' }
  const last = { ...first, title: 'Final' }
  const radio = { ...first, blockId: 'radio', type: 'radio' }
  const album = { ...first, blockId: 'albums', id: '60' }
  const html = [
    '<div class="MusicAuthor_block__cover" onclick="event()" style="background-image:url(https://images.invalid/artist.jpg)"></div>',
    '<div data-id="tracks" data-type="music_audios"></div><div data-id="radio" data-type="radiostations"></div>',
    '<div data-id="albums" data-type="music_playlists"><div data-id="2_60"></div></div><div data-id="albums" data-type="music_audios"></div>'
  ]
  const payload = {
    blockIds: ['missing', 'radio', 'albums', 'tracks'],
    playlists: [first, radio, album, last, { ...last, list: [] }]
  }
  const details = getArtistDetails({ payload: [0, [html, payload]] })
  expect(details.backgroundImage).toContain('https://images.invalid/artist.jpg')
  expect(details.blocks).toMatchObject([
    { blockId: 'radio', dataType: 'tracks', playlist: { isRadio: true, title: 'Радиостанции' } },
    { blockId: 'tracks', dataType: 'tracks', playlist: { title: 'Final', tracks: [{ id: '2_10' }] } }
  ])
  expect(convert).not.toHaveBeenCalledWith(album)
  expect(parse).toHaveBeenCalledOnce()
  expect(parse.mock.calls[0][0]).toContain('data-vkap-inert-onclick')
})

it('preserves an artist cover when optional track metadata is damaged and ignores unrelated later covers', () => {
  const cover = '<div class="MusicAuthor_block__cover" style="background-image:linear-gradient(red, blue)"></div>'
  const html = '<div data-id="tracks" data-type="music_audios"></div>'
  const broken = { blockIds: ['tracks'], playlists: [{ ...source(), list: null }] }
  const expected = new DOMParser().parseFromString(cover, 'text/html').querySelector<HTMLElement>('div')!.style.backgroundImage
  expect(expected).not.toBe('')
  expect(getArtistDetails({ payload: [0, [[cover, html], broken]] })).toEqual({ backgroundImage: expected, blocks: [] })
  expect(getArtistDetails({ payload: [0, [[html, cover], { blockIds: [], playlists: [] }]] })).toEqual({ backgroundImage: '', blocks: [] })
})

it('keeps decoded track titles and exact IDs when artist HTML is a single string', () => {
  const raw = { ...source(), blockId: 'tracks:1' }
  const html = '<div data-id="tracks:1" data-type="music_audios"></div>'
  const resp = { payload: [0, [html, { blockIds: ['tracks', 'tracks:1'], playlists: [source(), raw] }]] }
  expect(getArtistDetails(resp)).toEqual({ backgroundImage: '', blocks: [{ blockId: 'tracks:1', dataType: 'tracks', playlist: toTitlePlaylist(raw) }] })
})

it('reuses author markup only within one response while respecting distinct names, links and mutable artist records', () => {
  const first = { ...source(), title: 'First', is_generated_playlist: false, blockId: 'albums' }
  const second = { ...first, id: '51', authorName: 'Coauthor, Artist', authorHref: '/club21' }
  const third = { ...first, id: '52' }
  const html = '<div data-id="albums" data-type="music_playlists"><div data-id="2_50"></div><div data-id="2_51"></div><div data-id="2_52"></div></div>'
  const response = { payload: [0, [html, { blockIds: ['albums'], playlists: [first, second, third] }]] }
  const parse = vi.spyOn(DOMParser.prototype, 'parseFromString')
  const count = () => parse.mock.calls.filter(([value]) => value === first.authorLine).length
  const [block] = getCatalogBlocks(response)
  if (block.dataType !== 'albums') throw new Error('Expected albums')
  expect(count()).toBe(1)
  expect(block.albums[1]).toMatchObject({ authorName: 'Coauthor, Artist', authorOwnerId: '-21', authorArtists: [{ id: '', name: 'Coauthor' }, { id: 'artist', name: 'Artist' }] })
  block.albums[0].authorArtists![0].name = 'Changed'
  block.albums[0].authorArtists!.pop()
  expect(block.albums[1].authorArtists![1].name).toBe('Artist')
  expect(block.albums[2].authorArtists).toEqual([{ id: 'artist', name: 'Artist' }])
  getCatalogBlocks(response)
  expect(count()).toBe(2)
})

it('skips legacy HTML parsing when search is cancelled while the transport settles', async () => {
  const controller = new AbortController()
  const reason = new DOMException('Search cancelled', 'AbortError')
  vi.spyOn(vkClient, 'request').mockImplementationOnce(async () => {
    controller.abort(reason)
    return { payload: [0, ['<div data-id="tracks" data-type="music_audios"></div>', { blockIds: ['tracks'], playlists: [source()] }]] }
  })
  const parse = vi.spyOn(DOMParser.prototype, 'parseFromString')
  await expect(fetchSearchTracks({ ownerId: '1', value: 'Artist' }, controller.signal)).rejects.toBe(reason)
  expect(parse).not.toHaveBeenCalled()
})
