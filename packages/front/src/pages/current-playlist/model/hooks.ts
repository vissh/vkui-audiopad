import { useMutation } from '@tanstack/react-query'
import { commonTypes } from '@vk-audiopad/common'
import { useLayoutEffect, useRef } from 'react'
import { fetchMorePlaylistTracks, type FetchPlaylistResult } from '@/shared/api'
import { sendMessage } from '@/shared/lib/send-message'

export const useLoadMorePlaylistTracksMutation = () => {
  // SessionQueryProvider remounts the page on account change, but pending mutations still run onSuccess.
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  return useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async (playlist: commonTypes.Playlist) => await fetchMorePlaylistTracks(playlist),
    onSuccess: (fetchResult: FetchPlaylistResult, basePlaylist: commonTypes.Playlist): void => {
      if (!mounted.current) return
      sendMessage({
        target: commonTypes.MessageTarget.SERVICE_WORKER,
        type: commonTypes.MessageType.APPEND_CURRENT_PLAYLIST,
        basePlaylist,
        playlist: fetchResult.playlist
      })
    }
  })
}
