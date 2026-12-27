const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value != null && !Array.isArray(value)

export const imageUrl = (value: unknown): string => {
  if (typeof value !== 'string' || !value) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : ''
  } catch { return '' }
}

export const bestImage = (value: unknown): string => {
  if (typeof value === 'string') return imageUrl(value)
  if (Array.isArray(value)) {
    const images = value.filter(object).sort((left, right) => Number(right.width ?? 0) - Number(left.width ?? 0))
    for (const item of images) {
      const url = bestImage(item)
      if (url) return url
    }
    return ''
  }
  if (!object(value)) return ''
  for (const key of ['photo_600', 'photo_300', 'photo_270', 'photo_135', 'photo_68', 'url', 'src']) {
    const url = imageUrl(value[key])
    if (url.length > 0) return url
  }
  return bestImage(value.sizes)
}

const tileImage = (photo: unknown, pixels: number, fallback: string): string => {
  if (!object(photo)) return fallback
  for (const width of [34, 68, 135, 270, 300]) {
    if (width < pixels) continue
    const url = imageUrl(photo[`photo_${width}`])
    if (url) return url
  }
  return fallback
}

export const playlistCovers = (value: unknown, collagePixels?: number): string[] => {
  if (!object(value)) return []
  const thumbs = Array.isArray(value.thumbs) ? value.thumbs : []
  const collage = []
  for (const thumb of thumbs) {
    const url = bestImage(thumb)
    if (url) collage.push({ thumb, url })
    if (collage.length === 4) break
  }
  if (collage.length > 0) {
    return collage.map(({ thumb, url }, index) => {
      if (collagePixels == null || collage.length === 1) return url
      // GridAvatar crops two full-height tiles, or only the first in a three-tile collage.
      const tall = collage.length === 2 || (collage.length === 3 && index === 0)
      return tileImage(thumb, tall ? collagePixels : collagePixels / 2, url)
    })
  }
  const cover = bestImage(value.photo)
  return cover.length > 0 ? [cover] : []
}

export const playlistCoverSrcSet = (value: unknown, size = 144): string | undefined => {
  if (!object(value)) return
  const thumbs = Array.isArray(value.thumbs) ? value.thumbs : []
  const photo = thumbs.length === 1 ? thumbs[0] : value.photo
  if (thumbs.length > 1 || !object(photo)) return
  const source = (width: number) => {
    const url = imageUrl(photo[`photo_${width}`])
    return url.endsWith(',') ? '' : url
  }
  const large = source(600)
  if (!large) return
  const medium = source(300)
  const small = source(270)
  // The 160 px library tile is just over the 300w cutoff on a 2x screen.
  if (size === 160 && small && medium && medium !== large) return `${small} 1x, ${medium} 2x, ${large} 3x`
  const candidates: string[] = []
  const add = (url: string, width: number) => {
    if (url && url !== large) candidates.push(`${url} ${width}w`)
  }
  if (size === 48) {
    add(source(68), 68)
    add(source(135), 135)
  }
  add(small, 270)
  if (size !== 48 || !small) add(medium, 300)
  return candidates.length > 0 ? [...candidates, `${large} 600w`].join(', ') : undefined
}

const squareSize = (url: string) => Number(/[?&]size=([1-9]\d{0,4})x\1(?:&|$)/.exec(url)?.[1])

// Older queues and VK tuples may carry the larger signed variant first.
export const reversedTrackCovers = (image: string, artwork: string): boolean =>
  image.startsWith('https://') && artwork.startsWith('https://') &&
  image.slice(0, image.indexOf('?')) === artwork.slice(0, artwork.indexOf('?')) &&
  squareSize(image) > squareSize(artwork)

export const trackCoverPair = (image: string, artwork = '') => {
  if (!artwork || artwork === image) return { image }
  if (!image) return { image: imageUrl(artwork) }
  return reversedTrackCovers(image, artwork) ? { image: artwork, artwork: image } : { image, artwork }
}

type TrackCovers = { image: string, artwork?: string }

// reload_audios may return a smaller pair than the catalog for the same cover.
export const systemArtwork = (track: TrackCovers, queued?: TrackCovers): string => {
  const fresh = trackCoverPair(track.image, track.artwork)
  const current = fresh.artwork ?? fresh.image
  if (!queued) return current
  const saved = trackCoverPair(queued.image, queued.artwork)
  const candidate = saved.artwork ?? saved.image
  if (!current) return candidate
  if (squareSize(candidate) > 600) return current
  if (current === saved.image && saved.artwork) return candidate
  return reversedTrackCovers(candidate, current) ? candidate : current
}

export const legacyTrackCovers = (value: string) => {
  if (!value) return { image: '' }
  const [first, second] = value.split(/,(?=(?:https?:)?\/\/)/, 2)
  const absolute = (src = '') => imageUrl(src.startsWith('//') ? `https:${src}` : src)
  return trackCoverPair(absolute(first), absolute(second))
}

// Only use variants supplied by VK. Rewriting size or quality invalidates signed URLs.
export const trackThumbnails = (thumb: unknown, pixels: number) => {
  if (!thumb) return { image: '' }
  const sizes = Array.isArray(thumb) ? thumb : object(thumb) ? thumb.sizes : undefined
  const variants = new Map<number, string>()
  if (object(thumb)) {
    for (const width of [34, 68, 135, 270, 300, 600, 1200]) {
      const url = imageUrl(thumb[`photo_${width}`])
      if (url) variants.set(width, url)
    }
  }
  if (Array.isArray(sizes)) {
    for (const item of sizes) {
      if (!object(item) || typeof item.width !== 'number' || !Number.isFinite(item.width) || item.width <= 0 || variants.has(item.width)) continue
      const url = imageUrl(item.url) || imageUrl(item.src)
      if (url) variants.set(item.width, url)
    }
  }
  if (!variants.size) return { image: bestImage(thumb) }
  const widths = [...variants.keys()].sort((a, b) => a - b)
  // Keep a usable small icon if the next available size is the full original.
  const icons = widths.filter(width => width <= 300)
  const icon = icons.find(width => width >= pixels) ?? icons[icons.length - 1] ?? widths[0]
  const bounded = widths.filter(width => width <= 600)
  const large = bounded[bounded.length - 1]
  const artwork = large >= 135 ? large : widths.find(width => width > 600) ?? large
  return trackCoverPair(variants.get(icon)!, variants.get(artwork))
}
