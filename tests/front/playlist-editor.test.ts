// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vkPlaylistCover, vkPlaylists } from '@vk-audiopad/common'
import { AdaptivityProvider, ConfigProvider, Platform } from '@vkontakte/vkui'
import { createElement, type ComponentProps } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PlaylistEditor } from '@/features/manage-playlists/ui/PlaylistEditor'
import { track } from '../helpers/playback'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe () {} unobserve () {} disconnect () {} })
  vi.stubGlobal('matchMedia', vi.fn((media: string) => ({ matches: false, media, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
})
afterEach(cleanup)

const mount = (request: ComponentProps<typeof PlaylistEditor>['request']) => {
  const onSave = vi.fn()
  const editor = createElement(PlaylistEditor, { request, pending: false, onSave, onCancel: vi.fn() })
  const client = new QueryClient()
  const content = createElement(AdaptivityProvider, { children: editor })
  render(createElement(QueryClientProvider, { client, children: createElement(ConfigProvider, { platform: Platform.ANDROID, children: content }) }))
  return onSave
}

const full = 'https://images.invalid/cover-600'
const candidates = `https://images.invalid/cover-300 2x, ${full} 3x`
const editorCover = () => document.querySelector<HTMLImageElement>('.vkap_playlist_editor_cover img')
const edit = async () => {
  const playlist = { id: '5', ownerId: '1', title: 'Original', description: '', count: 0, accessKey: '', covers: [full], coverSrcSet: candidates }
  vi.spyOn(vkPlaylists, 'getPlaylist').mockResolvedValue(playlist)
  vi.spyOn(vkPlaylists, 'getTracks').mockResolvedValue({ items: [], nextOffset: null })
  const save = mount({ kind: 'edit', userId: '1', playlist })
  await screen.findByLabelText('Название')
  return save
}

it('allows edits at the rendering boundary and saves the entire playlist before the later rows mount', () => {
  const pending = vi.fn()
  vi.stubGlobal('requestIdleCallback', pending)
  vi.stubGlobal('cancelIdleCallback', vi.fn())
  const tracks = Array.from({ length: 250 }, (_, i) => track(`1_${i + 1}`))
  const audioIds = tracks.map(item => `${item.id}_key`)
  const save = mount({ kind: 'create', userId: '1', audioIds, tracks })
  const first = screen.getAllByRole('listitem')
  expect(first.length).toBeGreaterThan(1)
  expect(first.length).toBeLessThan(tracks.length)
  const boundary = screen.getByRole('button', { name: `Ниже: 1_${first.length}` })
  boundary.focus()
  fireEvent.click(boundary)
  expect(document.activeElement).toBe(boundary)
  expect(screen.getAllByRole('listitem')[first.length].contains(boundary)).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Убрать: 1_1' }))
  fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Queue' } })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  const expected = [...audioIds]
  const [moved] = expected.splice(first.length - 1, 1)
  expected.splice(first.length, 0, moved)
  expect(save).toHaveBeenCalledWith('Queue', '', expected.slice(1), false, null, false)
  expect(pending).toHaveBeenCalled()
})

it('keeps existing selection rows and their focus through progressive loading', () => {
  const tasks = new Map<number, () => void>()
  let handle = 0
  vi.stubGlobal('requestIdleCallback', (fn: () => void) => { tasks.set(++handle, fn); return handle })
  vi.stubGlobal('cancelIdleCallback', (key: number) => { tasks.delete(key) })
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => { tasks.set(++handle, fn); return handle })
  vi.stubGlobal('cancelAnimationFrame', (key: number) => { tasks.delete(key) })
  const tracks = Array.from({ length: 150 }, (_, i) => track(`1_${i + 1}`))
  mount({ kind: 'create', userId: '1', audioIds: tracks.map(item => item.id), tracks })
  const first = screen.getByRole('button', { name: 'Ниже: 1_1' })
  first.focus()
  expect(document.querySelectorAll('[aria-label^="Ниже:"]').length).toBeLessThan(tracks.length)
  for (let i = 0; i < 10 && tasks.size; i++) {
    const callbacks = [...tasks.values()]
    tasks.clear()
    act(() => { callbacks.forEach(fn => { fn() }) })
  }
  expect(document.querySelectorAll('[aria-label^="Ниже:"]')).toHaveLength(tracks.length)
  expect(document.activeElement).toBe(first)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Ниже: 1_150' }).disabled).toBe(true)
})

it('skips unaffected rows during insertion, reordering and removal, including missing metadata', async () => {
  const read = vi.fn(() => 'Retained')
  const selected = { ...track('1_4'), get title () { return read() } }
  vi.spyOn(vkPlaylists, 'getTracks').mockResolvedValue({ items: [track('1_8')], nextOffset: null })
  mount({ kind: 'create', userId: '1', audioIds: ['1_1', '1_2', '1_3', '1_4', '1_5'], tracks: [track('1_1'), track('1_2'), selected, track('1_5')] })
  read.mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'Ниже: 1_1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Убрать: 1_2' }))
  expect(screen.getByRole('button', { name: 'Убрать: 2' })).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Добавить аудиозаписи' }))
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Artist — 1_8' }))
  expect(screen.getByRole('button', { name: 'Убрать: 1_8' })).toBeDefined()
  expect(read).not.toHaveBeenCalled()
})

