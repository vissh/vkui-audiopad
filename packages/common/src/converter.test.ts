import { describe, expect, it } from 'vitest'
import { AudioTupleIndex, type JSONValue, TrackFlagBit } from './types'
import { decode, toTrackItem, toTrackItemFromAPIResponse, toTracksItems } from './converter'

const createTrackTuple = (): JSONValue[] => {
  const tuple: JSONValue[] = []
  tuple[AudioTupleIndex.ID] = '123'
  tuple[AudioTupleIndex.OWNER_ID] = '456'
  tuple[AudioTupleIndex.URL] = 'https://audio.vk.ru/track.mp3'
  tuple[AudioTupleIndex.TITLE] = 'Track <b>title</b>'
  tuple[AudioTupleIndex.PERFORMER] = 'The <b>Artist</b>'
  tuple[AudioTupleIndex.DURATION] = 187
  tuple[AudioTupleIndex.FLAGS] = 5
  tuple[AudioTupleIndex.CONTEXT] = 'search_context'
  tuple[AudioTupleIndex.HASHES] = 'addHash/editHash/actionHash/deleteHash/replaceHash/urlHash/restoreHash'
  tuple[AudioTupleIndex.COVER_URL] = 'https://cdn.vk.ru/cover.jpg,https://cdn.vk.ru/cover@2x.jpg'
  tuple[AudioTupleIndex.MAIN_ARTISTS] = [{ id: '1', name: 'The <b>Artist</b>' }]
  tuple[AudioTupleIndex.FEAT_ARTISTS] = [{ id: '2', name: 'Feat Artist' }]
  tuple[AudioTupleIndex.TRACK_CODE] = 'track_code'
  tuple[AudioTupleIndex.ACCESS_KEY] = 'access_key'
  return tuple
}

describe('decode', () => {
  it('removes html tags', () => {
    expect(decode('Track <b>title</b>')).toBe('Track title')
  })

  it('keeps plain text as is', () => {
    expect(decode('plain text')).toBe('plain text')
  })
})

describe('toTrackItem', () => {
  it('converts vk.ru audio tuple to TrackItem', () => {
    const track = toTrackItem(createTrackTuple())

    expect(track.id).toBe('456_123')
    expect(track.fromAct).toBe(true)
    expect(track.title).toBe('Track title')
    expect(track.artist).toBe('The Artist')
    expect(track.duration).toBe(187)
    expect(track.flags).toBe(5)
    expect(track.context).toBe('search_context')
    expect(track.accessKey).toBe('access_key')
    expect(track.trackCode).toBe('track_code')
    expect(track.image).toBe('https://cdn.vk.ru/cover.jpg')
    expect(track.artwork).toBe('https://cdn.vk.ru/cover@2x.jpg')
    expect(track.url).toBe('')
  })

  it.each([true, false])('orders signed legacy covers by size, largest first = %s', largestFirst => {
    const tuple = createTrackTuple()
    const image = 'https://cdn.vk.ru/cover.jpg?size=160x160&crop=10,20&sig=q%2Bz'
    const artwork = 'https://cdn.vk.ru/cover.jpg?crop=10,20&size=300x300&sig=p%2Bq'
    tuple[AudioTupleIndex.COVER_URL] = (largestFirst ? [artwork, image] : [image, artwork]).join(',')
    expect(toTrackItem(tuple)).toMatchObject({ image, artwork })
  })

  it('keeps commas in the thumbnail URL and ignores a malformed second cover', () => {
    const tuple = createTrackTuple()
    tuple[AudioTupleIndex.COVER_URL] = 'https://cdn.vk.ru/cover.jpg?crop=10,20,https://bad host/'
    const track = toTrackItem(tuple)
    expect(track.image).toBe('https://cdn.vk.ru/cover.jpg?crop=10,20')
    expect(track.artwork).toBeUndefined()
  })

  it('accepts protocol-relative pairs and a lone second legacy cover', () => {
    const tuple = createTrackTuple()
    const image = '//cdn.vk.ru/album?size=160x160'
    const artwork = '//cdn.vk.ru/album?size=300x300'
    tuple[AudioTupleIndex.COVER_URL] = `${artwork},${image}`
    expect(toTrackItem(tuple)).toMatchObject({ image: `https:${image}`, artwork: `https:${artwork}` })
    tuple[AudioTupleIndex.COVER_URL] = `,${image}`
    expect(toTrackItem(tuple).image).toBe(`https:${image}`)
    expect(toTrackItem(tuple).artwork).toBeUndefined()
  })

  it('takes url from tuple only for radio playlists', () => {
    const radioTrack = toTrackItem(createTrackTuple(), true)
    expect(radioTrack.url).toBe('https://audio.vk.ru/track.mp3')
  })

  it('splits hashes string into fields', () => {
    const track = toTrackItem(createTrackTuple())

    expect(track.addHash).toBe('addHash')
    expect(track.editHash).toBe('editHash')
    expect(track.actionHash).toBe('actionHash')
    expect(track.deleteHash).toBe('deleteHash')
    expect(track.replaceHash).toBe('replaceHash')
    expect(track.urlHash).toBe('urlHash')
    expect(track.restoreHash).toBe('restoreHash')
  })

  it('decodes artist names', () => {
    const track = toTrackItem(createTrackTuple())

    expect(track.mainArtists).toEqual([{ id: '1', name: 'The Artist' }])
    expect(track.featArtists).toEqual([{ id: '2', name: 'Feat Artist' }])
  })
})

