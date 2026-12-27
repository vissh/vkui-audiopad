import { Flex } from '@vkontakte/vkui'
import { type FC } from 'react'
import { AlbumSkeleton } from '@/entities/album'
import { type Album as AlbumType } from '@/shared/types'
import { SkeletonWrapper } from '@/shared/ui/skeleton-wrapper'
import { Album } from './Album'

interface AlbumListProps {
  isPending: boolean
  userId: string
  albums: AlbumType[] | null | undefined
}

export const AlbumList: FC<AlbumListProps> = ({ isPending, userId, albums }) => {
  return (
    <SkeletonWrapper
      isPending={isPending}
      skeleton={<AlbumListSkeleton />}
    >
      {(albums != null) && albums.length > 0 && (
        <Flex gap={[16, 8]} margin='none'>
          {albums.map((album, index) => (
            <Album
              key={`${album.ownerId}_${album.id}`}
              userId={userId}
              album={album}
              eagerCover={index < 4}
            />
          ))}
        </Flex>
      )}
    </SkeletonWrapper>
  )
}

const AlbumListSkeleton: FC = () => {
  return (
    <Flex gap={[16, 8]} margin='none'>
      {Array.from(Array(8).keys()).map((index) => (
        <AlbumSkeleton key={index} />
      ))}
    </Flex>
  )
}
