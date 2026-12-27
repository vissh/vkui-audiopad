import { commonTypes } from '@vk-audiopad/common'
import { Group, Placeholder, Spacing } from '@vkontakte/vkui'
import { type FC } from 'react'
import { Navigation } from '@/widgets/navigation'
import { TrackList } from '@/widgets/track-list'
import { EditPlaylistButton } from '@/features/manage-playlists'
import { playlistPageBase } from '@/shared/lib/pagination'
import { useActiveTab } from '@/shared/model'
import { InfinityContent } from '@/shared/ui/infinity-content'
import { useBlockPlaylistData, useLoadMoreBlockPlaylistTracksMutation } from '../model/hooks'

interface PlaylistTracksProps {
  userId: string
  playlist: commonTypes.Playlist
  fromId: string
}

export const PlaylistTracks: FC<PlaylistTracksProps> = ({ userId, playlist, fromId }) => {
  const { data: fetchResult, isPending, error } = useBlockPlaylistData(userId, playlist, fromId)
  const activeTab = useActiveTab()
  const title = fetchResult?.playlist.title ?? playlist.title
  const loadMoreMutation = useLoadMoreBlockPlaylistTracksMutation()

  return (
    <InfinityContent
      display={true}
      hasMore={(fetchResult?.playlist.hasMore) ?? false}
      paginationScope={JSON.stringify([userId, 'playlist-tracks', fetchResult?.playlist?.ownerId, fetchResult?.playlist?.id, fetchResult?.playlist?.blockId])}
      pageKey={fetchResult?.playlist?.nextOffset ?? ''}
      loadMoreMutation={loadMoreMutation}
      loadMoreArgs={fetchResult == null ? undefined : { userId, fromId, source: playlistPageBase(playlist), playlist: playlistPageBase(fetchResult.playlist) }}
      error={error}
    >
      <Group>
        <Navigation after={<EditPlaylistButton userId={userId} playlist={playlist} />} />
        <Spacing />

        <TrackList
          isPending={isPending}
          playlist={fetchResult?.playlist}
          header={activeTab.tab === commonTypes.ContentTab.PLAYLIST && activeTab.playlist.title === title ? undefined : title}
        />
        {!isPending && fetchResult?.playlist.tracks.length === 0 && !fetchResult.playlist.hasMore &&
          <Placeholder>В плейлисте пока нет треков. Добавьте их через «Добавить в плейлист» у нужной записи</Placeholder>}
      </Group>
    </InfinityContent>
  )
}
