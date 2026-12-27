import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { catalogImages, vkPlaylistCover, vkPlaylists, type commonTypes } from '@vk-audiopad/common'
import { Icon20DeleteOutline, Icon24ChevronDown, Icon24ChevronUp, Icon24PlaylistOutline } from '@vkontakte/icons'
import { Button, ButtonGroup, Checkbox, Div, File, Footnote, FormItem, Header, Image, Input, List, Search, SimpleCell, Spinner, Textarea } from '@vkontakte/vkui'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { TrackEditButton } from '@/entities/track'
import { useProgressiveCount } from '@/shared/lib/use-progressive-count'
import { MediaCover } from '@/shared/ui/media-cover'
import { type PlaylistDialogRequest } from '../model/dialog'
import './PlaylistEditor.css'

interface PlaylistEditorProps {
  request: PlaylistDialogRequest
  pending: boolean
  locked?: boolean
  onSave: (title: string, description: string, ids: string[], noDiscover: boolean, cover: vkPlaylistCover.PlaylistCoverUpload | null, removeCover: boolean) => void
  onCancel: () => void
  onDelete?: () => void
}

interface PlaylistDraft {
  title: string
  description: string
  noDiscover: boolean
  ids: string[]
  tracks: commonTypes.TrackItem[]
}

const trackId = (id: string) => {
  const keySeparator = id.indexOf('_', id.indexOf('_') + 1)
  return keySeparator < 0 ? id : id.slice(0, keySeparator)
}
const audioId = (track: commonTypes.TrackItem) => track.id + (track.accessKey.length > 0 ? `_${track.accessKey}` : '')

