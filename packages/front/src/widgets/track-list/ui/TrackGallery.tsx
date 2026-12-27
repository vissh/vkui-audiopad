import { type commonTypes } from '@vk-audiopad/common'
import { Group, List } from '@vkontakte/vkui'
import { useContext, type FC } from 'react'
import { TrackSkeleton } from '@/entities/track'
import { batched } from '@/shared/lib/utils'
import { openAlbumsPage, openPlaylistPage } from '@/shared/model'
import { HorizontalScroll } from '@/shared/ui/horizontal-scroll'
import { ShowAllLink, ShowAllLinkSkeleton } from '@/shared/ui/show-all-link'
import { SkeletonWrapper } from '@/shared/ui/skeleton-wrapper'
import { TrackDetailsPending } from '../model/details-pending'
import { usePlayFromPlaylist } from '../model/use-play-from-playlist'
import { Track } from './Track'
import { PlaylistRows } from './TrackRows'

const rows = 3
const columns = 6
const columnWidth = 354

interface TrackGalleryProps {
  hideTitle?: boolean
  mode: 'plain' | 'card'
  isPending: boolean
  userId: string
  playlist: commonTypes.Playlist | undefined | null
}

export const TrackGallery: FC<TrackGalleryProps> = ({ mode, isPending, userId, playlist, hideTitle = false }) => {
  const onPlay = usePlayFromPlaylist(playlist)
  const pending = useContext(TrackDetailsPending)
  // Play and Show All can both export the whole snapshot, including unresolved siblings.
  const incomplete = pending && playlist?.tracks.some(track => !track.url || !track.accessKey)
  return (
    <SkeletonWrapper
      isPending={isPending || incomplete === true}
      skeleton={<TrackGallerySkeleton mode={mode} />}
    >
      {!incomplete && playlist != null && (
        <Group
          mode={mode}
          header={!hideTitle &&
            <ShowAllLink
              title={playlist.title}
              showLink={Boolean(playlist.catalogLink) || (!pending && playlist.tracks.length > 6)}
              onClick={() => { if (playlist.catalogLink) openAlbumsPage(playlist.title, playlist.catalogLink); else openPlaylistPage(userId, playlist) }}
            />}
        >
          {playlist.catalogLayout === 'list'
            ? <PlaylistRows playlist={playlist} onPlay={onPlay} />
            : <HorizontalScroll>
                {batched(playlist.tracks, rows, columns).map((tracksWithIndexes, columnIndex) => (
                  <List key={columnIndex} style={{ width: columnWidth, minWidth: columnWidth, display: 'block' }}>
                    {tracksWithIndexes.map((track) => (
                      <Track
                        key={track.id}
                        isRadio={playlist.isRadio}
                        onPlay={onPlay}
                        track={track}
                      />
                    ))}
                  </List>
                ))}
              </HorizontalScroll>}
        </Group>
      )}
    </SkeletonWrapper>
  )
}

interface TrackGallerySkeletonProps {
  mode: 'plain' | 'card'
}

const TrackGallerySkeleton: FC<TrackGallerySkeletonProps> = ({ mode }) => {
  return (
    <Group
      mode={mode}
      header={<ShowAllLinkSkeleton />}
    >
      <HorizontalScroll>
        {Array.from(Array(columns).keys()).map((colIndex) => (
          <List key={colIndex} style={{ width: columnWidth, minWidth: columnWidth }}>
            {Array.from(Array(rows).keys()).map((rowIndex) => (
              <TrackSkeleton key={rowIndex} />
            ))}
          </List>
        ))}
      </HorizontalScroll>
    </Group>
  )
}
