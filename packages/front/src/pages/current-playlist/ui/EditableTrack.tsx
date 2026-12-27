import { type commonTypes } from '@vk-audiopad/common'
import { Icon24ChevronDown, Icon24ChevronUp } from '@vkontakte/icons'
import { memo, type SyntheticEvent } from 'react'
import { getTrackState } from '@/widgets/track-list'
import { SearchArtist } from '@/features/search-artist'
import { useTrackPlayback } from '@/entities/active-track'
import { TrackCell, TrackEditButton } from '@/entities/track'

// Keep the surrounding VKUI Cell from handling the button's press and focus.
const stopPropagation = (event: SyntheticEvent) => { event.stopPropagation() }
const moveButton = {
  onFocus: stopPropagation,
  onBlur: stopPropagation,
  onPointerDown: stopPropagation
} as const

interface EditableTrackProps {
  track: commonTypes.TrackItem
  first: boolean
  last: boolean
  indexOf: (track: commonTypes.TrackItem) => number
  onDragFinish: ({ from, to }: { from: number, to: number }) => void
  onRemove: (index: number) => void
}

export const EditableTrack = memo(function EditableTrack ({ track, first, last, indexOf, onDragFinish, onRemove }: EditableTrackProps) {
  const playback = useTrackPlayback(track.id)

  const trackState = getTrackState(track, playback == null ? null : track, playback === 'played')

  const move = (offset: -1 | 1) => {
    if (offset === -1 ? first : last) return
    const from = indexOf(track)
    if (from !== -1) onDragFinish({ from, to: from + offset })
  }

  return (
    <TrackCell
      title={track.title}
      artist={<SearchArtist track={track} />}
      duration={0}
      image={track.image}
      artwork={track.artwork}
      trackState={trackState}
      editMode={true}
      onRemove={() => { onRemove(indexOf(track)) }}
      onDragFinish={onDragFinish}
      actions={
        <>
          <TrackEditButton {...moveButton} aria-label={`Выше: ${track.title}`} aria-disabled={first} onClick={() => { move(-1) }}><Icon24ChevronUp /></TrackEditButton>
          <TrackEditButton {...moveButton} aria-label={`Ниже: ${track.title}`} aria-disabled={last} onClick={() => { move(1) }}><Icon24ChevronDown /></TrackEditButton>
        </>
      }
    />
  )
})
