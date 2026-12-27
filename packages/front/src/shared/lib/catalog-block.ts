import { cast, vkClient, type commonTypes } from '@vk-audiopad/common'
import {
  CatalogBlockDataType,
  type Album,
  type AlbumsCatalogBlock,
  type BannersCatalogBlock,
  type CatalogBlock,
  type ParsedCatalogBlock,
  type RecommendationsCatalogBlock,
  type TracksCatalogBlock
} from '../types'
import { toAlbumFromPlaylist, toTitlePlaylist, type AlbumAuthorMarkup } from './cast-to-types'
import { findTrackBlockIds, parseCatalogBlocks } from './parse-html-block'
import { parseFromString } from './utils'

export const isAlbumsCatalogBlock = (block: CatalogBlock | null): block is AlbumsCatalogBlock => {
  if (block == null) {
    return false
  }
  return block.dataType === CatalogBlockDataType.ALBUMS
}

export const isTracksCatalogBlock = (block: CatalogBlock | null): block is TracksCatalogBlock => {
  if (block == null) {
    return false
  }
  return block.dataType === CatalogBlockDataType.TRACKS
}

const isBannerBlock = (block: ParsedCatalogBlock) => block.parsedAlbums.some(card => card.img !== '')

const getCatalogPayload = (resp: commonTypes.VKApiResponse) => {
  const payload = cast.castToJSONObject(vkClient.parseResponsePayload(resp, [1, 1]))
  return {
    blockIds: cast.castToArray(payload.blockIds).map(cast.safeCastToString),
    playlists: cast.castToArray(payload.playlists)
  }
}

export const getArtistDetails = (resp: commonTypes.VKApiResponse): { backgroundImage: string, blocks: TracksCatalogBlock[] } => {
  const { html, first } = getHtmlSection(resp)
  const root = parseFromString(html)
  // Only the first fragment supplies the artist cover. Later fragments may contain unrelated cards.
  const backgroundImage = cast.safeCastToString(first).includes('MusicAuthor_block__cover')
    ? root.querySelector<HTMLElement>('.MusicAuthor_block__cover')?.style.backgroundImage ?? ''
    : ''
  try {
    const { blockIds, playlists } = getCatalogPayload(resp)
    const ordered = findTrackBlockIds(blockIds, root)
    if (!ordered.length) return { backgroundImage, blocks: [] }
    const wanted = new Set(ordered)
    const byId = new Map<string, commonTypes.Playlist>()
    for (const value of playlists) {
      const raw = cast.castToJSONObject(value)
      if (!wanted.has(cast.safeCastToString(raw.blockId))) continue
      const playlist = toTitlePlaylist(raw)
      if (playlist.tracks.length > 0) byId.set(playlist.blockId, playlist)
    }
    const blocks: TracksCatalogBlock[] = []
    for (const id of ordered) {
      const playlist = byId.get(id)
      if (playlist != null) blocks.push(toTracksCatalogBlock(id, playlist))
    }
    return { backgroundImage, blocks }
  } catch {
    // Keep the cover when the optional legacy track metadata is malformed.
    return { backgroundImage, blocks: [] }
  }
}

export const getCatalogBlocks = (resp: commonTypes.VKApiResponse): CatalogBlock[] => {
  const { blockIds, playlists } = getCatalogPayload(resp)
  const { html } = getHtmlSection(resp)
  const parsedCatalogBlocks = parseCatalogBlocks(blockIds, html)

  const trackBlocks = new Set<string>()
  const albumIds = new Set<string>()
  for (const block of parsedCatalogBlocks) {
    if (block.dataType === CatalogBlockDataType.TRACKS) {
      trackBlocks.add(block.blockId)
      continue
    }
    const banner = isBannerBlock(block)
    for (const card of block.parsedAlbums) albumIds.add(banner ? card.id.split('_', 2).join('_') : card.id)
  }

  const blocksWithTracks: Record<string, commonTypes.Playlist> = {}
  const albums: Record<string, Album> = {}
  const recommendations: Album[] = []
  const authors = new Map<string, AlbumAuthorMarkup>()
  for (const value of playlists) {
    const raw = cast.castToJSONObject(value)
    const id = `${cast.safeCastToString(raw.ownerId)}_${cast.safeCastToString(raw.id)}`
    const generated = raw.is_generated_playlist === true
    const hasAlbumCard = albumIds.has(id)
    if (!generated && !hasAlbumCard && !trackBlocks.has(cast.safeCastToString(raw.blockId))) continue
    const playlist = toTitlePlaylist(raw)
    const hasTrackBlock = playlist.tracks.length > 0 && trackBlocks.has(playlist.blockId)
    if (hasTrackBlock) blocksWithTracks[playlist.blockId] = playlist

    if (!generated && !hasAlbumCard) continue
    const album = toAlbumFromPlaylist(raw, playlist, authors)
    // Only duplicate mutable data when the same source appears in multiple views.
    if (hasTrackBlock) album.tracks = copyTracks(playlist.tracks)
    if (generated) recommendations.push(album)
    if (hasAlbumCard) {
      albums[id] = generated
        ? { ...album, tracks: copyTracks(album.tracks), gridCoverUrls: [...album.gridCoverUrls], authorArtists: album.authorArtists?.map(copyArtist) }
        : album
    }
  }

  const resultCatalogBlocks: CatalogBlock[] = parsedCatalogBlocks
    .filter((parsedCatalogBlock) => {
      return parsedCatalogBlock.dataType === CatalogBlockDataType.TRACKS ? blocksWithTracks[parsedCatalogBlock.blockId] != null : true
    })
    .map((parsedCatalogBlock) => (
      parsedCatalogBlock.dataType === CatalogBlockDataType.TRACKS
        ? toTracksCatalogBlock(parsedCatalogBlock.blockId, blocksWithTracks[parsedCatalogBlock.blockId])
        : toAlbumsCatalogBlock(parsedCatalogBlock, albums)
    ))

  if (recommendations.length > 0) {
    resultCatalogBlocks.splice(1, 0, getRecommendationsCatalogBlock(recommendations))
  }

  return resultCatalogBlocks
}