describe('toTracksItems', () => {
  it('converts playlist with list of tuples', () => {
    const playlist = {
      type: 'radio',
      list: [createTrackTuple(), createTrackTuple()]
    }

    const tracks = toTracksItems(playlist)

    expect(tracks).toHaveLength(2)
    expect(tracks[0]?.id).toBe('456_123')
    expect(tracks[0]?.url).toBe('https://audio.vk.ru/track.mp3')
  })

  it('throws on invalid list', () => {
    expect(() => toTracksItems({ type: 'radio', list: 'not-an-array' })).toThrow('toTracksItems')
  })
})

describe('toTrackItemFromAPIResponse', () => {
  it('chooses the smallest sharp icon and a separate bounded system cover from sparse and array sizes', () => {
    const url = (width: number) => `https://img.invalid/${width}`
    const sizes = [1200, 68, 600, 270, 135, 34].map(width => ({ width, url: url(width) }))
    const convert = (thumb: JSONValue, pixels: number) => toTrackItemFromAPIResponse({
      response: [{ owner_id: 1, id: 2, access_key: '', url: '', thumb, artist: 'Artist', title: 'Mix', duration: 1, track_code: '' }]
    }, pixels)
    const formats: JSONValue[] = [sizes, { sizes }, { photo_68: url(68), sizes }]
    for (const thumb of formats) {
      expect(convert(thumb, 48)).toMatchObject({ image: url(68), artwork: url(600) })
      expect(convert(thumb, 96)).toMatchObject({ image: url(135), artwork: url(600) })
      expect(convert(thumb, 144)).toMatchObject({ image: url(270), artwork: url(600) })
    }
    expect(convert({ photo_68: url(68), photo_270: url(270), photo_600: url(600) }, 96)).toMatchObject({ image: url(270), artwork: url(600) })
    expect(convert({ photo_68: url(68), photo_1200: url(1200) }, 96)).toMatchObject({ image: url(68), artwork: url(1200) })
    expect(convert({ photo_34: url(34) }, 48).image).toBe(url(34))
    expect(convert({ photo_1200: url(1200) }, 48).image).toBe(url(1200))
  })

  it.each([undefined, null])('accepts a Mix track without structured main artists %s', mainArtists => {
    const track = toTrackItemFromAPIResponse({
      response: [{
        owner_id: 1,
        id: 2,
        access_key: 'key',
        url: 'https://audio.invalid/mix.mp3',
        thumb: { photo_68: '' },
        artist: 'Plain artist name',
        title: 'Mix track',
        duration: 90,
        track_code: '',
        ...(mainArtists === undefined ? {} : { main_artists: mainArtists })
      }]
    })
    expect(track.mainArtists).toEqual([])
    expect(track.artist).toBe('Plain artist name')
    expect(track.url).toBe('https://audio.invalid/mix.mp3')
    expect(track.id).toBe('1_2')
  })

  it.each<{ thumb: JSONValue, image: string }>([
    { thumb: { photo_300: 'https://img.invalid/large.jpg' }, image: 'https://img.invalid/large.jpg' },
    { thumb: { photo_68: 'https://img.invalid/small.jpg', photo_300: 'https://bad host/' }, image: 'https://img.invalid/small.jpg' },
    { thumb: null, image: '' }
  ])('uses a single valid cover without duplicating it, case %#', ({ thumb, image }) => {
    const raw = { owner_id: 1, id: 2, access_key: '', url: '', thumb, artist: 'Artist', title: 'Mix', duration: 1, track_code: '' }
    const track = toTrackItemFromAPIResponse({ response: [raw] })
    expect(track.image).toBe(image)
    expect(track.artwork).toBeUndefined()
  })

  it('keeps the small icon and a 600 px system cover without using a 1200 px original', () => {
    const thumb = {
      photo_34: 'https://img.invalid/tiny.jpg',
      photo_68: 'https://img.invalid/small.jpg',
      photo_135: 'https://img.invalid/medium.jpg',
      photo_600: 'https://img.invalid/large.jpg',
      photo_1200: 'https://img.invalid/original.jpg'
    }
    const raw = { owner_id: 1, id: 2, access_key: '', url: '', thumb, artist: 'Artist', title: 'Mix', duration: 1, track_code: '' }
    expect(toTrackItemFromAPIResponse({ response: [raw] })).toMatchObject({ image: thumb.photo_68, artwork: thumb.photo_600 })
    expect(toTrackItemFromAPIResponse({ response: [raw] }, 96)).toMatchObject({ image: thumb.photo_135, artwork: thumb.photo_600 })
    const malformed = { ...raw, thumb: { ...thumb, photo_68: 'https://bad host/' } }
    expect(toTrackItemFromAPIResponse({ response: [malformed] })).toMatchObject({ image: thumb.photo_135, artwork: thumb.photo_600 })
  })

  it.each([true, false, undefined])('preserves token API lyrics availability %s', hasLyrics => {
    const raw = {
      owner_id: 1,
      id: 2,
      access_key: '',
      url: '',
      thumb: { photo_68: '' },
      artist: '',
      main_artists: [],
      title: '',
      duration: 1,
      track_code: '',
      ...(hasLyrics === undefined ? {} : { has_lyrics: hasLyrics })
    }
    expect(toTrackItemFromAPIResponse({ response: [raw] }).flags & TrackFlagBit.HAS_LYRICS).toBe(hasLyrics === true ? TrackFlagBit.HAS_LYRICS : 0)
  })

  it('converts api.vk.ru response to TrackItem', () => {
    const track = toTrackItemFromAPIResponse({
      response: [{
        owner_id: 1,
        id: 2,
        access_key: 'ak',
        url: 'https://audio.vk.ru/api-track.mp3',
        thumb: { photo_68: 'https://cdn.vk.ru/thumb.jpg', photo_300: 'https://cdn.vk.ru/large.jpg' },
        artist: 'API Artist',
        main_artists: [{ id: '3', name: 'API Artist' }],
        featured_artists: [],
        title: 'API title',
        duration: 42,
        track_code: 'api_track_code'
      }]
    })

    expect(track.id).toBe('1_2')
    expect(track.fromAct).toBe(false)
    expect(track.accessKey).toBe('ak')
    expect(track.url).toBe('https://audio.vk.ru/api-track.mp3')
    expect(track.image).toBe('https://cdn.vk.ru/thumb.jpg')
    expect(track.artwork).toBe('https://cdn.vk.ru/large.jpg')
    expect(track.mainArtists).toEqual([{ id: '3', name: 'API Artist' }])
    expect(track.duration).toBe(42)
    expect(track.flags).toBe(TrackFlagBit.CAN_ADD)
    expect(track.trackCode).toBe('api_track_code')
  })
})
