import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { catalogStaleTime } from '@/shared/api'
import { isAlbumsCatalogBlock } from '@/shared/lib/catalog-block'
import { mergeAlbums, mergeCatalogBlocks } from '@/shared/lib/pagination'
import { fetchAlbums, fetchMoreAlbums } from '../api/fetchers'
import { type FetchAlbumsResult, type FetchNextSectionArgs } from './types'

type MoreArgs = FetchNextSectionArgs & { userId: string, showAllLink: string }
const queryKey = (userId: string, showAllLink: string) => ['albums', userId, showAllLink] as const

export const useAlbumsData = (userId: string, showAllLink: string) => {
  return useQuery({
    queryKey: queryKey(userId, showAllLink),
    queryFn: async ({ signal }) => await fetchAlbums(showAllLink, signal),
    enabled: userId.length > 0,
    staleTime: catalogStaleTime,
    refetchOnWindowFocus: false,
    refetchOnMount: true,
    retry: 2
  })
}

export const useLoadMoreAlbumsDataMutation = () => {
  const queryClient = useQueryClient()
  return useMutation({
    networkMode: 'always',
    mutationFn: async (args: MoreArgs) => await fetchMoreAlbums(args),
    onSuccess: (result: FetchAlbumsResult, args): void => {
      const key = queryKey(args.userId, args.showAllLink)
      const state = queryClient.getQueryState<FetchAlbumsResult>(key)
      if (state?.data == null || state.data.sectionId !== args.sectionId || state.data.nextFrom !== args.nextFrom) return
      const previous = state.data.blocks
      const [first] = previous
      const [next] = result.blocks
      const blocks = previous.length === 1 && result.blocks.length === 1 && isAlbumsCatalogBlock(first) && isAlbumsCatalogBlock(next)
        ? [{ ...next, albums: mergeAlbums(first.albums, next.albums) }]
        : mergeCatalogBlocks(previous, result.blocks)
      // Appending a page does not refresh the first page. setQueryData clears explicit invalidation.
      queryClient.setQueryData<FetchAlbumsResult>(key, { ...result, blocks }, { updatedAt: state.dataUpdatedAt })
      if (state.isInvalidated) void queryClient.invalidateQueries({ queryKey: key, exact: true, refetchType: 'none' })
    },
    retry: false
  })
}
