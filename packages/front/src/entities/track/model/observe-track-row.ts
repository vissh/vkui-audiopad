import { observe } from 'react-intersection-observer'

type Listener = (near: boolean | 'release') => void
const margin = 300
const recentLimit = 128
const lists = new WeakMap<Element, ReturnType<typeof watchList>>()

// Vertical rows stay in the accessibility tree. Only the controls and images need a viewport window.
const watchList = (list: Element) => {
  const panel = list.closest('[role="tabpanel"]')
  const listeners = new Map<Element, Listener>()
  let nearby = new Set<Element>()
  const recent = new Set<Element>()
  let frame: number | undefined

  const update = () => {
    frame = undefined
    const next = new Set<Element>()
    const bounds = panel?.hasAttribute('hidden') ? null : list.getBoundingClientRect()
    const bottom = window.innerHeight + margin
    if (bounds?.height && bounds.top <= bottom && bounds.bottom >= -margin) {
      const rows = list.children
      let first = 0
      let end = rows.length
      // Use actual geometry so zoom, density, and differently sized rows keep working.
      while (first < end) {
        const middle = (first + end) >>> 1
        if (rows[middle].getBoundingClientRect().bottom < -margin) first = middle + 1
        else end = middle
      }
      for (let i = first; i < rows.length; i++) {
        const row = rows[i]
        if (row.getBoundingClientRect().top > bottom) break
        if (listeners.has(row)) next.add(row)
      }
    }
    for (const row of nearby) {
      if (next.has(row)) continue
      recent.add(row)
      listeners.get(row)?.(false)
    }
    for (const row of next) {
      if (nearby.has(row)) continue
      recent.delete(row)
      listeners.get(row)?.(true)
    }
    // Keep short reversals fast without accumulating an image and overlay for every visited row.
    for (const row of recent) {
      if (recent.size <= recentLimit) break
      recent.delete(row)
      listeners.get(row)?.('release')
    }
    nearby = next
  }

  const schedule = () => {
    frame ??= window.requestAnimationFrame(update)
  }
  const resize = new ResizeObserver(schedule)
  resize.observe(list)
  if (panel) resize.observe(panel)
  resize.observe(document.body)
  const reorder = new MutationObserver(schedule)
  reorder.observe(list, { childList: true })
  window.addEventListener('scroll', schedule, { capture: true, passive: true })
  window.addEventListener('resize', schedule)
  return (row: Element, listener: Listener) => {
    listeners.set(row, listener)
    schedule()
    return () => {
      listeners.delete(row)
      nearby.delete(row)
      recent.delete(row)
      if (listeners.size) return
      if (frame != null) window.cancelAnimationFrame(frame)
      resize.disconnect()
      reorder.disconnect()
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      lists.delete(list)
    }
  }
}

export const observeTrackRow = (row: Element, listener: Listener): (() => void) => {
  const list = row.parentElement
  if (list != null) {
    const existing = lists.get(list)
    if (existing) return existing(row, listener)
    if (list.classList.contains('vkap_track_rows') && list.childElementCount >= 128 &&
        typeof ResizeObserver !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      const watch = watchList(list)
      lists.set(list, watch)
      return watch(row, listener)
    }
  }
  return observe(row, listener, { rootMargin: `${margin}px`, scrollMargin: '0px 360px' })
}
