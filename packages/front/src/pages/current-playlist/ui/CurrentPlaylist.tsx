import { commonTypes } from '@vk-audiopad/common'
import { Icon20Cancel, Icon20Check, Icon20ListPenOutline } from '@vkontakte/icons'
import { Button, ButtonGroup, Group, Header, List, Spinner } from '@vkontakte/vkui'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Navigation } from '@/widgets/navigation'
import { TrackRows, usePlayFromPlaylist } from '@/widgets/track-list'
import { SaveQueueButton } from '@/features/manage-playlists'
import { useCurrentPlaylist } from '@/entities/active-track'
import { playlistPageBase, samePlaylist } from '@/shared/lib/pagination'
import { sendMessage } from '@/shared/lib/send-message'
import { useProgressiveCount } from '@/shared/lib/use-progressive-count'
import { InfinityContent } from '@/shared/ui/infinity-content'
import { useLoadMorePlaylistTracksMutation } from '../model/hooks'
import { EditableTrack } from './EditableTrack'

interface CurrentPlaylistProps {
  active: boolean
}

export const CurrentPlaylist = memo(function CurrentPlaylist ({ active }: CurrentPlaylistProps) {
  const currentPlaylist = useCurrentPlaylist('rows')
  const onPlay = usePlayFromPlaylist(currentPlaylist)

  const [editMode, setEditMode] = useState(false)
  const [{ playlist, actions, minimum }, setDraft] = useState<{ playlist: commonTypes.Playlist | null, actions: commonTypes.EditActions, minimum?: number }>({
    playlist: currentPlaylist,
    actions: []
  })

  const tracks = (playlist ?? currentPlaylist)?.tracks ?? []
  // Read the committed position on interaction. Passing every index would rerender the tail on removal.
  const committedDraft = useRef(playlist)
  useLayoutEffect(() => { committedDraft.current = playlist }, [playlist])
  const indexOf = useCallback((track: commonTypes.TrackItem) => committedDraft.current?.tracks.indexOf(track) ?? -1, [])

  // VKUI snapshots the sibling positions at drag start. Hold even a pending transition
  // at the displayed boundary until the pointer is released outside or inside the list.
  const [heldCount, setHeldCount] = useState<number | null>(null)
  const holding = heldCount != null && active && editMode
  if (heldCount != null && !holding) setHeldCount(null)
  useLayoutEffect(() => {
    if (!holding) return
    const release = () => { setHeldCount(null) }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('blur', release)
    }
  }, [holding])

  const lastAction = actions[actions.length - 1]
  const scope = JSON.stringify([currentPlaylist?.ownerId, currentPlaylist?.id, currentPlaylist?.blockId, editMode])
  const count = useProgressiveCount(tracks.length, active && !holding, scope, {
    size: editMode ? 224 : 1024,
    continueOnFrame: true,
    // Moving the last visible row down must keep the focused button mounted.
    minimum: lastAction?.[0] === 'move' ? lastAction[2] + 1 : minimum
  })
  const visibleCount = holding ? Math.min(heldCount, count) : count
  const rendering = visibleCount < tracks.length

  const loadMoreMutation = useLoadMorePlaylistTracksMutation()

  // Moves and removals copy the array on first edit. Share the stored snapshot until then.
  const [syncedPlaylist, setSyncedPlaylist] = useState(currentPlaylist)
  if (currentPlaylist !== syncedPlaylist) {
    setSyncedPlaylist(currentPlaylist)
    // Play next can push the last mounted row one position past the current batch.
    const shifted = active && !editMode && visibleCount > 0 && playlist != null && currentPlaylist != null &&
      samePlaylist(playlist, currentPlaylist) && currentPlaylist.tracks[visibleCount]?.id === playlist.tracks[visibleCount - 1]?.id
    setDraft({ playlist: currentPlaylist, actions: [], minimum: shifted ? visibleCount + 1 : 0 })
    setEditMode(false)
  }

  const openEditMode = () => {
    if (currentPlaylist == null) {
      return
    }
    setDraft({ playlist: currentPlaylist, actions: [] })
    setEditMode(true)
  }

  const accept = () => {
    if (playlist == null || currentPlaylist == null) {
      return
    }

    if (actions.length > 0) {
      sendMessage({
        target: commonTypes.MessageTarget.SERVICE_WORKER,
        type: commonTypes.MessageType.EDIT_CURRENT_PLAYLIST,
        playlist,
        oldPlaylist: currentPlaylist,
        actions
      })
    }
    setDraft({ playlist: currentPlaylist, actions: [] })
    setEditMode(false)
  }

  const cancel = () => {
    setDraft({ playlist: currentPlaylist, actions: [] })
    setEditMode(false)
  }

  const moveTrack = useCallback(({ from, to }: { from: number, to: number }) => {
    setDraft(previous => {
      if (previous.playlist == null || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= previous.playlist.tracks.length || to >= previous.playlist.tracks.length || from === to) return previous
      const tracks = [...previous.playlist.tracks]
      const [track] = tracks.splice(from, 1)
      tracks.splice(to, 0, track)
      return { playlist: { ...previous.playlist, tracks }, actions: [...previous.actions, ['move', from, to]] }
    })
  }, [])

  const removeTrack = useCallback((index: number) => {
    setDraft(previous => {
      if (previous.playlist == null || !Number.isInteger(index) || index < 0 || index >= previous.playlist.tracks.length) return previous
      return { playlist: { ...previous.playlist, tracks: previous.playlist.tracks.filter((_, trackIndex) => trackIndex !== index) }, actions: [...previous.actions, ['remove', index]] }
    })
  }, [])

  // The retained tab owns visibility. Hiding a second wrapper would discard the cached layout.
  return (
    <InfinityContent
      display={true}
      hasMore={active && !editMode && !rendering && ((playlist?.hasMore) ?? false)}
      paginationScope={JSON.stringify(['current-playlist', playlist?.ownerId, playlist?.id, playlist?.blockId])}
      pageKey={playlist?.nextOffset ?? ''}
      loadMoreMutation={loadMoreMutation}
      loadMoreArgs={playlist == null ? null : playlistPageBase(playlist)}
    >
      <Group>
        <Navigation />

        <Group
          mode='plain'
          header={
            <Header
              after={
                editMode
                  ? <ButtonGroup align='center' gap='s'>
                      <Button
                        key='acceptButton'
                        mode='tertiary'
                        before={<Icon20Check />}
                        style={{ marginBottom: '0px' }}
                        onClick={accept}
                      >
                        Применить
                      </Button>
                      <Button
                        key='cancelButton'
                        mode='tertiary'
                        appearance='negative'
                        before={<Icon20Cancel />}
                        style={{ marginBottom: '0px' }}
                        onClick={cancel}
                      >
                        Отмена
                      </Button>
                    </ButtonGroup>
                  : <ButtonGroup align='center' gap='s'>
                      {currentPlaylist != null && !currentPlaylist.isRadio && <SaveQueueButton />}
                      <Button
                        key='editButton'
                        mode='tertiary'
                        before={<Icon20ListPenOutline />}
                        style={{ marginBottom: '0px' }}
                        onClick={openEditMode}
                      >
                        Режим редактирования
                      </Button>
                    </ButtonGroup>
              }
            >
              {currentPlaylist?.title}
            </Header>
          }
        >
          {editMode
            ? <List onPointerDownCapture={rendering ? () => { setHeldCount(visibleCount) } : undefined}>
                {tracks.slice(0, visibleCount).map((track, index) => (
                  <EditableTrack
                    key={track.id}
                    track={track}
                    first={index === 0}
                    last={index === tracks.length - 1}
                    indexOf={indexOf}
                    onDragFinish={moveTrack}
                    onRemove={removeTrack}
                  />
                ))}
              </List>
            : <div role='list' className='vkap_track_rows'>
                {currentPlaylist != null && <TrackRows tracks={tracks} count={visibleCount} isRadio={currentPlaylist.isRadio} onPlay={onPlay} />}
              </div>}
          {rendering && <div role='status' aria-label='Загрузка треков' style={{ display: 'flex', justifyContent: 'center', padding: 12 }}><Spinner size='s' /></div>}
        </Group>
      </Group>
    </InfinityContent>
  )
})
