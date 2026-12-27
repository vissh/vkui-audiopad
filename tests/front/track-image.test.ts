// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, expect, it } from 'vitest'
import { TrackImage } from '../../packages/front/src/entities/track/ui/TrackImage'

afterEach(cleanup)

it('retires a failed alternate when a refreshed signature is available for the same thumbnail', () => {
  const props = { imageSrc: 'https://images.invalid/mini', artwork: 'https://images.invalid/full?v=1', trackState: 'normal' } as const
  const view = render(createElement(TrackImage, props))
  const image = () => view.container.querySelector('img')!
  fireEvent.error(image())
  fireEvent.error(image())
  expect(image().classList.contains('vkap_track_cover_failed')).toBe(true)
  const artwork = 'https://images.invalid/full?v=2'
  view.rerender(createElement(TrackImage, { ...props, artwork }))
  expect(image().src).toBe(artwork)
  expect(image().classList.contains('vkap_track_cover_failed')).toBe(false)
  view.rerender(createElement(TrackImage, { ...props, artwork, imageSrc: '' }))
  expect(image().src).toBe(artwork)
})

it('uses the correct physical cover resolution and falls back to the original if the thumbnail fails', () => {
  const imageSrc = 'https://images.invalid/a?size=300x300'
  const artwork = 'https://images.invalid/a?size=160x160'
  const view = render(createElement(TrackImage, { imageSrc, artwork, trackState: 'normal' }))
  const image = view.container.querySelector('img')!
  expect(image.getAttribute('src')).toBe(artwork)
  expect(image.hasAttribute('srcset')).toBe(false)
  fireEvent.error(image)
  const fallback = view.container.querySelector('img')!
  expect(fallback.hasAttribute('srcset')).toBe(false)
  expect(fallback.getAttribute('src')).toBe(imageSrc)
  fireEvent.load(fallback)
  expect(view.container.firstElementChild?.classList.contains('vkap_track_cover_loaded')).toBe(true)
})

it('loads only the icon until an error and tries the artwork at most once', () => {
  const imageSrc = 'https://images.invalid/icon?size=68x68'
  const artwork = 'https://images.invalid/full?size=600x600'
  const view = render(createElement(TrackImage, { imageSrc, artwork, trackState: 'normal' }))
  const image = view.container.querySelector('img')!
  expect(image.getAttribute('src')).toBe(imageSrc)
  expect(view.container.innerHTML).not.toContain(artwork)
  fireEvent.error(image)
  expect(image.getAttribute('src')).toBe(artwork)
  fireEvent.error(image)
  expect(image.getAttribute('src')).toBe(artwork)
  expect(image.classList.contains('vkap_track_cover_failed')).toBe(true)
})

it('reserves cover geometry and retires image failure state when its source changes', () => {
  const view = render(createElement(TrackImage, { imageSrc: 'https://images.invalid/first.jpg', trackState: 'normal' }))
  const first = view.container.querySelector('img')!
  expect(first.getAttribute('width')).toBe('48')
  expect(first.getAttribute('height')).toBe('48')
  expect(first.getAttribute('loading')).toBe('lazy')
  expect(first.closest('[aria-hidden="true"]')).not.toBeNull()
  fireEvent.error(first)
  expect(first.classList.contains('vkap_track_cover_failed')).toBe(true)
  view.rerender(createElement(TrackImage, { imageSrc: 'https://images.invalid/second.jpg', trackState: 'normal' }))
  const second = view.container.querySelector('img')!
  expect(second).not.toBe(first)
  expect(second.classList.contains('vkap_track_cover_failed')).toBe(false)
  view.rerender(createElement(TrackImage, { imageSrc: first.src, trackState: 'normal' }))
  const again = view.container.querySelector('img')!
  expect(again.classList.contains('vkap_track_cover_failed')).toBe(false)
  fireEvent.load(again)
  expect(view.container.firstElementChild?.classList.contains('vkap_track_cover_loaded')).toBe(true)
  view.rerender(createElement(TrackImage, { imageSrc: '', trackState: 'normal' }))
  expect(view.container.querySelector('img')).toBeNull()
  expect(view.container.firstElementChild?.classList.contains('vkap_track_cover_loaded')).toBe(false)
})

it('retains active playback overlays even when idle icons are deferred and disables them in the queue editor', () => {
  const view = render(createElement(TrackImage, { imageSrc: '', trackState: 'paused', showPlayIcon: false }))
  const overlay = () => view.container.querySelector('.vkap_track_cover_overlay')
  expect(overlay()?.classList.contains('vkap_track_cover_overlay_visible')).toBe(true)
  expect(overlay()?.querySelector('.vkuiIcon--play_circle_32')).not.toBeNull()
  view.rerender(createElement(TrackImage, { imageSrc: '', trackState: 'played', showPlayIcon: false }))
  expect(overlay()?.querySelector('.vkuiIcon--pause_circle_32')).not.toBeNull()
  view.rerender(createElement(TrackImage, { imageSrc: '', trackState: 'normal' }))
  expect(overlay()?.classList.contains('vkap_track_cover_overlay_visible')).toBe(false)
  expect(overlay()?.querySelector('.vkuiIcon--play_circle_32')).not.toBeNull()
  view.rerender(createElement(TrackImage, { imageSrc: '', trackState: 'disabled' }))
  expect(overlay()?.classList.contains('vkap_track_cover_overlay_disabled')).toBe(true)
  expect(overlay()?.querySelector('svg')).toBeNull()
  view.rerender(createElement(TrackImage, { imageSrc: '', trackState: 'normal', showOverlay: false }))
  expect(overlay()).toBeNull()
  expect(view.container.querySelector('svg')).toBeNull()
})
