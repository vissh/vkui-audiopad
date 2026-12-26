import {
  castToArray,
  castToJSONObject,
  castToNumber,
  castToString,
  safeCastToArray,
  safeCastToNumber,
  safeCastToString
} from './cast'
import { bestImage, imageUrl } from './catalog-images'
import {
  AudioTupleIndex,
  TrackFlagBit,
  type JSONObject,
  type JSONValue,
  type TrackArtist,
  type TrackItem
} from './types'

export const toTracksItems = (playlist: JSONObject): TrackItem[] => {
  const isRadio = playlist.type === 'radio'

  if (!Array.isArray(playlist.list)) {
    throw new Error(`toTracksItems: Unexpected type ${typeof playlist.list}`)
  }

  return playlist.list.map((trackInfo: JSONValue) => {
    return toTrackItem(castToArray(trackInfo), isRadio)
  })
}

export const toTrackItem = (trackInfo: JSONValue[], isRadio: boolean = false): TrackItem => {
  const [image, larger] = safeCastToString(trackInfo[AudioTupleIndex.COVER_URL]).split(/,(?=https:\/\/)/, 2)
  const artwork = imageUrl(larger)
  const hashes = castToString(trackInfo[AudioTupleIndex.HASHES])
  const [addHash, editHash, actionHash, deleteHash, replaceHash, urlHash, restoreHash] = hashes.split('/')
  const mainArtists = safeCastToArray(trackInfo[AudioTupleIndex.MAIN_ARTISTS])
  const featArtists = safeCastToArray(trackInfo[AudioTupleIndex.FEAT_ARTISTS])

  return {
    id: safeCastToString(trackInfo[AudioTupleIndex.OWNER_ID]) + '_' + safeCastToString(trackInfo[AudioTupleIndex.ID]),
    fromAct: true,
    accessKey: safeCastToString(trackInfo[AudioTupleIndex.ACCESS_KEY]),
    url: isRadio ? safeCastToString(trackInfo[AudioTupleIndex.URL]) : '',
    image,
    ...(artwork && { artwork }),
    artist: decode(safeCastToString(trackInfo[AudioTupleIndex.PERFORMER])),
    mainArtists: mainArtists.map(decodeArtist),
    featArtists: featArtists.map(decodeArtist),
    title: decode(safeCastToString(trackInfo[AudioTupleIndex.TITLE])),
    duration: safeCastToNumber(trackInfo[AudioTupleIndex.DURATION]),
    context: safeCastToString(trackInfo[AudioTupleIndex.CONTEXT]),
    flags: safeCastToNumber(trackInfo[AudioTupleIndex.FLAGS]),
    trackCode: safeCastToString(trackInfo[AudioTupleIndex.TRACK_CODE]),
    addHash,
    editHash,
    actionHash,
    deleteHash,
    replaceHash,
    urlHash,
    restoreHash
  }
}

export const toTrackItemFromAPIResponse = (response: JSONObject): TrackItem => {
  const data = castToJSONObject(castToArray(response.response)[0])
  const accessKey = castToString(data.access_key)
  const thumb = castToJSONObject(data.thumb ?? {})
  const artwork = bestImage(thumb)
  const image = typeof thumb.photo_68 === 'string' ? thumb.photo_68 : artwork

  return {
    id: `${castToNumber(data.owner_id)}_${castToNumber(data.id)}`,
    fromAct: false,
    accessKey,
    url: castToString(data.url),
    image,
    ...(artwork && artwork !== image && { artwork }),
    artist: castToString(data.artist),
    mainArtists: safeCastToArray(data.main_artists).map(decodeArtist),
    featArtists: safeCastToArray(data.featured_artists).map(decodeArtist),
    title: castToString(data.title),
    duration: castToNumber(data.duration),
    context: '',
    flags: TrackFlagBit.CAN_ADD | (data.has_lyrics === true ? TrackFlagBit.HAS_LYRICS : 0),
    trackCode: castToString(data.track_code),
    addHash: '',
    editHash: '',
    actionHash: '',
    deleteHash: '',
    replaceHash: '',
    urlHash: '',
    restoreHash: ''
  }
}

export const decode = (value: string): string => {
  return value.replace(/<\s*[^>]*>/gi, '')
}

const decodeArtist = (rawArtist: JSONValue): TrackArtist => {
  const artist = castToJSONObject(rawArtist)
  return {
    id: safeCastToString(artist.id),
    name: decode(safeCastToString(artist.name))
  }
}
