import { cast, commonTypes, converter, equalizer, sessionClient, vkClient } from '@vk-audiopad/common'
import { unmaskUrl } from './unmask'

const isDirectStream = (value: unknown): value is string => {
  if (typeof value !== 'string' || !equalizer.isMixSource(value)) return false
  const url = new URL(value)
  return !url.username && !url.password && !url.port
}

const retryStream = (extra: unknown, failures: number): string | undefined => {
  if (typeof extra === 'string') {
    try { extra = JSON.parse(extra) } catch { return }
  }
  if (!sessionClient.isObject(extra) || !Array.isArray(extra.audio_streams)) return
  const mp3: unknown = extra.audio_streams.find((item: unknown) => sessionClient.isObject(item) && item.type === 'mp3')
  if (!sessionClient.isObject(mp3)) return
  const urls = [mp3.url, mp3.fallback_url].filter(isDirectStream)
  return urls[failures - 1]
}

export const fetchTrackInfo = async (ownerId: string, trackId: string, accessKey: string, signal?: AbortSignal, mediaFailures = 0): Promise<commonTypes.TrackItem | null> => {
  const resp = await vkClient.request('https://vk.ru/al_audio.php?act=reload_audios', {
    al: '1',
    audio_ids: trackId + '_' + accessKey
  }, signal)

  const trackInfoList = cast.castToArray(vkClient.parseResponsePayload(resp, [1, 0]))
  if (trackInfoList.length === 0) {
    return null
  }

  const trackInfo = cast.castToArray(trackInfoList[0])
  const url = cast.castToString(trackInfo[commonTypes.AudioTupleIndex.URL])

  const track = converter.toTrackItem(trackInfo)
  if (track.id !== trackId) return null
  track.url = unmaskUrl(url, ownerId)
  // A failed legacy CDN can keep returning the same URL on every reload.
  if (mediaFailures > 0 && track.url.length > 0) {
    track.url = retryStream(trackInfo[commonTypes.AudioTupleIndex.EXTRA], mediaFailures) ?? track.url
  }

  return track
}
