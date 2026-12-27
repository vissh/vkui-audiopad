import { Icon24PlaylistOutline, Icon36PlaylistOutline } from '@vkontakte/icons'
import { GridAvatar, Image } from '@vkontakte/vkui'
import { useState, type ReactNode } from 'react'
import { useOnInView } from 'react-intersection-observer'
import './MediaCover.css'

interface MediaCoverProps {
  images: string[]
  srcSet?: string
  size?: number
  fluid?: boolean
  eager?: boolean
  deferred?: boolean
  children?: ReactNode
}

export const MediaCover = ({ images, srcSet, size = 128, fluid = false, eager = false, deferred, children }: MediaCoverProps) => {
  const dimensions = fluid ? { widthSize: '100%', heightSize: '100%' } : {}
  const [failed, setFailed] = useState<string>()
  const [seen, setSeen] = useState(false)
  const observe = deferred == null && !eager && !seen && (fluid || images.length > 1) && typeof IntersectionObserver !== 'undefined'
  const ref = useOnInView(visible => {
    if (visible) setSeen(true)
  }, { rootMargin: '200px', scrollMargin: '0px 320px', skip: !observe })
  const waiting = deferred ?? observe
  const candidates = waiting || failed === srcSet ? undefined : srcSet
  return images.length > 1
    ? <GridAvatar {...dimensions} getRootRef={ref} className='vkap_media_collage' src={waiting ? [] : images.slice(0, 4)} size={size} style={{ borderRadius: 10, overflow: 'hidden' }}>{children}</GridAvatar>
    : (
        <Image
          {...dimensions}
          getRootRef={ref}
          src={waiting ? undefined : images[0]}
          size={size}
          loading={eager ? 'eager' : 'lazy'}
          srcSet={candidates}
          sizes={candidates?.endsWith('w') ? `${size}px` : undefined}
          onError={candidates ? () => { setFailed(candidates) } : undefined}
          alt=''
          fallbackIcon={waiting ? undefined : size <= 48 ? <Icon24PlaylistOutline /> : <Icon36PlaylistOutline />}
        >{children}
        </Image>
      )
}
