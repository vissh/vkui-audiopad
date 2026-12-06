import { type FC } from 'react'
import { AlbumCell } from '@/entities/album'
import { openPlaylistPage } from '@/shared/model'
import { type Album as AlbumType } from '@/shared/types'

interface BannerProps {
  userId: string
  album: AlbumType
}

export const Banner: FC<BannerProps> = ({ userId, album }) => {
  const openAlbum = () => {
    openPlaylistPage(userId, album)
  }

  return <AlbumCell album={album} banner onClick={openAlbum} />
}
