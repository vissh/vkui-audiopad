import { type commonTypes } from '@vk-audiopad/common'
import { useCallback, useLayoutEffect, useRef } from 'react'
import { playOrPause } from '@/features/play-or-pause'
import { type TrackState } from '@/entities/track'

export const usePlayFromPlaylist = (playlist: commonTypes.Playlist | null | undefined) => {
  const committed = useRef<commonTypes.Playlist | null>(null)
  // A pending render must not change the queue used by the still-visible rows.
  useLayoutEffect(() => {
    committed.current = playlist ?? null
    return () => { committed.current = null }
  }, [playlist])

  return useCallback((state: TrackState, id: string) => {
    if (committed.current != null) playOrPause(state, id, committed.current)
  }, [])
}