it('uses the existing cover candidates and keeps the original as a fallback', async () => {
  await edit()
  expect(editorCover()).toMatchObject({ width: 120, height: 120, srcset: candidates, src: full })
  fireEvent.error(editorCover()!)
  expect(editorCover()).toMatchObject({ srcset: '', src: full })
})

it('never substitutes the original cover for an uploaded preview or a removed cover', async () => {
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 400, height: 400, close: vi.fn() })))
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL () { return 'blob:synthetic-cover' }
    static revokeObjectURL () {}
  })
  vi.spyOn(vkPlaylistCover, 'upload').mockResolvedValue({ identity: { userId: '1', epoch: 'test' }, payload: {} })
  const save = await edit()
  const file = new File(['synthetic'], 'cover.png', { type: 'image/png' })
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } })
  await waitFor(() => { expect(editorCover()).toMatchObject({ src: 'blob:synthetic-cover', srcset: '' }) })
  fireEvent.click(screen.getByRole('button', { name: 'Убрать обложку' }))
  expect(editorCover()).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(save).toHaveBeenCalledWith('Original', '', [], false, null, true)
})

it('chooses the smaller signed icon from a restored queue and tries the larger image only once', () => {
  const large = 'https://images.invalid/a?size=300x300&sig=old'
  const small = 'https://images.invalid/a?size=160x160&sig=new'
  const item = { ...track('1_10'), image: large, artwork: small }
  mount({ kind: 'create', userId: '1', audioIds: [item.id], tracks: [item] })
  const row = screen.getByRole('listitem')
  const image = row.querySelector('img')!
  expect(image).toMatchObject({ src: small, width: 40, height: 40 })
  expect(image.getAttribute('loading')).toBe('lazy')
  expect(row.innerHTML).not.toContain('300x300')
  fireEvent.error(image)
  expect(image.src).toBe(large)
  fireEvent.error(image)
  expect(row.querySelectorAll('img')).toHaveLength(1)
  expect(image.src).toBe(large)
})

it('keeps selected rows idle during typing and preserves edits, order and access keys in the picker', async () => {
  const read = vi.fn(() => 'Selected')
  const readOption = vi.fn(() => 'Новая')
  const selected = { ...track('1_10'), get title () { return read() } }
  const other = { ...track('1_1'), get title () { return readOption() }, accessKey: 'add_key' }
  vi.spyOn(vkPlaylists, 'getTracks').mockResolvedValue({ items: [track('1_10'), other], nextOffset: null })
  const save = mount({ kind: 'create', userId: '1', audioIds: ['1_10_keep_key', '-2_1'], tracks: [selected, track('-2_1')] })
  expect(read).toHaveBeenCalled()
  read.mockClear()
  fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Draft' } })
  fireEvent.click(screen.getByRole('button', { name: 'Добавить аудиозаписи' }))
  expect((await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Artist — 1_10' })).checked).toBe(true)
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Artist — Новая' }).checked).toBe(false)
  readOption.mockClear()
  fireEvent.change(screen.getByLabelText('Поиск среди моих треков').querySelector('input')!, { target: { value: ' НОВ ' } })
  expect(screen.queryByRole('checkbox', { name: 'Artist — 1_10' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Описание'), { target: { value: 'Edited' } })
  expect(read).not.toHaveBeenCalled()
  expect(readOption).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Artist — Новая' }))
  fireEvent.click(screen.getByRole('button', { name: 'Убрать: -2_1' }))
  fireEvent.click(screen.getByRole('button', { name: 'Выше: Новая' }))
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(save).toHaveBeenCalledWith('Draft', 'Edited', ['1_1_add_key', '1_10_keep_key'], false, null, false)
})

it('refreshes filtered choices on pagination and keeps a single checkbox for repeated tracks', async () => {
  const original = { ...track('-2_1'), title: 'First' }
  const updated = { ...original, title: 'New name', accessKey: 'new_key' }
  vi.spyOn(vkPlaylists, 'getTracks')
    .mockResolvedValueOnce({ items: [original], nextOffset: 1 })
    .mockResolvedValueOnce({ items: [updated, track('2_1')], nextOffset: null })
  const save = mount({ kind: 'create', userId: '1', audioIds: ['-2_1_old_key'], tracks: [original] })
  fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Paged' } })
  fireEvent.click(screen.getByRole('button', { name: 'Добавить аудиозаписи' }))
  const more = await screen.findByRole('button', { name: 'Показать ещё треки' })
  const search = screen.getByLabelText('Поиск среди моих треков').querySelector('input')!
  fireEvent.change(search, { target: { value: 'new' } })
  fireEvent.click(more)
  const choice = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Artist — New name' })
  expect(choice.checked).toBe(true)
  fireEvent.change(search, { target: { value: '' } })
  expect(screen.queryByRole('checkbox', { name: 'Artist — First' })).toBeNull()
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Artist — 2_1' }).checked).toBe(false)
  fireEvent.click(choice)
  expect(choice.checked).toBe(false)
  fireEvent.click(choice)
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(save).toHaveBeenCalledWith('Paged', '', ['-2_1_new_key'], false, null, false)
})
