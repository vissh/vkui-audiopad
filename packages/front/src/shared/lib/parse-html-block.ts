import { catalogImages } from '@vk-audiopad/common'
import { CatalogBlockDataType, type ParsedAlbumInfo, type ParsedCatalogBlock } from '../types'
import { parseFromString } from './utils'

const trackDataTypes = new Set(['music_audios', 'radiostations'])
const albumsDataTypes = new Set(['music_playlists', 'catalog_banners'])
const catalogDataTypes = new Set([...trackDataTypes, ...albumsDataTypes])

const albumLinkPrefix = 'https://vk.ru/music/album/'

const indexBlocks = (blockIds: string[], root: Document) => {
  const elements = new Map<string, Element>()
  const pending = new Set(blockIds)
  for (const element of root.querySelectorAll('[data-id]')) {
    const id = element.getAttribute('data-id')!
    if (pending.delete(id)) elements.set(id, element)
    if (!pending.size) break
  }
  return elements
}

export const findTrackBlockIds = (blockIds: string[], root: Document): string[] => {
  if (!blockIds.length) return []
  const elements = indexBlocks(blockIds, root)
  return blockIds.filter(id => trackDataTypes.has(elements.get(id)?.getAttribute('data-type') ?? ''))
}

export const parseCatalogBlocks = (blockIds: string[], html: string): ParsedCatalogBlock[] => {
  if (!blockIds.length) return []
  const elements = indexBlocks(blockIds, parseFromString(html))
  const blocks: ParsedCatalogBlock[] = []
  for (const blockId of blockIds) {
    const element = elements.get(blockId)
    const type = element?.getAttribute('data-type')
    if (!element || !type || !catalogDataTypes.has(type)) continue
    const parent = findParent(element)
    const tracks = trackDataTypes.has(type)
    blocks.push({
      blockId,
      title: parent ? findTitle(parent) : '',
      dataType: tracks ? CatalogBlockDataType.TRACKS : CatalogBlockDataType.ALBUMS,
      showAllLink: parent ? findShowAllLink(parent) : '',
      parsedAlbums: tracks ? [] : findInfoAboutAlbums(element)
    })
  }
  return blocks
}

export const findSectionId = (html: string): string | null => {
  let sectionId = html.match(/"sectionId":\s?"(?<sectionId>[\w-]+)"/)?.groups?.sectionId
  if (sectionId == null) {
    sectionId = html.match(/\\"sectionId\\":\s?\\"(?<sectionId>[\w-]+)\\"/)?.groups?.sectionId
  }
  return sectionId != null && sectionId.length > 0 ? sectionId : null
}

const findTitle = (element: Element): string => {
  const titleElements = element.getElementsByClassName('CatalogBlock__title')
  return titleElements.length > 0 ? titleElements[0].textContent ?? '' : ''
}

const findShowAllLink = (element: Element): string => {
  const elements = element.getElementsByClassName('audio_page_block__show_all_link')
  return elements.length > 0 ? (elements[0].getAttribute('href') ?? '') : ''
}

const findParent = (blockElement: Element): Element | null => {
  const parentElement = blockElement.parentElement
  if (parentElement == null) {
    return null
  }

  if (parentElement.className.includes('CatalogBlock--divided')) {
    return parentElement
  }

  return parentElement.previousElementSibling
}

const findInfoAboutAlbums = (blockElement: Element): ParsedAlbumInfo[] => {
  return Array.from(blockElement.querySelectorAll('[data-id]'))
    .reduce((result: ParsedAlbumInfo[], albumElement: Element): ParsedAlbumInfo[] => {
      let albumId: string | null = null
      let imgSrc = ''

      if (albumElement.getElementsByClassName('BannerItem__content').length > 0) {
        const links = albumElement.getElementsByClassName('BannerItem__link')
        if (links.length === 1) {
          const href = links[0].getAttribute('href')
          if (href != null && href.startsWith(albumLinkPrefix)) {
            albumId = href.substring(albumLinkPrefix.length)
          }
        }
        const images = albumElement.getElementsByClassName('Banner__backgroundImage')
        if (images.length > 0) {
          imgSrc = images[0].getAttribute('src') ?? ''
        }
      } else {
        albumId = albumElement.getAttribute('data-id')
      }

      if (albumId == null || albumId.length === 0) {
        return result
      }

      result.push({
        id: albumId,
        img: imgSrc,
        title: getTextFromHtmlElements(albumElement.getElementsByClassName('BannerItem__title')),
        text: getTextFromHtmlElements(albumElement.getElementsByClassName('BannerItem__text')),
        subtext: getTextFromHtmlElements(albumElement.getElementsByClassName('BannerItem__subtext')),
        subtitle: getTextFromHtmlElements(albumElement.getElementsByClassName('audio_pl__year_subtitle')),
        authorAvatarUrl: catalogImages.imageUrl(albumElement.querySelector('.BannerItem__text img')?.getAttribute('src'))
      })

      return result
    }, [])
}

const getTextFromHtmlElements = (elements: HTMLCollectionOf<Element>): string => {
  if (elements.length === 0) {
    return ''
  }

  const element = elements[0]
  if (element.childNodes.length === 0) {
    return (element.textContent ?? '').trim()
  }

  return Array
    .from(element.childNodes)
    .map(x => x.textContent)
    .filter(x => x != null)
    .join(' ')
    .trim()
}
