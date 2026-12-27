import { catalogImages, playlistCredits, catalogLink, commonTypes, converter, vkApiClient, vkPlaylists } from '@vk-audiopad/common'
import { CatalogBlockDataType, type Album, type CatalogBlock, type CatalogLinkItem, type LinksCatalogBlock } from '../types'

type Data = commonTypes.JSONObject
const object = (value: unknown): value is Data => typeof value === 'object' && value != null && !Array.isArray(value)
const text = (value: unknown): string => typeof value === 'string' ? value : ''
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const id = (value: unknown): string => typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : text(value)
const key = (value: Data): string => `${id(value.owner_id)}_${id(value.id)}`
const records = (value: unknown): Data[] => list(value).filter(object)

export const artistBackgroundImage = (envelope: Data, artistId: string): string => {
  if (!artistId || !object(envelope.response)) return ''
  const artists = records(envelope.response.artists)
  const artist = artists.find(value => id(value.id) === artistId) ?? artists.find(value => text(value.domain) === artistId)
  const url = catalogImages.bestImage(artist?.photo)
  return url ? `url("${url}")` : ''
}

export interface TokenCatalogPage {
  sectionId: string
  nextFrom: string
  blocks: CatalogBlock[]
}

export const catalogDestination = (value: unknown): string => {
  try {
    const url = new URL(text(value), 'https://vk.ru')
    if (url.protocol !== 'https:' || !['vk.ru', 'vk.com'].includes(url.hostname)) return ''
    const href = `https://vk.ru${url.pathname}${url.search}`
    if (/^\/music\/curator\/[\w-]+$/.test(url.pathname)) return href
    if (/^\/audios-?[1-9]\d*$/.test(url.pathname) && (!url.search || url.searchParams.get('section') === 'all')) return href
    if (/^\/music\/album\/-?[1-9]\d*_-?[1-9]\d*(?:_[\w-]+)?$/.test(url.pathname) || catalogLink.parseArtistShowAllLink(href) != null) return href
    return catalogLink.sectionIdFromShowAllLink(href) != null || catalogLink.parseAudioSectionShowAllLink(href) != null ? href : ''
  } catch { return '' }
}

const actionDestination = (value: Data): string => {
  const action = object(value.action) ? value.action : {}
  if (action.type === 'open_section' && /^[\w-]+$/.test(text(value.section_id))) return `/music/catalog/${text(value.section_id)}`
  return action.type === 'open_url' ? catalogDestination(value.url ?? action.url) : ''
}

// Keep one square portrait per density and the original as a high-zoom fallback.
const portraitWidths = (variants: Data[], size: number) => {
  const available = variants.flatMap(({ width, height }) => typeof width === 'number' && width === height && Number.isSafeInteger(width) && width > 0 ? [width] : []).sort((a, b) => a - b)
  const widths = new Set<number>()
  for (const density of [1, 2, 3, 4]) {
    const width = available.find(width => width >= size * density)
    if (width) widths.add(width)
  }
  if (available.length) widths.add(available[available.length - 1])
  return [...widths]
}

const imageSources = (images: unknown, original: string, kind: 'banner' | 'person' | 'mix'): string | undefined => {
  const variants = records(images)
  const ratio = kind === 'banner' ? 2 : 1
  const widths = kind === 'banner' ? [700, 1050, 1400] : portraitWidths(variants, kind === 'person' ? 48 : 137)
  const candidates = widths.map(width => ({
    width,
    url: catalogImages.imageUrl(variants.find(image => image.width === width && image.height === width / ratio)?.url)
  })).filter(item => item.url && !item.url.endsWith(','))
  if (candidates.length < 2 || candidates[candidates.length - 1].url !== original) return
  return candidates.map(item => `${item.url} ${item.width}w`).join(', ')
}

