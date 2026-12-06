import { cast, vkApiClient, vkClient, type commonTypes } from '@vk-audiopad/common'
import { toTitlePlaylist } from '../lib/cast-to-types'
import { samePlaylist } from '../lib/pagination'

export interface FetchPlaylistArgs {
  fromId: string
  playlist: commonTypes.Playlist
}

export interface FetchPlaylistResult {
  playlist: commonTypes.Playlist
}

export const fetchPlaylist = async (fetchArgs: FetchPlaylistArgs, signal?: AbortSignal): Promise<FetchPlaylistResult> => {
  if (fetchArgs.playlist.blockId === fetchArgs.playlist.id || fetchArgs.playlist.isRadio) {
    return await fetchPlaylistByBlockId(fetchArgs, signal)
  }

  return await fetchPlaylistById(fetchArgs, signal)
}

export const fetchMorePlaylistTracks = async (playlist: commonTypes.Playlist): Promise<FetchPlaylistResult> => {
  const resp = await vkClient.request('https://vk.ru/al_audio.php?act=load_block_playlist',
    {
      al: '1',
      block_id: playlist.blockId,
      start_from: playlist.nextOffset
    }
  )

  const page = vkApiResponseToPlaylist(resp)
  if (playlist.followedPlaylist == null || !samePlaylist(playlist, page.playlist)) return page
  return { playlist: { ...page.playlist, accessHash: playlist.accessHash, followedPlaylist: playlist.followedPlaylist } }
}

const fetchPlaylistByBlockId = async (fetchArgs: FetchPlaylistArgs, signal?: AbortSignal): Promise<FetchPlaylistResult> => {
  const resp = await vkClient.request('https://vk.ru/al_audio.php?act=load_block_playlist', {
    al: '1',
    block_id: fetchArgs.playlist.blockId,
    start_from: '0'
  }, signal)

  return vkApiResponseToPlaylist(resp)
}

type PlaylistSource = vkApiClient.VKApiErrorDetails['playlistSource']
type PlaylistIdentity = Pick<commonTypes.Playlist, 'ownerId' | 'id' | 'accessHash'>

const playlistResponseError = (kind: 'unavailable' | 'format', playlistSource: PlaylistSource) => (
  new vkApiClient.VKApiError(kind, { operation: 'load_section', stage: 'response', playlistSource })
)

const fetchPlaylistById = async ({ fromId, playlist }: FetchPlaylistArgs, signal?: AbortSignal): Promise<FetchPlaylistResult> => {
  const original = playlist.originalPlaylist
  const source = original == null ? undefined : 'copy'
  const loaded = await loadPlaylistSection(fromId, playlist, source, signal)
  if (loaded != null) return { playlist: loaded }
  if (original == null || (original.ownerId === playlist.ownerId && original.id === playlist.id)) {
    throw playlistResponseError('unavailable', source)
  }

  const resolved = await loadPlaylistSection(fromId, original, 'original', signal)
  if (resolved == null) throw playlistResponseError('unavailable', 'original')
  if (resolved.ownerId !== original.ownerId || resolved.id !== original.id) throw playlistResponseError('format', 'original')

  return {
    playlist: {
      ...resolved,
      accessHash: original.accessHash || resolved.accessHash,
      followedPlaylist: { ownerId: playlist.ownerId, id: playlist.id }
    }
  }
}

const loadPlaylistSection = async (
  fromId: string, playlist: PlaylistIdentity, playlistSource: PlaylistSource, signal?: AbortSignal
): Promise<commonTypes.Playlist | null> => {
  try {
    const resp = await vkClient.request('https://vk.ru/al_audio.php?act=load_section', {
      access_hash: playlist.accessHash,
      al: '1',
      claim: '0',
      from_id: fromId,
      is_loading_all: '1',
      is_preload: '0',
      offset: '0',
      owner_id: playlist.ownerId,
      playlist_id: playlist.id,
      type: 'playlist'
    }, signal)
    const value = vkClient.parseResponsePayload(resp, [1, 0])
    if (value === false) {
      const status = vkClient.parseResponsePayload(resp, [0])
      if (status === 0 || status === '0') return null
    }
    return toTitlePlaylist(cast.castToJSONObject(value))
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof vkApiClient.VKApiError) {
      throw playlistSource == null ? error : vkApiClient.withVKApiErrorDetails(error, { playlistSource })
    }
    throw playlistResponseError('format', playlistSource)
  }
}

const vkApiResponseToPlaylist = (resp: commonTypes.VKApiResponse): FetchPlaylistResult => {
  const rawPlaylist = cast.castToJSONObject(vkClient.parseResponsePayload(resp, [1, 0]))

  return {
    playlist: toTitlePlaylist(rawPlaylist)
  }
}
