import { type vkPlaylists } from '@vk-audiopad/common'
import { Icon24PenOutline } from '@vkontakte/icons'
import { Button, Div, Footnote, List, SimpleCell, Spinner } from '@vkontakte/vkui'
import { memo, type ReactNode, useMemo } from 'react'
import { AlbumAuthor, AlbumCoverButton, AlbumStats, AlbumTitle, useAlbumVisibility } from '@/entities/album'
import { useProgressiveCount } from '@/shared/lib/use-progressive-count'
import { HorizontalScroll } from '@/shared/ui/horizontal-scroll'
import { LoadingPlaceholder as Skeleton } from '@/shared/ui/loading-placeholder'
import { MediaCover } from '@/shared/ui/media-cover'
import { TooltipIconButton } from '@/shared/ui/tooltip-icon-button'
import { useOwnedPlaylists } from '../api/playlists'
import { playlistDialogAtom } from '../model/dialog'
import './PlaylistTiles.css'

type Playlist = vkPlaylists.MusicPlaylist

interface PlaylistListProps {
  userId: string
  enabled?: boolean
  busy?: boolean
  tiles?: boolean
  leading?: ReactNode
  renderAction?: (playlist: Playlist) => ReactNode
  onSelect: (playlist: Playlist) => void
}

const playlistKey = (item: Playlist) => `${item.ownerId}_${item.id}`

export const PlaylistList = ({ userId, enabled = true, busy = false, tiles = false, leading, renderAction, onSelect }: PlaylistListProps) => {
  const query = useOwnedPlaylists(userId, enabled, tiles ? 'library' : 'owned')
  const pages = query.data?.pages
  const items = useMemo(() => {
    const unique = new Map<string, Playlist>()
    for (const page of pages ?? []) {
      for (const item of page.items) unique.set(playlistKey(item), item)
    }
    return [...unique.values()]
  }, [pages])
  const count = useProgressiveCount(items.length, enabled, `${userId}:${tiles}`, { initial: 24, size: 100, immediate: 100, continueOnFrame: true })
  const rendering = count < items.length
  const visible = rendering ? items.slice(0, count) : items
  return (
    <>
      {query.isPending && !tiles && <Div><Spinner aria-label='Загрузка плейлистов' /></Div>}
      {!query.isPending && items.length === 0 && !query.isError && <Div><Footnote>У вас пока нет плейлистов</Footnote></Div>}
      {tiles
        ? <HorizontalScroll>
            <div className='vkap_playlist_tiles'>
              {leading}
              {query.isPending && Array.from({ length: 4 }, (_, index) => <div key={`skeleton-${index}`} aria-label='Загрузка плейлистов'><Skeleton height={160} /><Skeleton width='80%' height={16} style={{ marginTop: 12 }} /></div>)}
              {visible.map((item, index) => (
                <PlaylistTile key={playlistKey(item)} item={item} userId={userId} eager={index < 4} busy={busy} onSelect={onSelect} renderAction={renderAction} />
              ))}
              {rendering && <Spinner aria-label='Загрузка плейлистов' />}
            </div>
          </HorizontalScroll>
        : <List>{visible.map(item => <PlaylistOption key={playlistKey(item)} item={item} busy={busy} onSelect={onSelect} />)}</List>}
      {!tiles && rendering && <Div><Spinner aria-label='Загрузка плейлистов' /></Div>}
      {query.isError && <Div><Footnote role='status'>Не удалось загрузить плейлисты</Footnote><Button mode='secondary' onClick={() => { void query.refetch() }}>Повторить</Button></Div>}
      {query.hasNextPage && <Div><Button mode='secondary' disabled={busy || query.isFetching || rendering} loading={query.isFetchingNextPage} onClick={() => { void query.fetchNextPage() }}>Показать ещё</Button></Div>}
    </>
  )
}

type ItemProps = Pick<PlaylistListProps, 'busy' | 'onSelect'> & { item: Playlist }
type TileProps = ItemProps & Pick<PlaylistListProps, 'userId' | 'renderAction'> & { eager: boolean }

const PlaylistTile = memo(function PlaylistTile ({ item, userId, eager, busy, onSelect, renderAction }: TileProps) {
  const { activate, coverProps, deferCover, showActions } = useAlbumVisibility(eager)
  const open = () => { onSelect(item) }
  return (
    <div className='vkap_playlist_tile_item' onFocusCapture={activate}>
      <div className='vkap_playlist_tile_cover vkap_playlist_tile_cover_actions' {...coverProps}>
        <MediaCover images={item.covers ?? []} srcSet={item.coverSrcSet} size={160} fluid eager={eager} deferred={deferCover} />
        <AlbumCoverButton title={item.title} disabled={busy} onClick={open} />
        {showActions && (
          <div className='vkap_playlist_tile_play'>
            {renderAction?.(item)}
            <AlbumStats tracks={item.count} plays={item.plays} />
            {item.ownerId === userId && item.editable && <TooltipIconButton text='Редактировать плейлист' suppressTooltipOnClick icon={Icon24PenOutline} className='vkap_playlist_edit' onClick={() => { playlistDialogAtom.set({ kind: 'edit', userId, playlist: item }) }} />}
          </div>
        )}
      </div>
      <AlbumTitle className='vkap_playlist_tile_title' disabled={busy} onClick={open}>{item.title}</AlbumTitle>
      {item.authorName && <Footnote Component='div' className='vkap_playlist_tile_count'><AlbumAuthor name={item.authorName} avatarUrl={item.authorAvatarUrl} deferAvatar={deferCover} artists={item.authorArtists} ownerId={item.authorOwnerId} subtitleOnly={item.authorIsSubtitle} /></Footnote>}
    </div>
  )
})

const PlaylistOption = memo(function PlaylistOption ({ item, busy, onSelect }: ItemProps) {
  return (
    <div role='listitem'>
      <SimpleCell before={<MediaCover images={item.covers ?? []} srcSet={item.coverSrcSet} size={48} />} subtitle={`Треков: ${item.count}`} multiline aria-disabled={busy || undefined} onClick={() => { if (!busy) onSelect(item) }}>{item.title}</SimpleCell>
    </div>
  )
})
