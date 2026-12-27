import { catalogImages } from '@vk-audiopad/common'
import { Icon28SongOutline } from '@vkontakte/icons'
import { Image } from '@vkontakte/vkui'
import { memo, useState, type FC } from 'react'
import { useActiveTrack } from '@/entities/active-track'

export const TrackIcon: FC = () => {
  const activeTrack = useActiveTrack()

  return <Artwork src={activeTrack?.image ?? ''} artwork={activeTrack?.artwork} />
}

const Artwork = memo(function Artwork ({ src, artwork }: { src: string, artwork?: string }) {
  const { image, artwork: alternate } = catalogImages.trackCoverPair(src, artwork)
  const [failed, setFailed] = useState<string>()
  if (failed != null && failed !== image) setFailed(undefined)
  const url = (failed === image && catalogImages.imageUrl(alternate)) || image
  return (
    <Image size={48} src={url || undefined} alt='' onError={() => { setFailed(image) }}>
      {url.length === 0 && <Icon28SongOutline />}
    </Image>
  )
})
