import { type QueryClient } from '@tanstack/react-query'

export const invalidateAlbums = async (client: QueryClient, userId: string, change: 'follow' | 'edit'): Promise<void> => {
  const queryKey = ['albums', userId]
  // A pre-mutation first page can clear invalidation, even when the query has no cached data yet.
  await client.cancelQueries({ queryKey })
  void client.invalidateQueries({ queryKey, refetchType: 'none' })
  // Keep the visible cursor after a follow, but restart an interrupted initial load immediately.
  await client.refetchQueries({
    queryKey,
    type: 'active',
    predicate: query => change === 'edit' || query.state.data === undefined
  }, { cancelRefetch: false })
}
