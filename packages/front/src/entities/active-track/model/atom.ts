import { replaceEqualDeep } from '@tanstack/react-query'
import { initialState, type commonTypes } from '@vk-audiopad/common'
import { useSyncExternalStore } from 'react'
import { storageAtom, useAtomValue } from '@/shared/lib/atom'
import { samePlaylist } from '@/shared/lib/pagination'

const playedAtom = storageAtom({
  key: 'played',
  initial: initialState.ApplicationActiveTrack.played,
  compareObjects: false
})

const playbackRequestedAtom = storageAtom<boolean | undefined>({
  key: 'playbackRequested',
  initial: undefined,
  compareObjects: false
})

const subscribeRequestedPlayback = (listener: () => void) => {
  const stopRequested = playbackRequestedAtom.subscribe(listener)
  const stopPlayed = playedAtom.subscribe(listener)
  return () => { stopRequested(); stopPlayed() }
}

export const usePlaybackRequested = (): boolean => useSyncExternalStore(subscribeRequestedPlayback, requestedPlayback)

const playbackInitializationAtom = storageAtom({
  key: 'playbackInitialization',
  initial: initialState.ApplicationActiveTrack.playbackInitialization,
  compareObjects: false
})

export const usePlaybackInitialization = () => useAtomValue(playbackInitializationAtom)

const playbackErrorAtom = storageAtom({
  key: 'playbackError',
  initial: initialState.ApplicationActiveTrack.playbackError,
  compareObjects: false
})

export const usePlaybackError = (): string | null => useAtomValue(playbackErrorAtom)

const activeTrackAtom = storageAtom({
  key: 'activeTrack',
  initial: initialState.ApplicationActiveTrack.activeTrack,
  compareObjects: (previous, next) => previous != null && next != null && previous.id === next.id && previous.image === next.image && previous.artwork === next.artwork
})

const currentTimeAtom = storageAtom({
  key: 'currentTime',
  initial: initialState.CurrentTime.currentTime,
  compareObjects: false
})

const durationAtom = storageAtom({
  key: 'duration',
  initial: initialState.ApplicationActiveTrack.duration,
  compareObjects: false
})

const shareQueueTracks = (previous: commonTypes.TrackItem[], next: commonTypes.TrackItem[]) => {
  // An insertion can shift every following row. Ordinary page appends need no index.
  const shifted = next.some((track, index) => index < previous.length && track.id !== previous[index].id)
  if (!shifted) return replaceEqualDeep(previous, next)

  const byId = new Map<string, commonTypes.TrackItem>()
  for (const track of previous) byId.set(track.id, track)
  return next.map(track => replaceEqualDeep(byId.get(track.id), track))
}

let mountedQueueLists = 0
const currentPlaylistAtom = storageAtom({
  key: 'currentPlaylist',
  initial: initialState.ApplicationActiveTrack.currentPlaylist,
  compareObjects: false,
  shareFromStorage: (previous, next) => {
    if (mountedQueueLists === 0 || previous == null || next == null || !samePlaylist(previous, next)) return next
    // Each external snapshot must still invalidate an open editor, even when every row matches.
    return { ...next, tracks: shareQueueTracks(previous.tracks, next.tracks) }
  }
})

const playbackSelectionAtom = storageAtom({
  key: 'playbackSelection',
  initial: initialState.ApplicationActiveTrack.playbackSelection,
  compareObjects: false
})

export const usePlaybackSelection = () => {
  const selection = useAtomValue(playbackSelectionAtom)
  const current = useCurrentPlaylist()
  const requested = usePlaybackRequested()
  return requested ? selection ?? current : current
}

export const usePlayed = (): boolean => {
  return useAtomValue(playedAtom)
}

export const useActiveTrack = () => {
  return useAtomValue(activeTrackAtom)
}

export const useCurrentTime = () => {
  return useAtomValue(currentTimeAtom)
}

export const useDuration = () => {
  return useAtomValue(durationAtom)
}