const copyArtist = (artist: commonTypes.TrackArtist) => ({ ...artist })

const copyTracks = (tracks: commonTypes.TrackItem[]) => tracks.map(track => ({
  ...track,
  mainArtists: track.mainArtists.map(copyArtist),
  featArtists: track.featArtists.map(copyArtist)
}))

const getHtmlSection = (resp: commonTypes.VKApiResponse) => {
  const html = vkClient.parseResponsePayload(resp, [1, 0])
  if (Array.isArray(html)) {
    return { html: html.join(''), first: html[0] }
  } else if (typeof html !== 'string') {
    throw new Error(`getHtmlSection: Unexpected type ${typeof html} with value ${JSON.stringify(html)}`)
  }
  return { html, first: html }
}

const toTracksCatalogBlock = (blockId: string, playlist: commonTypes.Playlist): TracksCatalogBlock => ({
  blockId,
  dataType: CatalogBlockDataType.TRACKS,
  playlist
})

const toAlbumsCatalogBlock = (parsedCatalogBlocks: ParsedCatalogBlock, albums: Record<string, Album>): AlbumsCatalogBlock | BannersCatalogBlock => {
  const blockId = parsedCatalogBlocks.blockId
  const title = parsedCatalogBlocks.title

  const isBanner = isBannerBlock(parsedCatalogBlocks)

  return {
    dataType: isBanner ? CatalogBlockDataType.BANNERS : CatalogBlockDataType.ALBUMS,
    title,
    blockId,
    albums: parsedCatalogBlocks.parsedAlbums.map((pl) => {
      if (isBanner) {
        const [ownerId, playlistId, accessHash] = pl.id.split('_')
        const existing = albums[`${ownerId}_${playlistId}`]
        const playlistAuthor = existing?.authorName ?? ''
        const bannerAuthor = pl.authorAvatarUrl ? pl.text : ''
        const authorName = (existing?.authorIsSubtitle === true ? '' : playlistAuthor) || bannerAuthor
        const caption = pl.text || existing?.authorName || ''
        const authorAvatarUrl = existing?.authorAvatarUrl || (!pl.text || pl.text === authorName ? pl.authorAvatarUrl : undefined)
        return {
          id: playlistId,
          blockId,
          title: pl.title || existing?.title || '',
          tracks: existing?.tracks ?? [],
          isRadio: false,
          isVkMix: false,
          accessHash: accessHash || existing?.accessHash || '',
          ownerId,
          nextOffset: '',
          hasMore: false,
          followHash: '',
          isFollowed: false,
          coverUrl: pl.img,
          gridCoverUrls: [pl.img],
          authorLine: existing?.authorLine || pl.subtitle,
          authorName: authorName || caption,
          authorAvatarUrl,
          authorArtists: existing?.authorArtists,
          authorOwnerId: existing?.authorOwnerId,
          authorIsSubtitle: authorName.length === 0,
          infoLine: [authorName && caption !== authorName ? caption : '', pl.subtext || existing?.infoLine].filter(Boolean).join(' · ')
        }
      } else {
        const album = albums[pl.id]
        album.blockId = blockId
        album.infoLine = pl.subtitle
        return album
      }
    }),
    showAllLink: parsedCatalogBlocks.showAllLink
  }
}

const getRecommendationsCatalogBlock = (albums: Album[]): RecommendationsCatalogBlock => {
  return {
    blockId: 'recommendation-block-id',
    dataType: CatalogBlockDataType.RECOMMENDATIONS,
    title: 'Собрано алгоритмами',
    albums,
    showAllLink: ''
  }
}
