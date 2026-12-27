import { type commonTypes } from '@vk-audiopad/common'
import { Group, Header } from '@vkontakte/vkui'
import { type FC } from 'react'
import { TrackSkeleton } from '@/entities/track'
import { SkeletonWrapper } from '@/shared/ui/skeleton-wrapper'
import { usePlayFromPlaylist } from '../model/use-play-from-playlist'
import { PlaylistRows } from './TrackRows'

interface TrackListProps {
  isPending: boolean
  playlist: commonTypes.Playlist | undefined
  header?: string
}

export const TrackList: FC<TrackListProps> = ({ isPending, playlist, header }) => {
  const onPlay = usePlayFromPlaylist(playlist)
  return (
    <>
      <SkeletonWrapper
        isPending={isPending}
        skeleton={<TrackListSkeleton />}
      >
        {playlist != null &&
          <Group
            mode='plain'
            header={header != null && header.length > 0 && <Header>{header}</Header>}
          >
            <PlaylistRows playlist={playlist} onPlay={onPlay} />
          </Group>}
      </SkeletonWrapper>
    </>
  )
}

const TrackListSkeleton: FC = () => {
  return (
    <Group mode='plain'>
      {Array.from(Array(10).keys()).map((index) => (
        <TrackSkeleton key={index} />
      ))}
    </Group>
  )
}
