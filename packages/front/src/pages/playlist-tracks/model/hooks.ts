import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { vkApiClient, type commonTypes } from '@vk-audiopad/common'
import { catalogStaleTime, fetchMorePlaylistTracks, fetchPlaylist, type FetchPlaylistResult } from '@/shared/api'
import { canAppendPlaylist, mergePlaylistPage, usesEmbeddedTracks } from '@/shared/lib/pagination'

type MoreArgs = { userId: string, fromId: string, source: commonTypes.Playlist, playlist: commonTypes.Playlist }
const queryKey = (userId: string, source: commonTypes.Playlist, fromId: string) => ['blockPlaylist', userId, source.ownerId, source.id, source.blockId, fromId] as const

export const useBlockPlaylistData = (userId: string, playlist: commonTypes.Playlist, fromId: string) => {
  const embedded = usesEmbeddedTracks(playlist)
  return useQuery({
    queryKey: queryKey(userId, playlist, fromId),
    queryFn: async ({ signal }) => playlist.tracks.length > 0 && embedded ? { playlist } : await fetchPlaylist({ fromId, playlist }, signal),
    staleTime: embedded ? 0 : catalogStaleTime,
    refetchOnWindowFocus: false,
    enabled: userId.length > 0,
    retry: (failureCount, error) => failureCount < 2 && !(
      error instanceof vkApiClient.VKApiError && error.operation === 'load_section' && error.stage === 'response' && error.kind === 'unavailable'
    )
  })
}

export const useLoadMoreBlockPlaylistTracksMutation = () => {
  const queryClient = useQueryClient()
  return useMutation({
    networkMode: 'always',
    mutationFn: async (args: MoreArgs) => await fetchMorePlaylistTracks(args.playlist),
    onSuccess: (result: FetchPlaylistResult, args): void => {
      queryClient.setQueryData<FetchPlaylistResult>(queryKey(args.userId, args.source, args.fromId), previous => {
        if (previous == null || !canAppendPlaylist(previous.playlist, args.playlist, result.playlist)) return previous
        return { playlist: mergePlaylistPage(previous.playlist, result.playlist) }
      })
    },
    retry: false
  })
}
