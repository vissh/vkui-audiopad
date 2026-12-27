import { startTransition, useEffect, useState } from 'react'

const FIRST_BATCH = 12
const NEXT_BATCH = 8

interface ProgressiveOptions {
  initial?: number
  size?: number
  continueOnFrame?: boolean
  immediate?: number
  minimum?: number
}

export const useProgressiveCount = (
  total: number,
  active: boolean,
  scope = '',
  { initial = FIRST_BATCH, size = NEXT_BATCH, continueOnFrame = false, immediate = 0, minimum = 0 }: ProgressiveOptions = {}
): number => {
  const [state, setState] = useState({ scope, count: active && total <= immediate ? Math.max(initial, total) : initial })
  // A shortened list must not leave a large mount budget for the next snapshot.
  const retained = state.scope === scope ? Math.min(state.count, Math.max(initial, total)) : initial
  const previousCount = Math.max(minimum, retained)
  const count = active && total > previousCount && total - previousCount <= immediate ? total : previousCount
  if (state.scope !== scope || count !== state.count) setState({ scope, count })

  useEffect(() => {
    if (!active || count >= total) return
    const append = () => {
      startTransition(() => { setState(previous => previous.scope === scope ? { scope, count: Math.min(total, previous.count + size) } : previous) })
    }
    // Reserve the initial idle slot for the first screen. A busy queue can miss every later idle slot.
    if (continueOnFrame && count > initial && typeof window.requestAnimationFrame === 'function') {
      const id = window.requestAnimationFrame(append)
      return () => { window.cancelAnimationFrame(id) }
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(append, { timeout: 200 })
      return () => { window.cancelIdleCallback(id) }
    }
    const id = window.setTimeout(append, 16)
    return () => { window.clearTimeout(id) }
  }, [active, count, total, scope, initial, size, continueOnFrame])

  return Math.min(count, total)
}
