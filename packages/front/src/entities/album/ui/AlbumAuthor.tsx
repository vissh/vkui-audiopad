import { type commonTypes } from '@vk-audiopad/common'
import { Avatar, Link, type AvatarProps } from '@vkontakte/vkui'
import { Fragment } from 'react'
import { hasTextSelection } from '@/shared/lib/text-selection'
import { openAlbumsPage, openArtistPage, openSearchPage } from '@/shared/model'
import './AlbumCell.css'

interface AlbumAuthorProps {
  name: string
  avatarUrl?: string
  deferAvatar?: boolean
  artists?: commonTypes.TrackArtist[]
  ownerId?: string
  subtitleOnly?: boolean
  avatarSize?: 16 | 20
  fallbackIcon?: AvatarProps['fallbackIcon']
}

export const AlbumAuthor = ({ name, avatarUrl, deferAvatar, artists, ownerId, subtitleOnly, avatarSize = 16, fallbackIcon }: AlbumAuthorProps) => {
  if (name.trim().length === 0) return null
  const avatar = (avatarUrl || fallbackIcon != null) && <Avatar size={avatarSize} src={deferAvatar ? undefined : avatarUrl} alt='' fallbackIcon={fallbackIcon} />
  if (subtitleOnly) return <span className='vkap_album_author'>{avatar}<span className='vkap_album_author_names'>{name}</span></span>

  const openAuthor = () => {
    if (ownerId != null && /^-?[1-9]\d*$/.test(ownerId)) {
      openAlbumsPage(name, `https://vk.ru/audios${ownerId}`)
    } else {
      openSearchPage(name)
    }
  }
  const openArtist = (artist: commonTypes.TrackArtist) => {
    if (/^[\w-]+$/.test(artist.id)) openArtistPage(artist, true)
    else openSearchPage(artist.name)
  }

  return (
    <span className='vkap_album_author'>
      {avatar}
      <span className='vkap_album_author_names'>
        {artists != null && artists.length > 0
          ? artists.map((artist, index) => (
            <Fragment key={`${artist.id}-${index}`}>
              {index > 0 && ', '}
              <AuthorLink onClick={() => { openArtist(artist) }}>{artist.name}</AuthorLink>
            </Fragment>
          ))
          : <AuthorLink onClick={openAuthor}>{name}</AuthorLink>}
      </span>
    </span>
  )
}

const AuthorLink = ({ children, onClick }: { children: string, onClick: () => void }) => (
  <Link
    Component='button'
    type='button'
    focusVisibleMode='inside'
    className='vkap_album_author_link'
    onClick={event => { if (!hasTextSelection(event)) onClick() }}
  >
    {children}
  </Link>
)