const subscribeQueueRows = (listener: () => void) => {
  const stop = currentPlaylistAtom.subscribe(listener)
  mountedQueueLists++
  return () => { mountedQueueLists--; stop() }
}

export const useCurrentPlaylist = (mode?: 'rows') => useSyncExternalStore(
  mode === 'rows' ? subscribeQueueRows : currentPlaylistAtom.subscribe,
  currentPlaylistAtom.get
)

type TrackListener = () => void
type SubscribeTrack = (listener: TrackListener) => () => void

// Most tracks have one row. Only duplicates across lists need a set.
const trackListeners = new Map<string, { subscribe: SubscribeTrack, listeners: TrackListener | Set<TrackListener> }>()

// Reuse the callback on rerender, but register only after React commits.
const createTrackSubscription = (id: string): SubscribeTrack => {
  const subscribe: SubscribeTrack = listener => {
    const entry = trackListeners.get(id)
    if (entry == null) trackListeners.set(id, { subscribe, listeners: listener })
    else if (typeof entry.listeners === 'function') entry.listeners = new Set([entry.listeners, listener])
    else entry.listeners.add(listener)

    return () => {
      const current = trackListeners.get(id)
      if (current?.listeners === listener) trackListeners.delete(id)
      else if (current?.listeners instanceof Set) {
        current.listeners.delete(listener)
        if (current.listeners.size === 1) {
          const [remaining] = current.listeners
          current.listeners = remaining
        }
      }
    }
  }
  return subscribe
}

const notifyTrack = (id: string | undefined) => {
  if (id == null) return
  const listeners = trackListeners.get(id)?.listeners
  if (typeof listeners === 'function') listeners()
  else listeners?.forEach(listener => { listener() })
}

let activeId = activeTrackAtom.get()?.id
activeTrackAtom.watch(track => {
  const previous = activeId
  activeId = track?.id
  if (previous === activeId) return
  notifyTrack(previous)
  notifyTrack(activeId)
})
playedAtom.watch(() => { notifyTrack(activeId) })

export const useTrackPlayback = (trackId: string): 'played' | 'paused' | null => useSyncExternalStore(
  trackListeners.get(trackId)?.subscribe ?? createTrackSubscription(trackId),
  () => {
    if (activeTrackAtom.get()?.id !== trackId) return null
    return playedAtom.get() ? 'played' : 'paused'
  }
)

export const useHasCurrentPlaylist = (): boolean => useSyncExternalStore(currentPlaylistAtom.subscribe, () => currentPlaylistAtom.get() != null)

const subscribePlaylistPlayback = (listener: () => void) => {
  const stops = [currentPlaylistAtom, playbackSelectionAtom, playbackRequestedAtom, playedAtom].map(source => source.subscribe(listener))
  return () => { stops.forEach(stop => { stop() }) }
}

const requestedPlayback = () => playbackRequestedAtom.get() ?? playedAtom.get()

type PlaylistPlayback = 'played' | 'paused' | null

export const usePlaylistPlayback = (playlist: commonTypes.Playlist | null): PlaylistPlayback => useSyncExternalStore(
  subscribePlaylistPlayback,
  () => {
    const current = currentPlaylistAtom.get()
    if (playlist == null || current == null) return null
    const copy = current.followedPlaylist
    if (!samePlaylist(current, playlist) && !(copy?.ownerId === playlist.ownerId && copy.id === playlist.id)) return null
    return requestedPlayback() ? 'played' : 'paused'
  }
)

export const useMixPlayback = (mixId: string | undefined, mixOptions = '', mixEntityId = ''): PlaylistPlayback => useSyncExternalStore(
  subscribePlaylistPlayback,
  () => {
    const requested = requestedPlayback()
    const current = requested ? playbackSelectionAtom.get() ?? currentPlaylistAtom.get() : currentPlaylistAtom.get()
    if (current?.isVkMix !== true || current.mixId !== mixId || (current.mixOptions ?? '') !== mixOptions || (current.mixEntityId ?? '') !== mixEntityId) return null
    return requested ? 'played' : 'paused'
  }
)
