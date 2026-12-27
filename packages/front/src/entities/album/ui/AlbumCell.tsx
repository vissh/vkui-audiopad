import { Icon36PlaylistOutline } from '@vkontakte/icons'
import { Footnote, HorizontalCell, Image, Link, Subhead } from '@vkontakte/vkui'
import { type FC, type FocusEvent, type ReactNode } from 'react'
import { hasTextSelection } from '@/shared/lib/text-selection'
import { type Album } from '@/shared/types'
import { LoadingPlaceholder as Skeleton } from '@/shared/ui/loading-placeholder'
import { MediaCover } from '@/shared/ui/media-cover'
import { useAlbumVisibility } from '../lib/use-album-visibility'
import { AlbumAuthor } from './AlbumAuthor'
import './AlbumCell.css'

const size = 144

interface AlbumCellProps {
  album: Album
  overlay?: ReactNode
  retainOverlay?: boolean
  banner?: boolean
  eagerCover?: boolean
  onClick: () => void
}

export const AlbumCell: FC<AlbumCellProps> = ({ album, overlay, retainOverlay = false, banner = false, eagerCover, onClick }) => {
  const { activate, coverProps, deferCover, showActions } = useAlbumVisibility(overlay == null || banner, retainOverlay)
  const coverButton = <AlbumCoverButton title={album.title} onClick={onClick} />
  return (
    <HorizontalCell
      size={banner ? 'auto' : size + 20}
      noPadding={!banner}
      className='vkap_album_cell'
      onFocusCapture={activate}
      title={<AlbumTitle onClick={onClick}>{album.title}</AlbumTitle>}
      subtitle={album.authorName.trim().length > 0 && <AlbumAuthor name={album.authorName} avatarUrl={album.authorAvatarUrl} deferAvatar={deferCover && !eagerCover} artists={album.authorArtists} ownerId={album.authorOwnerId} subtitleOnly={album.authorIsSubtitle} />}
      extraSubtitle={album.infoLine.length > 0 && <span className='vkap_subtitle'>{album.infoLine}</span>}
    >
      <div
        {...coverProps}
        className={overlay == null ? 'vkap_album_cover vkap_album_cover_static' : 'vkap_album_cover'}
      >
        {banner
          ? <Image widthSize={350} heightSize={175} size={175} src={album.coverUrl} loading='lazy' alt='' fallbackIcon={<Icon36PlaylistOutline />}>{coverButton}</Image>
          : (
              <MediaCover
                images={album.gridCoverUrls.length > 0 ? album.gridCoverUrls : album.coverUrl.length > 0 ? [album.coverUrl] : []}
                srcSet={album.gridCoverSrcSet}
                size={size}
                eager={eagerCover}
                deferred={deferCover && !eagerCover}
              >{coverButton}{showActions && overlay}
              </MediaCover>
            )}
      </div>
    </HorizontalCell>
  )
}

export const AlbumTitle = ({ children, className, disabled, onClick }: { children: string, className?: string, disabled?: boolean, onClick: () => void }) => (
  <Link Component='button' type='button' focusVisibleMode='inside' className={className == null ? 'vkap_album_title_button' : `vkap_album_title_button ${className}`} aria-disabled={disabled || undefined} onClick={event => { if (!disabled && !hasTextSelection(event)) onClick() }}>
    {children}
  </Link>
)

// Match VKUI's focus boundary so the surrounding HorizontalScroll does not draw a second ring.
const containFocus = (event: FocusEvent<HTMLButtonElement>) => { event.stopPropagation() }

export const AlbumCoverButton = ({ title, disabled, onClick }: { title: string, disabled?: boolean, onClick: () => void }) => (
  <button
    type='button'
    className='vkap_album_cover_button'
    aria-label={`Открыть «${title}»`}
    aria-disabled={disabled || undefined}
    onFocus={containFocus}
    onBlur={containFocus}
    onClick={() => { if (!disabled) onClick() }}
  />
)

export const AlbumSkeleton: FC = () => (
  <div className='vkap_album_cell vkap_album_skeleton'>
    <div className='vkap_album_skeleton_cover'><Skeleton width={size} height={size} /></div>
    <div className='vkap_album_skeleton_text'>
      <Subhead Component='div'><Skeleton width={110} /></Subhead>
      <Footnote Component='div'><Skeleton width={80} /></Footnote>
    </div>
  </div>
)