export const PlaylistEditor = ({ request, pending, locked = false, onSave, onCancel, onDelete }: PlaylistEditorProps) => {
  const editing = request.kind === 'edit'
  const [draft, setDraft] = useState<PlaylistDraft | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [search, setSearch] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [cover, setCover] = useState<vkPlaylistCover.PlaylistCoverUpload | null>(null)
  const [removeCover, setRemoveCover] = useState(false)
  const [preview, setPreview] = useState('')
  const [coverPending, setCoverPending] = useState(false)
  const [coverError, setCoverError] = useState(false)
  const upload = useRef<AbortController | null>(null)
  useEffect(() => () => { upload.current?.abort() }, [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const selectCover = async (file: globalThis.File) => {
    upload.current?.abort()
    const controller = new AbortController()
    upload.current = controller
    setCoverPending(true)
    setCoverError(false)
    try {
      if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Unsupported cover file')
      const image = await createImageBitmap(file)
      const valid = image.width >= 300 && image.height >= 300 && image.width <= 7000 && image.height <= 7000
      image.close()
      if (!valid) throw new Error('Unsupported cover dimensions')
      const result = await vkPlaylistCover.upload(request.userId, file, controller.signal)
      if (controller.signal.aborted) return
      setCover(result)
      setRemoveCover(false)
      setPreview(URL.createObjectURL(file))
    } catch {
      if (!controller.signal.aborted) setCoverError(true)
    } finally {
      if (!controller.signal.aborted) setCoverPending(false)
    }
  }
  const controlsDisabled = pending || locked || coverPending
  const query = useQuery({
    queryKey: ['playlistEditor', request.userId, editing ? request.playlist.id : 'new'],
    queryFn: async ({ signal }) => {
      if (!editing) return { title: '', description: '', noDiscover: false, ids: request.kind === 'create' ? request.audioIds : [audioId(request.track)], tracks: request.kind === 'add' ? [request.track] : request.tracks ?? [] }
      const metadata = await vkPlaylists.getPlaylist(request.userId, request.playlist.id, signal)
      const tracks: commonTypes.TrackItem[] = []
      let offset: number | null = 0
      while (offset != null) {
        const page = await vkPlaylists.getTracks(request.userId, request.playlist.id, offset, signal)
        tracks.push(...page.items)
        offset = page.nextOffset
      }
      if (tracks.length !== metadata.count) throw new Error('Playlist changed while loading')
      return { title: metadata.title, description: metadata.description, noDiscover: metadata.noDiscover ?? false, ids: tracks.map(audioId), tracks }
    },
    enabled: editing,
    initialData: editing ? undefined : { title: '', description: '', noDiscover: false, ids: request.kind === 'create' ? request.audioIds : [audioId(request.track)], tracks: request.kind === 'add' ? [request.track] : request.tracks ?? [] },
    staleTime: 0,
    gcTime: 0,
    retry: false,
    networkMode: 'always',
    refetchOnWindowFocus: false
  })
  const library = useInfiniteQuery({
    queryKey: ['playlistTrackPicker', request.userId],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => await vkPlaylists.getTracks(request.userId, undefined, pageParam, signal),
    getNextPageParam: page => page.nextOffset,
    enabled: selecting,
    retry: false,
    networkMode: 'always',
    refetchOnWindowFocus: false
  })
  const initial = query.data
  const value = draft ?? initial
  const change = useCallback((patch: Partial<PlaylistDraft>) => {
    setDraft(previous => {
      const base = previous ?? initial
      return base == null ? null : { ...base, ...patch }
    })
  }, [initial])
  const ids = value?.ids
  const tracks = value?.tracks
  const available = useMemo(() => {
    if (!selecting || !ids || !tracks || !library.data) return []
    const selected = new Set(ids.map(trackId))
    const unique = new Map<string, commonTypes.TrackItem>()
    for (const page of library.data.pages) {
      for (const track of page.items) unique.set(track.id, track)
    }
    const toggleTrack = (track: commonTypes.TrackItem, include: boolean) => {
      const remaining = ids.filter(id => trackId(id) !== track.id)
      change({
        ids: include ? [...remaining, audioId(track)] : remaining,
        tracks: [...tracks.filter(item => item.id !== track.id), track]
      })
    }
    return Array.from(unique.values(), track => ({
      text: `${track.title} ${track.artist}`.toLocaleLowerCase('ru'),
      checkbox: <Checkbox key={track.id} checked={selected.has(track.id)} disabled={controlsDisabled} onChange={event => { toggleTrack(track, event.target.checked) }}>{track.artist} — {track.title}</Checkbox>
    }))
  }, [selecting, ids, tracks, library.data, change, controlsDisabled])
  const normalized = search.trim().toLocaleLowerCase('ru')
  const matches = useMemo(() => available.filter(item => item.text.includes(normalized)).map(item => item.checkbox), [available, normalized])
  if (value == null) return <Div>{query.isError ? <><Footnote role='alert'>Не удалось загрузить плейлист целиком</Footnote><Button mode='secondary' onClick={() => { void query.refetch() }}>Повторить</Button></> : <Spinner aria-label='Загрузка плейлиста' />}</Div>
  return (
    <form onSubmit={event => { event.preventDefault(); if (!pending && !coverPending && value.title.trim().length > 0) onSave(value.title, value.description, value.ids, value.noDiscover, cover, removeCover) }}>
      <div className='vkap_playlist_editor_intro'>
        <div>
          <FormItem top='Название' htmlFor='playlist-title'><Input id='playlist-title' value={value.title} readOnly={controlsDisabled} onChange={event => { change({ title: event.target.value }) }} /></FormItem>
          <FormItem top='Описание' htmlFor='playlist-description'><Textarea id='playlist-description' value={value.description} readOnly={controlsDisabled} onChange={event => { change({ description: event.target.value }) }} /></FormItem>
          <Checkbox checked={value.noDiscover} disabled={controlsDisabled} onChange={event => { change({ noDiscover: event.target.checked }) }}>Скрыть из поиска и рекомендаций</Checkbox>
        </div>
        <div className='vkap_playlist_editor_cover'>
          <MediaCover
            images={preview ? [preview] : removeCover ? [] : editing ? request.playlist.covers ?? [] : []}
            srcSet={editing && !preview && !removeCover ? request.playlist.coverSrcSet : undefined}
            size={120}
          />
          <File accept='image/jpeg,image/png' disabled={controlsDisabled} loading={coverPending} onChange={event => { const file = event.target.files?.[0]; if (file != null) void selectCover(file); event.target.value = '' }}>Обложка</File>
          {(preview || (editing && !removeCover && request.playlist.covers?.length)) ? <Button mode='tertiary' aria-label='Убрать обложку' disabled={controlsDisabled} onClick={() => { upload.current?.abort(); setCover(null); setPreview(''); setRemoveCover(true); setCoverPending(false) }}>Убрать</Button> : null}
        </div>
      </div>
      {coverError && <Div><Footnote role='alert'>Не удалось загрузить обложку. Выберите JPEG или PNG до 5 МБ, размером от 300 до 7000 пикселей</Footnote></Div>}
      <SelectedTracks ids={value.ids} tracks={value.tracks} controlsDisabled={controlsDisabled} change={change} />
      <Div><Button mode='secondary' disabled={controlsDisabled} onClick={() => { setSelecting(!selecting) }}>{selecting ? 'Готово' : 'Добавить аудиозаписи'}</Button></Div>
      {selecting && (
        <>
          <Search aria-label='Поиск среди моих треков' value={search} onChange={event => { setSearch(event.target.value) }} />
          {library.isPending && <Div><Spinner aria-label='Загрузка моих треков' /></Div>}
          {matches}
          {!library.isPending && available.length === 0 && !library.isError && <Div><Footnote>В вашей музыке пока нет треков</Footnote></Div>}
          {library.isError && <Div><Footnote role='alert'>Не удалось загрузить треки</Footnote><Button mode='secondary' onClick={() => { void (library.data == null ? library.refetch() : library.fetchNextPage()) }}>Повторить</Button></Div>}
          {library.hasNextPage && !library.isError && <Div><Button mode='secondary' disabled={library.isFetching} loading={library.isFetchingNextPage} onClick={() => { void library.fetchNextPage() }}>Показать ещё треки</Button></Div>}
        </>
      )}
      {onDelete != null && <Div>{confirmDelete ? <><Footnote>Удалить плейлист из вашей музыки VK?</Footnote><Button appearance='negative' disabled={controlsDisabled} onClick={onDelete}>Да, удалить плейлист</Button></> : <Button mode='tertiary' appearance='negative' disabled={controlsDisabled} onClick={() => { setConfirmDelete(true) }}>Удалить плейлист</Button>}</Div>}
      <Div><ButtonGroup><Button type='submit' disabled={value.title.trim().length === 0 || coverPending} aria-disabled={controlsDisabled || undefined} loading={pending}>{locked ? 'Повторить сохранение обложки' : 'Сохранить'}</Button><Button mode='secondary' onClick={onCancel}>Отмена</Button></ButtonGroup></Div>
    </form>
  )
}

interface SelectedTracksProps extends Pick<PlaylistDraft, 'ids' | 'tracks'> {
  controlsDisabled: boolean
  change: (patch: Partial<PlaylistDraft>) => void
}

const SelectedTracks = memo(function SelectedTracks ({ ids, tracks, controlsDisabled, change }: SelectedTracksProps) {
  const selected = useMemo(() => new Map(tracks.map(track => [track.id, track])), [tracks])
  const [minimum, setMinimum] = useState(0)
  const count = useProgressiveCount(ids.length, true, '', { size: 240, immediate: 36, continueOnFrame: true, minimum })
  const committed = useRef({ ids, count })
  useLayoutEffect(() => { committed.current = { ids, count } }, [ids, count])

  const remove = useCallback((id: string) => {
    change({ ids: committed.current.ids.filter(item => item !== id) })
  }, [change])
  const move = useCallback((id: string, direction: number) => {
    const { ids, count } = committed.current
    const index = ids.indexOf(id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= ids.length) return
    const next = [...ids]
    next[index] = ids[target]
    next[target] = id
    if (target === count) setMinimum(target + 1)
    change({ ids: next })
  }, [change])

  // Reserve space for the pending rows so the picker and save button stay in place.
  const [rowHeight, setRowHeight] = useState(0)
  const measure = useCallback((list: HTMLElement | null) => {
    const row = list?.querySelector<HTMLElement>('[role="listitem"]')
    if (row) setRowHeight(row.offsetHeight)
  }, [])
  const rows = useMemo(() => ids.map((id, index) => {
    const track = selected.get(trackId(id))
    return (
      <SelectedTrack
        key={id}
        id={id}
        track={track}
        missingNumber={track == null ? index + 1 : undefined}
        first={index === 0}
        last={index === ids.length - 1}
        disabled={controlsDisabled}
        move={move}
        remove={remove}
      />
    )
  }), [ids, selected, controlsDisabled, move, remove])
  const remaining = ids.length - count
  return (
    <>
      <Header>Треков: {ids.length}</Header>
      <List getRootRef={remaining ? measure : undefined}>
        {remaining ? rows.slice(0, count) : rows}
      </List>
      {remaining > 0 && <div style={{ height: rowHeight ? rowHeight * remaining : undefined }}><Spinner size='s' aria-label='Загрузка треков' /></div>}
    </>
  )
})

interface SelectedTrackProps {
  id: string
  track?: commonTypes.TrackItem
  missingNumber?: number
  first: boolean
  last: boolean
  disabled: boolean
  move: (id: string, direction: number) => void
  remove: (id: string) => void
}

const SelectedTrack = memo(function SelectedTrack ({ id, track, missingNumber, first, last, disabled, move, remove }: SelectedTrackProps) {
  const label = track?.title ?? missingNumber
  return (
    <SimpleCell
      Component='div'
      role='listitem'
      before={<PlaylistTrackCover track={track} />}
      subtitle={track?.artist}
      after={
        <ButtonGroup gap='s'>
          <TrackEditButton aria-label={`Выше: ${label}`} disabled={disabled || first} onClick={() => { move(id, -1) }}><Icon24ChevronUp /></TrackEditButton>
          <TrackEditButton aria-label={`Ниже: ${label}`} disabled={disabled || last} onClick={() => { move(id, 1) }}><Icon24ChevronDown /></TrackEditButton>
          <TrackEditButton narrow aria-label={`Убрать: ${label}`} disabled={disabled} onClick={() => { remove(id) }}><Icon20DeleteOutline /></TrackEditButton>
        </ButtonGroup>
      }
    >
      {track?.title ?? 'Недоступная аудиозапись'}
    </SimpleCell>
  )
})

const PlaylistTrackCover = ({ track }: { track?: commonTypes.TrackItem }) => {
  const { image, artwork } = catalogImages.trackCoverPair(track?.image ?? '', track?.artwork)
  const [failed, setFailed] = useState<string>()
  const src = (failed === image && catalogImages.imageUrl(artwork)) || image
  return (
    <Image
      size={40}
      loading='lazy'
      src={src || undefined}
      alt=''
      fallbackIcon={<Icon24PlaylistOutline />}
      onError={artwork && image !== failed ? () => { setFailed(image) } : undefined}
    />
  )
}
