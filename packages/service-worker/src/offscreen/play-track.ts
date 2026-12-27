import { catalogImages, commonTypes, equalizer } from '@vk-audiopad/common'
import { sendOffscreenMessage } from './send-message'
import { equalizerMixAccess } from './equalizer-mix-access'
import { applicationState } from '../state'

const systemArtwork = (): string => {
  const { activeTrack: track, activeTrackIndex, currentPlaylist } = applicationState
  if (!track) return ''
  // Shuffle and partial hydration can put the metadata in a different order.
  const indexed = currentPlaylist?.tracks[activeTrackIndex]
  const queued = indexed?.id === track.id ? indexed : currentPlaylist?.tracks.find(item => item.id === track.id)
  return catalogImages.systemArtwork(track, queued)
}

export const playTrack = async (url: string, volume: number | (() => number), playbackId: string, isCurrent: () => boolean): Promise<boolean> => {
  const outcome = await sendOffscreenMessage(async () => ({
    target: commonTypes.MessageTarget.OFFSCREEN,
    type: commonTypes.MessageType.PLAY_TRACK,
    playbackId,
    url,
    metadata: {
      title: applicationState.activeTrack?.title ?? '',
      artist: applicationState.activeTrack?.artist ?? '',
      artwork: systemArtwork()
    },
    equalizerMixAccess: await equalizerMixAccess(),
    volume: typeof volume === 'function' ? volume() : volume,
    equalizer: equalizer.normalize(applicationState.equalizer)
  }), isCurrent, 'playback')
  return outcome === 'handled'
}
