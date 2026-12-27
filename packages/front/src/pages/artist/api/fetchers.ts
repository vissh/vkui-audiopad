import { vkApiClient, vkClient } from '@vk-audiopad/common'
import { fetchCatalogSection } from '@/shared/api'
import { getArtistDetails } from '@/shared/lib/catalog-block'
import { artistBackgroundImage, parseTokenCatalog } from '@/shared/lib/token-catalog'
import { type FetchArtistResult } from '../model/types'

export const fetchArtistData = async (artistId: string, signal?: AbortSignal): Promise<FetchArtistResult> => {
  const response = await vkApiClient.getArtistCatalog(artistId, signal)
  signal?.throwIfAborted()
  const catalog = parseTokenCatalog(response)
  const page = catalog.blocks.length > 0 ? catalog : await fetchCatalogSection(catalog.sectionId, '', signal)
  signal?.throwIfAborted()
  return { sectionId: page.sectionId, blocks: page.blocks, backgroundImage: artistBackgroundImage(response, artistId) }
}

export const fetchArtistDetails = async (sectionId: string, signal?: AbortSignal) => {
  const response = await vkClient.request('https://vk.ru/al_audio.php?act=load_catalog_section', { al: '1', section_id: sectionId }, signal)
  signal?.throwIfAborted()
  return getArtistDetails(response)
}
