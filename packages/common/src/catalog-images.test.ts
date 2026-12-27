import { expect, it } from 'vitest'
import { bestImage, imageUrl, playlistCovers, playlistCoverSrcSet, reversedTrackCovers, systemArtwork } from './catalog-images'

it('uses the best matching system artwork while keeping the icon and fresh cover independent', () => {
  const cover = (size: number) => `https://images.invalid/cover?size=${size}x${size}`
  const fresh = { image: cover(160), artwork: cover(300) }
  const saved = { image: cover(135), artwork: cover(600) }
  expect(systemArtwork(fresh, saved)).toBe(cover(600))
  expect(systemArtwork(fresh, { image: cover(600) })).toBe(cover(600))
  expect(systemArtwork(fresh, { image: cover(1200) })).toBe(cover(300))
  expect(systemArtwork(fresh, { image: '', artwork: 'https://images.invalid/other?size=600x600' })).toBe(cover(300))
  const changed = { image: 'https://images.invalid/new?size=135x135' }
  expect(systemArtwork(changed, saved)).toBe(changed.image)
  const linked = { image: 'https://images.invalid/icon', artwork: 'https://images.invalid/large' }
  expect(systemArtwork({ image: linked.image }, linked)).toBe(linked.artwork)
  expect(systemArtwork(saved, fresh)).toBe(cover(600))
  expect(systemArtwork({ image: '' }, saved)).toBe(cover(600))
  expect(systemArtwork({ image: cover(300), artwork: cover(160) })).toBe(cover(300))
  expect(fresh.image).toBe(cover(160))
})

it('offers signed 300 and 600 px variants of the same standalone playlist photo', () => {
  const photo = { photo_300: 'https://images.invalid/3?crop=1,2&sig=a%2Bb', photo_600: 'https://images.invalid/6' }
  expect(playlistCoverSrcSet({ photo })).toBe(`${photo.photo_300} 300w, ${photo.photo_600} 600w`)
  expect(playlistCoverSrcSet({ photo, thumbs: [photo] })).toBe(playlistCoverSrcSet({ photo }))
  expect(playlistCoverSrcSet({ photo: { ...photo, photo_300: 'javascript:invalid' } })).toBeUndefined()
  expect(playlistCoverSrcSet({ photo: { photo_300: photo.photo_300 } })).toBeUndefined()
  expect(playlistCoverSrcSet({ photo: { ...photo, photo_300: photo.photo_600 } })).toBeUndefined()
})

it('uses both orders of an explicitly sized VK track cover pair without manufacturing CDN URLs', () => {
  const full = 'https://images.invalid/cover?size=300x300&crop=1,2&sig=a%2Bb'
  const thumb = 'https://images.invalid/cover?crop=1,2&size=160x160'
  expect(reversedTrackCovers(full, thumb)).toBe(true)
  expect(reversedTrackCovers(thumb, full)).toBe(false)
  for (const other of ['', full, 'javascript:invalid?size=135x135', 'https://images.invalid/different?size=135x135', thumb.replace('160x160', '160x80'), thumb + ' 1x, https://images.invalid/other']) {
    expect(reversedTrackCovers(full, other)).toBe(false)
  }
})

it('sizes each collage tile for the longest displayed edge after ignoring invalid tiles', () => {
  const tile = (i: number) => Object.fromEntries([68, 135, 270, 300, 600].map(w => [`photo_${w}`, `https://images.invalid/${i}/${w}`]))
  const thumbs = [tile(1), null, tile(2), tile(3), tile(4)]
  for (const [n, expected] of [[2, [300, 300]], [3, [300, 270, 270]], [4, [270, 270, 270, 270]]] as const) {
    expect(playlistCovers({ thumbs: thumbs.slice(0, n + 1) }, 300)).toEqual(expected.map((width, i) => `https://images.invalid/${i + 1}/${width}`))
  }
  expect(playlistCovers({ thumbs }, 96)).toEqual([1, 2, 3, 4].map(i => `https://images.invalid/${i}/68`))
  expect(playlistCovers({ thumbs: [tile(1), { photo_135: 'https://images.invalid/2/135' }] }, 480)).toEqual(['https://images.invalid/1/600', 'https://images.invalid/2/135'])
})

it('selects single thumbnail variants from the same photo for library tiles and the small picker', () => {
  const thumb = Object.fromEntries([68, 135, 270, 300, 600].map(w => [`photo_${w}`, `https://images.invalid/${w}`]))
  const playlist = { photo: { photo_600: 'https://images.invalid/unrelated' }, thumbs: [thumb] }
  expect(playlistCoverSrcSet(playlist, 160)).toBe('https://images.invalid/270 1x, https://images.invalid/300 2x, https://images.invalid/600 3x')
  expect(playlistCoverSrcSet(playlist, 48)).toBe('https://images.invalid/68 68w, https://images.invalid/135 135w, https://images.invalid/270 270w, https://images.invalid/600 600w')
  expect(playlistCoverSrcSet({ thumbs: [thumb, thumb] }, 48)).toBeUndefined()
})

it.each([1, 2, 3, 4])('keeps all %d server collage tiles when photo repeats its first tile', count => {
  const thumbs = Array.from({ length: count }, (_, index) => ({ photo_600: `https://images.invalid/${index}.jpg` }))
  expect(playlistCovers({ photo: thumbs[0], thumbs })).toEqual(thumbs.map(thumb => thumb.photo_600))
})

it('uses the largest standalone cover when usable collage tiles are absent', () => {
  const photo = { photo_68: 'https://images.invalid/small.jpg', photo_600: 'https://images.invalid/large.jpg' }
  expect(playlistCovers({ photo })).toEqual(['https://images.invalid/large.jpg'])
  expect(playlistCovers({ photo, thumbs: [null, { photo_300: 'javascript:invalid' }] })).toEqual(['https://images.invalid/large.jpg'])
})

it('keeps at most four individual covers in server order without mutating their sizes', () => {
  const sizes = Object.freeze([{ width: 68, url: 'https://images.invalid/small.jpg' }, { width: 300, url: 'https://images.invalid/large.jpg' }])
  expect(bestImage(sizes)).toBe('https://images.invalid/large.jpg')
  expect(sizes[0].width).toBe(68)
  expect(playlistCovers({ thumbs: Array.from({ length: 5 }, (_, index) => ({ photo_300: `https://images.invalid/${index}.jpg` })) })).toEqual(Array.from({ length: 4 }, (_, index) => `https://images.invalid/${index}.jpg`))
})

it.each(['javascript:alert(1)', 'data:text/html,private', 'http://images.invalid/cover.jpg', '', null, {}])('rejects unsafe or missing image URLs: %j', value => {
  expect(imageUrl(value)).toBe('')
})

it('tolerates missing and malformed cover metadata', () => {
  expect(playlistCovers({ photo: null, thumbs: [{ sizes: [{ width: 100, url: 'https://images.invalid/fallback.jpg' }] }, { photo_300: 3 }] })).toEqual(['https://images.invalid/fallback.jpg'])
  expect(playlistCovers(null)).toEqual([])
})
