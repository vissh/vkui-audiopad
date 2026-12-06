import { cast, converter, type commonTypes } from '@vk-audiopad/common'
import { type Album } from '../types'
import { parseFromString } from './utils'

export const toTitlePlaylist = (playlist: commonTypes.JSONObject): commonTypes.Playlist => {
  const isRadio = cast.safeCastToString(playlist.type) === 'radio'
  const nextOffset = cast.safeCastToString(playlist.nextOffset)

  return {
    id: cast.safeCastToString(playlist.id),
    ownerId: cast.safeCastToString(playlist.ownerId),
    accessHash: cast.safeCastToString(playlist.accessHash),
    blockId: cast.safeCastToString(playlist.blockId),
    nextOffset,
    hasMore: cast.safeCastToBoolean(playlist.hasMore) && nextOffset.length > 0,
    title: isRadio ? 'Радиостанции' : getText(cast.safeCastToString(playlist.title)),
    tracks: converter.toTracksItems(playlist),
    isRadio,
    isVkMix: false,
    followHash: cast.safeCastToString(playlist.followHash),
    isFollowed: cast.safeCastToBoolean(playlist.isFollowed)
  }
}

export const toAlbum = (raw: commonTypes.JSONValue): Album => {
  const playlist = cast.castToJSONObject(raw)

  const coverUrl = cast.safeCastToString(playlist.coverUrl)
  const htmlGridCovers = cast.safeCastToString(playlist.gridCovers)

  const gridCoverUrls: string[] = []
  if (coverUrl.length === 0 && htmlGridCovers.length > 0) {
    const root = parseFromString(htmlGridCovers)
    root.querySelectorAll('[style^="background-image:url"]').forEach(el => {
      const url = (el as HTMLInputElement).style.backgroundImage.slice(4, -1).replace(/"/g, '')
      if (url.length > 0) {
        gridCoverUrls.push(url)
      }
    })
  }

  if (gridCoverUrls.length === 0 && coverUrl.length > 0) {
    gridCoverUrls.push(coverUrl)
  }

  return {
    ...toTitlePlaylist(playlist),
    coverUrl: coverUrl.length > 0 ? coverUrl : gridCoverUrls.length > 0 ? gridCoverUrls[0] : '',
    gridCoverUrls,
    ...readAlbumAuthor(playlist),
    infoLine: cast.safeCastToString(playlist.infoLine)
  }
}

const readAlbumAuthor = (playlist: commonTypes.JSONObject) => {
  const line = cast.safeCastToString(playlist.authorLine)
  const authorMarkup = /<a[\s>]/i.test(line) ? parseFromString(line) : null
  const authorLine = authorMarkup?.documentElement.textContent ?? getText(line)
  const authorName = getText(cast.safeCastToString(playlist.authorName))
  const links = Array.from(authorMarkup?.querySelectorAll('a[href]') ?? [])
  const artists = links.flatMap(link => {
    const path = vkAuthorPath(link.getAttribute('href') ?? '')
    const match = /^\/artist\/([\w-]+)$/.exec(path)
    const name = link.textContent?.trim()
    return match != null && name ? [{ id: match[1], name }] : []
  })
  const href = cast.safeCastToString(playlist.authorHref) || links[0]?.getAttribute('href') || ''
  const path = vkAuthorPath(href)
  const artistId = /^\/artist\/([\w-]+)$/.exec(path)?.[1]
  const profile = /^\/id([1-9]\d*)$/.exec(path)?.[1]
  const group = /^\/(?:public|club)([1-9]\d*)$/.exec(path)?.[1]
  const authorOwnerId = /^\/audios(-?[1-9]\d*)$/.exec(path)?.[1] ?? profile ?? (group == null ? undefined : `-${group}`)
  const name = authorName || (artists.length > 0 ? authorLine : '')

  let authorArtists: commonTypes.TrackArtist[] | undefined
  if (artists.length > 0) {
    if (artists.map(artist => artist.name).join(', ') === name) {
      authorArtists = artists
    } else {
      const names = name.split(',').map(entry => entry.trim()).filter(Boolean)
      if (artists.every(artist => names.includes(artist.name))) {
        authorArtists = names.map(name => artists.find(artist => artist.name === name) ?? { id: '', name })
      }
    }
  } else if (artistId != null && name) {
    authorArtists = [{ id: artistId, name }]
  }

  return {
    authorLine,
    authorName: name,
    authorArtists,
    authorOwnerId
  }
}

const vkAuthorPath = (href: string) => {
  try {
    const url = new URL(href, 'https://vk.ru')
    return url.protocol === 'https:' && ['vk.ru', 'vk.com'].includes(url.hostname) ? url.pathname : ''
  } catch {
    return ''
  }
}

export const getText = (str: string) => {
  if (!/[<&\r]|^[\t\n\f ]/.test(str) && !str.includes('\0')) return str
  const doc = parseFromString(str)
  return doc.documentElement.textContent ?? ''
}
