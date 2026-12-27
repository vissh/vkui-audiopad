import { type CatalogBlock } from '@/shared/types'

export interface FetchArtistResult {
  sectionId: string
  backgroundImage: string
  blocks: CatalogBlock[]
}
