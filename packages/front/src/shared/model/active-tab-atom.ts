import { commonTypes, commonUtils, initialState } from '@vk-audiopad/common'
import { storageAtom, useAtomValue } from '../lib/atom'
import { usePageActive } from '../lib/page-activity'
import { playlistPageBase, usesEmbeddedTracks } from '../lib/pagination'

const activeTabAtom = storageAtom({
  key: 'activeTab',
  initial: initialState.InitialActiveTab.activeTab,
  default: initialState.DefaultActiveTab.activeTab,
  compareObjects: (prevActiveTab, newActiveTab): boolean => {
    return (
      prevActiveTab != null &&
      newActiveTab != null &&
      prevActiveTab.tab !== commonTypes.ContentTab.UNKNOWN &&
      prevActiveTab.tab === newActiveTab.tab
    )
  }
})

const newHistory = (tab: commonTypes.ActiveTabs): commonTypes.ActiveTabs[] => {
  return commonUtils.isTabWithHistory(tab) ? [...(tab.history ?? []), tab] : [tab]
}

export const useActiveTab = () => {
  return useAtomValue(activeTabAtom, usePageActive())
}

const withoutPreviews = (tab: commonTypes.ActiveTabs): commonTypes.ActiveTabs => {
  if (tab.tab !== commonTypes.ContentTab.PLAYLIST || !tab.playlist.tracks.length || usesEmbeddedTracks(tab.playlist)) return tab
  return { ...tab, playlist: playlistPageBase(tab.playlist) }
}

export const setActiveTab = (next: commonTypes.ActiveTabs): void => {
  const tab = withoutPreviews(next)
  if (!commonUtils.isTabWithHistory(tab) || tab.history == null) {
    activeTabAtom.set(tab)
    return
  }
  // Keep the detail-page marker, but never serialize a breadcrumb's own history.
  const history = tab.history.map(page => withoutPreviews(commonUtils.isTabWithHistory(page) && page.history?.length ? { ...page, history: [] } : page))
  activeTabAtom.set({ ...tab, history })
}

export const onActiveTabChanged = (watcher: (activeTab: commonTypes.ActiveTabs) => void) => {
  activeTabAtom.watch(watcher)
}

export const openSearchPage = (value: string) => {
  setActiveTab({ tab: commonTypes.ContentTab.SEARCH, value })
}

export const openArtistPage = (artist: commonTypes.TrackArtist, keepHistory = false) => {
  setActiveTab({
    tab: commonTypes.ContentTab.ARTIST,
    id: artist.id,
    name: artist.name,
    history: keepHistory ? newHistory(activeTabAtom.get()) : [{ tab: commonTypes.ContentTab.GENERAL }]
  })
}

export const openPlaylistPage = (userId: string, playlist: commonTypes.Playlist, cleanHistory: boolean = false) => {
  setActiveTab({
    tab: commonTypes.ContentTab.PLAYLIST,
    fromId: userId,
    playlist,
    history: cleanHistory ? [{ tab: commonTypes.ContentTab.GENERAL }] : newHistory(activeTabAtom.get())
  })
}

export const openAlbumsPage = (title: string, showAllLink: string) => {
  setActiveTab({
    tab: commonTypes.ContentTab.ALBUMS,
    title,
    showAllLink,
    history: newHistory(activeTabAtom.get())
  })
}