const linkItem = (value: Data, fallbackId: string, banner: boolean): CatalogLinkItem | null => {
  const action = object(value.action) ? value.action : {}
  const mixId = action.type === 'play_vk_mix' ? text(value.mix_id) : ''
  const href = object(value.action) ? actionDestination(value) : catalogDestination(value.url)
  if ((href.length === 0 && mixId.length === 0) || text(value.title).length === 0) return null
  const friend = /^https:\/\/vk.ru\/audios(-?[1-9]\d*)(?:\?section=all)?$/.exec(href)
  const playlist = /^https:\/\/vk.ru\/music\/album\/(-?[1-9]\d*)_(-?[1-9]\d*)(?:_([\w-]+))?$/.exec(href)
  const artist = /^https:\/\/vk.ru\/artist\/([\w-]+)$/.exec(href)
  const background = object(value.background) ? value.background : {}
  const foregroundImage = catalogImages.bestImage(value.foreground_images)
  const image = catalogImages.bestImage(value.image) || catalogImages.bestImage(value.images) || foregroundImage
  const person = friend != null || artist != null || href.includes('/music/curator/')
  return {
    id: id(value.id) || fallbackId,
    title: text(value.title),
    subtitle: text(value.subtitle ?? value.description),
    href,
    ...(playlist != null ? { playlist: vkPlaylists.toPlaybackPlaylist({ ownerId: playlist[1], id: playlist[2], accessKey: playlist[3] ?? '', title: text(value.title), description: '', count: 0 }) } : {}),
    ...(mixId.length > 0 ? { mixId, mixOptions: text(value.mix_options), mixEntityId: text(value.entity_id) } : {}),
    ...(artist != null ? { artist: { id: artist[1], name: text(value.title) } } : {}),
    ...(friend != null ? { friendOwnerId: friend[1] } : {}),
    image,
    ...(banner && { bannerSrcSet: imageSources(value.image, image, 'banner') }),
    ...(person && { avatarSrcSet: imageSources(value.image ?? value.images, image, 'person') }),
    ...(mixId && foregroundImage && { avatarSrcSet: imageSources(value.foreground_images, foregroundImage, 'mix') }),
    colors: list(background.colors).filter((color): color is string => typeof color === 'string' && /^#(?:[a-f\d]{3}|[a-f\d]{6}|[a-f\d]{8})$/i.test(color)).slice(0, 4),
    foregroundImage,
    foreground: value.image_style === 'contain' || value.image_style === 'foreground' || list(value.foreground_images).length > 0
  }
}

const linkLayout = (cards: CatalogLinkItem[], layout: string): LinksCatalogBlock['layout'] => {
  if (cards.every(item => item.artist != null)) return 'artists'
  if (cards.some(item => item.friendOwnerId != null || /\/music\/curator\//.test(item.href))) return 'friends'
  if (layout === 'large_slider' && cards.some(item => item.mixId != null)) return 'mixes'
  return ['large_slider', 'promo_banners_slider', 'banner'].includes(layout) ? 'banners' : 'categories'
}

const album = (value: Data, profiles: Data[], groups: Data[], audios: Map<string, commonTypes.TrackItem | null>): Album | null => {
  const ownerId = id(value.owner_id)
  const playlistId = id(value.id)
  if (!/^-?[1-9]\d*$/.test(ownerId) || !/^-?[1-9]\d*$/.test(playlistId) || text(value.title).length === 0) return null
  const covers = catalogImages.playlistCovers(value, 144 * (globalThis.devicePixelRatio || 1))
  const credits = playlistCredits.getCredits(value, profiles, groups)
  const tracks = list(value.audios_ids).map(audioId => audios.get(id(audioId))).filter((value): value is commonTypes.TrackItem => value != null)
  return {
    id: playlistId,
    ownerId,
    blockId: '',
    title: text(value.title),
    tracks,
    isRadio: false,
    isVkMix: false,
    accessHash: text(value.access_key),
    nextOffset: '',
    hasMore: false,
    followHash: '',
    isFollowed: value.is_following === true,
    canFollow: object(value.permissions) && value.permissions.follow === true,
    coverUrl: covers[0] ?? '',
    gridCoverUrls: covers,
    gridCoverSrcSet: catalogImages.playlistCoverSrcSet(value),
    authorLine: credits.artists == null ? text(value.subtitle) : credits.name,
    authorName: credits.name,
    authorAvatarUrl: credits.avatarUrl,
    authorArtists: credits.artists,
    authorOwnerId: credits.ownerId,
    authorIsSubtitle: credits.isSubtitle,
    trackCount: typeof value.count === 'number' ? value.count : undefined,
    playCount: typeof value.plays === 'number' ? value.plays : undefined,
    infoLine: /^\s*(100|[1-9]?\d)\s*%/.test(text(value.description)) ? text(value.description) : ''
  }
}

const track = (value: Data, thumbnailPixels: number): commonTypes.TrackItem | null => {
  if (!/^-?[1-9]\d*_[1-9]\d*$/.test(key(value))) return null
  const raw = {
    id: Number(value.id),
    owner_id: Number(value.owner_id),
    artist: text(value.artist),
    title: text(value.title),
    duration: typeof value.duration === 'number' ? value.duration : 0,
    has_lyrics: value.has_lyrics === true,
    access_key: text(value.access_key),
    url: text(value.url),
    track_code: text(value.track_code),
    thumb: value.thumb ?? null,
    main_artists: records(value.main_artists).map(artist => ({ id: id(artist.id), name: text(artist.name) })),
    featured_artists: records(value.featured_artists).map(artist => ({ id: id(artist.id), name: text(artist.name) }))
  }
  try { return converter.toTrackItemFromAPIResponse({ response: [raw] }, thumbnailPixels) } catch { return null }
}

const commonTypesToRadioTrack = (value: Data): commonTypes.TrackItem => ({
  id: `radio_${id(value.id)}`, title: text(value.name), artist: '', duration: 0, url: text(value.stream_url), image: '', fromAct: false, accessKey: '', mainArtists: [], featArtists: [], context: '', flags: 0, trackCode: '', addHash: '', editHash: '', actionHash: '', deleteHash: '', replaceHash: '', urlHash: '', restoreHash: ''
})

export const parseTokenCatalog = (envelope: commonTypes.JSONObject): TokenCatalogPage => {
  if (!object(envelope.response)) throw new vkApiClient.VKApiError('format')
  const payload = envelope.response
  const catalog = object(payload.catalog) ? payload.catalog : {}
  const sections = records(catalog.sections)
  const section = object(payload.section) ? payload.section : sections.find(value => value.id === catalog.default_section) ?? sections[0]
  if (section == null || text(section.id).length === 0) throw new vkApiClient.VKApiError('format')
  const thumbnailPixels = 48 * (globalThis.devicePixelRatio || 1)
  const audios = new Map(records(payload.audios).map(value => [key(value), track(value, thumbnailPixels)]))
  const recommendations = new Map(records(payload.recommended_playlists).map(value => {
    const tracks = records(value.audios).map(audio => {
      const item = track(audio, thumbnailPixels)
      audios.set(key(audio), item)
      return item
    }).filter((item): item is commonTypes.TrackItem => item != null)
    return [key(value), { tracks, cover: value.cover, percentage: value.percentage }]
  }))
  const profiles = records(payload.profiles)
  const groups = records(payload.groups)
  const albums = new Map(records(payload.playlists).map(value => {
    const extra = recommendations.get(key(value))
    const result = album(value, profiles, groups, audios)
    if (result != null && extra != null) {
      result.tracks = extra.tracks
      result.coverUrl = catalogImages.imageUrl(extra.cover) || result.coverUrl
      result.infoLine = typeof extra.percentage === 'number' && extra.percentage >= 0 && extra.percentage <= 100 ? `${Math.round(extra.percentage <= 1 ? extra.percentage * 100 : extra.percentage)}%` : result.infoLine
    }
    return [key(value), result]
  }))
  const links = new Map(records(payload.links).map(value => [id(value.id), value]))
  const banners = new Map(records(payload.catalog_banners).map(value => [id(value.id), value]))
  const blocks: CatalogBlock[] = []
  let heading = ''
  let headingLink = ''
  for (const block of records(section.blocks)) {
    const layout = object(block.layout) ? block.layout : {}
    const title = text(block.title) || text(layout.title) || heading
    const blockId = text(block.id)
    if (block.data_type === 'none') {
      if (text(layout.name) !== 'separator') {
        heading = title
        headingLink = records(block.actions).map(actionDestination).find(Boolean) ?? ''
      }
      continue
    }
    heading = ''
    const headerLink = headingLink
    headingLink = ''
    if (blockId.length === 0) continue
    const meta = object(block.meta) ? block.meta : {}
    const showAll = object(meta.show_all_info) ? meta.show_all_info : {}
    const showAllLink = text(showAll.section_id).length > 0 ? `/music/catalog/${text(showAll.section_id)}` : headerLink || catalogDestination(block.url)
    if (block.data_type === 'links' || block.data_type === 'action' || block.data_type === 'catalog_banners') {
      const items = block.data_type === 'links'
        ? list(block.links_ids).map(linkId => links.get(id(linkId))).filter(object)
        : block.data_type === 'action' ? records(block.actions) : list(block.catalog_banner_ids).map(bannerId => banners.get(id(bannerId))).filter(object).map(value => ({ ...value, ...(object(value.click_action) ? value.click_action : records(value.buttons)[0] ?? {}), subtitle: [text(value.text), text(value.subtext)].filter(Boolean).join(' • '), image: value.images ?? value.image }))
      const cards = items.map((value, index) => linkItem(value, `${blockId}-${index}`, block.data_type === 'catalog_banners')).filter((value): value is CatalogLinkItem => value != null)
      if (cards.length > 0) blocks.push({ blockId, title, dataType: CatalogBlockDataType.LINKS, links: cards, showAllLink, layout: linkLayout(cards, text(layout.name)) })
    } else if (block.data_type === 'music_playlists' || block.data_type === 'music_recommended_playlists') {
      const items = list(block.playlists_ids).map(playlistId => albums.get(id(playlistId))).filter((value): value is Album => value != null)
      if (items.length > 0) blocks.push({ blockId, title, dataType: text(layout.name) === 'recomms_slider' ? CatalogBlockDataType.RECOMMENDATIONS : text(layout.name) === 'music_exclusive_slider' ? CatalogBlockDataType.BANNERS : CatalogBlockDataType.ALBUMS, albums: items, showAllLink, library: records(block.actions).some(value => object(value.action) && value.action.type === 'create_playlist') })
    } else if (block.data_type === 'radiostations') {
      const stations = new Map(records(payload.radio_stations).map(value => [id(value.id), value]))
      const items = list(block.radio_stations_ids).map(value => stations.get(id(value))).filter(object).filter(value => value.is_enabled !== false && /^https:\/\//.test(text(value.stream_url))).map(value => ({
        ...commonTypesToRadioTrack(value),
        image: catalogImages.imageUrl(value.logo_png_url) || catalogImages.imageUrl(value.logo_url),
        radioFollowed: value.is_followed === true,
        radioBackground: /^#?[a-f\d]{6}$/i.test(text(value.background_color)) ? `#${text(value.background_color).replace('#', '')}` : undefined
      }))
      if (items.length > 0) blocks.push({ blockId, dataType: CatalogBlockDataType.TRACKS, playlist: { id: blockId, blockId, title, ownerId: '', tracks: items, isRadio: true, isVkMix: false, accessHash: '', nextOffset: '', hasMore: false, followHash: '', isFollowed: false } })
    } else if (block.data_type === 'music_audios') {
      const items = list(block.audios_ids).map(audioId => audios.get(id(audioId))).filter((value): value is commonTypes.TrackItem => value != null)
      if (items.length > 0) blocks.push({ blockId, dataType: CatalogBlockDataType.TRACKS, playlist: { id: blockId, blockId, title, catalogLink: showAllLink, catalogLayout: text(layout.name), ownerId: id(layout.owner_id), tracks: items, isRadio: false, isVkMix: false, accessHash: '', nextOffset: '', hasMore: false, followHash: '', isFollowed: false } })
    }
  }
  return { sectionId: text(section.id), nextFrom: text(section.next_from), blocks }
}
