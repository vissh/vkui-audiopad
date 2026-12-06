import { useQuery } from '@tanstack/react-query'
import { vkApiClient } from '@vk-audiopad/common'
import { useEffect, useState } from 'react'
import { useSessionUserId } from '@/entities/session'

export const useSearchSuggestions = (query: string, active: boolean) => {
  const userId = useSessionUserId(active)
  const [debouncedQuery, setDebouncedQuery] = useState('')

  useEffect(() => {
    if (query.length === 0) return
    const timer = setTimeout(() => { setDebouncedQuery(query) }, 250)
    return () => { clearTimeout(timer) }
  }, [query])

  // Detach from the old query immediately so a late reply cannot reopen the list.
  const readyQuery = query === debouncedQuery ? query : ''
  const result = useQuery({
    queryKey: ['search-suggestions', userId, readyQuery],
    queryFn: async ({ signal }) => await vkApiClient.getAudioSearchSuggestions(userId, readyQuery, signal),
    enabled: userId.length > 0 && readyQuery.length > 0,
    placeholderData: (previous, previousQuery) => {
      const prefix = query.toLowerCase()
      const previousPrefix = previousQuery?.queryKey[2]?.toLowerCase()
      if (previousQuery?.queryKey[1] !== userId || !previousPrefix || !prefix) return undefined
      if (!prefix.startsWith(previousPrefix) && !previousPrefix.startsWith(prefix)) return undefined
      return previous?.filter(title => title.toLowerCase().startsWith(prefix))
    },
    retry: false,
    staleTime: 30_000,
    gcTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  })
  return query.length > 0 ? result.data : undefined
}
