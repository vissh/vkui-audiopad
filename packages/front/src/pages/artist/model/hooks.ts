import { useQuery } from '@tanstack/react-query'
import { catalogImages, commonTypes } from '@vk-audiopad/common'
import { useMemo } from 'react'
import { CatalogBlockDataType, type TracksCatalogBlock } from '@/shared/types'
import { fetchArtistData, fetchArtistDetails } from '../api/fetchers'
import { type FetchArtistResult } from './types'

const mergeTracks = (block: TracksCatalogBlock, details: TracksCatalogBlock[]): TracksCatalogBlock => {
  const { playlist } = block
  const match = details.find(item => item.blockId === block.blockId) ??
    details.find(item => item.playlist.title === playlist.title)
  const byId = new Map(match?.playlist.tracks.map(track => [track.id, track]))
  // A late response can reorder a gallery or reuse another block's title.
  const tracks = playlist.tracks.map(track => {
    const extra = byId.get(track.id)
    if (extra == null) {
      if (track.url && track.accessKey) return track
      return { ...track, flags: track.flags | commonTypes.TrackFlagBit.CLAIMED }
    }
    if (!track.image) return extra
    const artwork = track.artwork || extra.artwork || extra.image
    return { ...extra, ...catalogImages.trackCoverPair(track.image, artwork) }
  })
  return { ...block, playlist: { ...playlist, tracks } }
}

export const useArtistData = (userId: string, artistId: string) => {
  const enabled = userId.length > 0 && artistId.length > 0
  const { data: page, isPending, error } = useQuery({
    queryKey: ['artist', userId, artistId],
    queryFn: async ({ signal }) => await fetchArtistData(artistId, signal),
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    enabled,
    retry: 2
  })
  const sectionId = page?.sectionId ?? ''
  const { data: details, isPending: waiting } = useQuery({
    queryKey: ['artistDetails', userId, artistId, sectionId],
    queryFn: async ({ signal }) => await fetchArtistDetails(sectionId, signal),
    enabled: enabled && !!sectionId,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: false
  })

  const detailsPending = waiting && !!sectionId
  const data = useMemo<FetchArtistResult | undefined>(() => {
    if (!page || detailsPending) return page
    return {
      ...page,
      backgroundImage: page.backgroundImage || details?.backgroundImage || '',
      blocks: page.blocks.map(block => block.dataType === CatalogBlockDataType.TRACKS
        ? mergeTracks(block, details?.blocks ?? [])
        : block)
    }
  }, [page, details, detailsPending])

  return { data, isPending, detailsPending, error }
}
