import { commonTypes } from '@vk-audiopad/common'
import { memo, useContext, useMemo, useRef, useState } from 'react'
import { AddToMyMusicButton } from '@/features/add-to-my-music'
import { AddToQueueButton } from '@/features/add-to-queue'
import { DeleteFromMyMusicButton, DeleteFromMyMusicWithRestoreButton } from '@/features/delete-from-my-music'
import { AddTrackToPlaylistButton } from '@/features/manage-playlists'
import { playOrPause } from '@/features/play-or-pause'
import { RestoreButton, deletedTrackForRestore, useRestoreWindow } from '@/features/restore'
import { SearchArtist } from '@/features/search-artist'
import { SimilarButton } from '@/features/similar'
import { TrackMixButton } from '@/features/track-mix'
import { useHasCurrentPlaylist, useTrackPlayback } from '@/entities/active-track'
import { useSessionUserId } from '@/entities/session'
import { TrackCell, type TrackState } from '@/entities/track'
import { TrackDetailsPending } from '../model/details-pending'
import { getActionButtons, getTrackState } from './utils'

type TrackProps = { track: commonTypes.TrackItem } & (
  | { playlist: commonTypes.Playlist }
  | { isRadio: boolean, onPlay: (state: TrackState, id: string) => void }
)

export const Track = memo(function Track (props: TrackProps) {
  const [localTrack, setLocalTrack] = useState<commonTypes.TrackItem | null>(null)
  const track = localTrack ?? props.track
  const [deletedInWindow, setDeletedInWindow] = useState<number | null>(null)
  const deletedFromMyMusic = deletedInWindow != null
  // A library copy can have a different ID from the item in the playback queue.
  const playback = useTrackPlayback(props.track.id)

  const restoreWindow = useRestoreWindow(deletedFromMyMusic)
  const source = (props.track.flags & commonTypes.TrackFlagBit.CLAIMED) !== 0 ? props.track : track
  const trackState = getTrackState(source, playback == null ? null : track, playback === 'played')

  const artist = useMemo(() => <SearchArtist track={track} />, [track])

  if (deletedInWindow != null && deletedInWindow !== restoreWindow) return null

  return (
    <TrackCell
      title={track.title}
      artist={artist}
      duration={track.duration}
      image={track.image}
      artwork={track.artwork}
      trackState={trackState}
      removed={deletedFromMyMusic}
      onClick={() => {
        if ('playlist' in props) playOrPause(trackState, props.track.id, props.playlist)
        else props.onPlay(trackState, props.track.id)
      }}
      actions={
        <TrackActions
          track={track}
          isRadio={'playlist' in props ? props.playlist.isRadio : props.isRadio}
          selected={playback != null}
          deletedFromMyMusic={deletedFromMyMusic}
          setLocalTrack={setLocalTrack}
          setDeletedInWindow={setDeletedInWindow}
        />
      }
    />
  )
})

interface TrackActionsProps {
  track: commonTypes.TrackItem
  isRadio: boolean
  selected: boolean
  deletedFromMyMusic: boolean
  setLocalTrack: (track: commonTypes.TrackItem | null) => void
  setDeletedInWindow: (value: number | null) => void
}

const TrackActions = memo(function TrackActions ({ track, isRadio, selected, deletedFromMyMusic, setLocalTrack, setDeletedInWindow }: TrackActionsProps) {
  const pending = useContext(TrackDetailsPending)
  const userId = useSessionUserId()
  const currentPlaylistExists = useHasCurrentPlaylist()
  const [addedToMyMusic, setAddedToMyMusic] = useState(false)
  const deleteWindow = useRef(deletedTrackForRestore.window())

  // Only play-next availability depends on the selected track.
  const actionButtons = useMemo(() => getActionButtons({
    userId,
    track,
    trackState: getTrackState(track, null, false),
    activeTrack: null,
    currentPlaylistExists,
    addedToMyMusic,
    deletedFromMyMusic
  }), [userId, track, currentPlaylistExists, addedToMyMusic, deletedFromMyMusic])

  const actions = useMemo(() => (
    <>
      {!deletedFromMyMusic && !isRadio && <TrackMixButton track={track} size='s' />}
      {actionButtons.has('similar') && (
        <SimilarButton
          size='s'
          userId={userId}
          track={track}
        />
      )}

      {!deletedFromMyMusic && <AddTrackToPlaylistButton track={track} size='s' />}

      {actionButtons.has('add') && (
        <AddToMyMusicButton
          size='s'
          track={track}
          onAfterAdd={(newTrack) => {
            setAddedToMyMusic(true)
            setLocalTrack(newTrack)
          }}
        />
      )}

      {actionButtons.has('delete') && (
        <DeleteFromMyMusicButton
          size='s'
          track={track}
          onAfterDelete={() => {
            deletedTrackForRestore.remove(track)
            setAddedToMyMusic(false)
            setLocalTrack(null)
          }}
        />
      )}

      {actionButtons.has('deleteWithRestore') && (
        <DeleteFromMyMusicWithRestoreButton
          track={track}
          onBeforeDelete={() => { deleteWindow.current = deletedTrackForRestore.window() }}
          onAfterDelete={() => {
            deletedTrackForRestore.add(track, deleteWindow.current)
            setLocalTrack({ ...track, flags: track.flags | commonTypes.TrackFlagBit.CLAIMED })
            setDeletedInWindow(deleteWindow.current)
          }}
        />
      )}

      {actionButtons.has('restore') && (
        <RestoreButton
          track={track}
          onAfterRestore={() => {
            setLocalTrack(null)
            setDeletedInWindow(null)
          }}
        />
      )}
    </>
  ), [actionButtons, isRadio, userId, track, deletedFromMyMusic, setLocalTrack, setDeletedInWindow])

  if (pending) return null
  return (
    <>
      {!selected && actionButtons.has('addToQueue') && <AddToQueueButton track={track} />}
      {actions}
    </>
  )
})
