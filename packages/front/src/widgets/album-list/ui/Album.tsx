import { Image } from '@vkontakte/vkui'
import { memo } from 'react'
import { FollowIcon } from '@/features/follow-album'
import { EditPlaylistButton } from '@/features/manage-playlists'
import { PlayPlaylistButton } from '@/features/play-or-pause-album'
import { AlbumCell, AlbumStats } from '@/entities/album'
import { openPlaylistPage } from '@/shared/model'
import { type Album as AlbumType } from '@/shared/types'
import './Album.css'

interface AlbumProps {
  userId: string
  album: AlbumType
  eagerCover?: boolean
}

export const Album = memo(function Album ({ userId, album, eagerCover }: AlbumProps) {
  const sameOwner = userId.length > 0 && album.ownerId === userId
  return (
    <AlbumCell
      key={`${userId}_${album.ownerId}_${album.id}`}
      album={album}
      eagerCover={eagerCover}
      overlay={<AlbumActions userId={userId} album={album} sameOwner={sameOwner} />}
      retainOverlay={sameOwner}
      onClick={() => { openPlaylistPage(userId, album) }}
    />
  )
})

const AlbumActions = ({ userId, album, sameOwner }: AlbumProps & { sameOwner: boolean }) => (
  <Image.Overlay className='vkap_album_actions' theme='dark' visibility='on-hover'>
    <>
      <FollowIcon album={album} />
      {sameOwner && <EditPlaylistButton userId={userId} playlist={album} />}
      <PlayPlaylistButton userId={userId} album={album} />
      <AlbumStats tracks={album.trackCount} plays={album.playCount} />
    </>
  </Image.Overlay>
)
