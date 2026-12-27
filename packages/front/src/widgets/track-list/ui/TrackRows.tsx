import { type commonTypes } from '@vk-audiopad/common'
import { Spinner } from '@vkontakte/vkui'
import { memo, useState, type ReactElement } from 'react'
import { usePageActive } from '@/shared/lib/page-activity'
import { useProgressiveCount } from '@/shared/lib/use-progressive-count'
import { type usePlayFromPlaylist } from '../model/use-play-from-playlist'
import { Track } from './Track'

interface TrackRowsProps {
  tracks: commonTypes.TrackItem[]
  count: number
  isRadio: boolean
  onPlay: ReturnType<typeof usePlayFromPlaylist>
}

type RenderedRows = Omit<TrackRowsProps, 'count'> & { rows: ReactElement[] }

export const TrackRows = memo(function TrackRows (props: TrackRowsProps) {
  const { tracks, count, isRadio, onPlay } = props
  const [previous, setPrevious] = useState<RenderedRows | null>(null)
  const reuse = previous != null && previous.isRadio === isRadio && previous.onPlay === onPlay
  if (reuse && previous.tracks === tracks && previous.rows.length === count) return previous.rows

  // Flat track keys preserve row state and focus when a move crosses a batch boundary.
  const rows = reuse ? previous.rows.slice(0, count) : []
  if (reuse && previous.tracks !== tracks) {
    const changed = rows.findIndex((_, index) => previous.tracks[index] !== tracks[index])
    if (changed !== -1) rows.length = changed
  }
  for (let index = rows.length; index < count; index++) {
    const track = tracks[index]
    rows.push(<Track key={track.id} track={track} isRadio={isRadio} onPlay={onPlay} />)
  }
  setPrevious({ tracks, rows, isRadio, onPlay })
  return rows
})

export const PlaylistRows = ({ playlist, onPlay }: { playlist: commonTypes.Playlist, onPlay: TrackRowsProps['onPlay'] }) => {
  const active = usePageActive()
  const { tracks, ownerId, id, blockId, isRadio } = playlist
  // Normal 100-track pages fit in one update. Reopening a large cached playlist can mount thousands.
  const count = useProgressiveCount(tracks.length, active, JSON.stringify([ownerId, id, blockId]), { size: 1024, continueOnFrame: true, immediate: 128 })
  return (
    <>
      <div role='list' className='vkap_track_rows'>
        <TrackRows tracks={tracks} count={count} isRadio={isRadio} onPlay={onPlay} />
      </div>
      {count < tracks.length && <Spinner size='s' aria-label='Загрузка треков' />}
    </>
  )
}
