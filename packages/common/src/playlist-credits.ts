import { imageUrl } from './catalog-images'
import { type TrackArtist } from './types'

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value != null && !Array.isArray(value)
const text = (value: unknown): string => typeof value === 'string' ? value : ''

interface PlaylistCredits {
  name: string
  avatarUrl: string
  artists?: TrackArtist[]
  ownerId?: string
  isSubtitle?: boolean
}

export const getCredits = (playlist: Record<string, unknown>, profiles: readonly unknown[] = [], groups: readonly unknown[] = []): PlaylistCredits => {
  const original = object(playlist.original) ? playlist.original : playlist
  const ownerId = original.owner_id
  const group = typeof ownerId === 'number' && ownerId < 0
  const owner = (group ? groups : profiles).filter(object).find(item => item.id === (group ? -ownerId : ownerId))
  const artists = Array.isArray(playlist.main_artists)
    ? playlist.main_artists.filter(object).map(artist => ({
      name: text(artist.name).trim(),
      id: typeof artist.id === 'number' && Number.isSafeInteger(artist.id) ? String(artist.id) : text(artist.id)
    })).filter(artist => artist.name.length > 0)
    : []
  const ownerName = owner == null ? '' : text(owner.name) || [text(owner.first_name), text(owner.last_name)].filter(Boolean).join(' ')
  const subtitle = text(playlist.subtitle)
  return {
    name: artists.map(artist => artist.name).join(', ') || ownerName || subtitle,
    avatarUrl: owner == null ? '' : imageUrl(owner.photo_50) || imageUrl(owner.photo_100),
    ...(artists.length > 0 ? { artists } : {}),
    ...(artists.length === 0 && ownerName.length > 0 && typeof ownerId === 'number' && Number.isSafeInteger(ownerId) && ownerId !== 0 ? { ownerId: String(ownerId) } : {}),
    ...(artists.length === 0 && ownerName.length === 0 && subtitle.length > 0 ? { isSubtitle: true } : {})
  }
}
