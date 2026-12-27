import { catalogImages } from '@vk-audiopad/common'
import { Icon28SongOutline, Icon32PauseCircle, Icon32PlayCircle } from '@vkontakte/icons'
import { memo, useState } from 'react'
import { type TrackState } from '../model/types'
import './TrackImage.css'

interface TrackImageProps {
  imageSrc: string
  artwork?: string
  trackState: TrackState
  showOverlay?: boolean
  showPlayIcon?: boolean
}

export const TrackImage = memo(function TrackImage ({ imageSrc, artwork, trackState, showOverlay = true, showPlayIcon = true }: TrackImageProps) {
  const { image: thumbnail, artwork: alternate } = catalogImages.trackCoverPair(imageSrc, artwork)
  const [image, setImage] = useState<{ src: string, loaded: boolean, url: string } | null>(null)
  if (image != null && image.src !== thumbnail) setImage(null)
  const current = image?.src === thumbnail ? image : null
  const useAlternate = current != null && (!current.loaded || current.url !== thumbnail)
  const url = (useAlternate && catalogImages.imageUrl(alternate)) || thumbnail
  const loaded = current?.url === url && current.loaded
  const failed = current?.url === url && !current.loaded
  const visible = trackState !== 'normal'

  return (
    <span aria-hidden='true' className={`vkap_track_cover${loaded ? ' vkap_track_cover_loaded' : ''}`}>
      {thumbnail.length > 0 && (
        <img
          key={thumbnail}
          alt=''
          width={48}
          height={48}
          loading='lazy'
          src={url}
          className={failed ? 'vkap_track_cover_failed' : undefined}
          onLoad={() => { setImage({ src: thumbnail, url, loaded: true }) }}
          onError={() => { setImage({ src: thumbnail, url, loaded: false }) }}
        />
      )}
      {showOverlay && !thumbnail && <Icon28SongOutline />}
      {showOverlay && (
        <span className={`vkap_track_cover_overlay${visible ? ' vkap_track_cover_overlay_visible' : ''}${trackState === 'disabled' ? ' vkap_track_cover_overlay_disabled' : ''}`}>
          {trackState === 'played' && <Icon32PauseCircle width={32} height={32} fill='white' />}
          {(trackState === 'paused' || (trackState === 'normal' && showPlayIcon)) && <Icon32PlayCircle width={32} height={32} fill='white' />}
        </span>
      )}
    </span>
  )
})
