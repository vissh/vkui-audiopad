import { useState } from 'react'
import { useOnInView } from 'react-intersection-observer'

const noHover = typeof matchMedia === 'function' ? matchMedia('(hover: none)') : undefined

export const useAlbumVisibility = (eager: boolean, retainOverlay = false) => {
  const [visibility, setVisibility] = useState<'pending' | 'near' | 'away'>('pending')
  const [activated, setActivated] = useState(false)
  const near = visibility === 'near'
  // Keep focus, pending actions and any one-time editability check alive across scrolling.
  const skip = eager || typeof IntersectionObserver === 'undefined' || noHover?.matches === true || activated || (near && retainOverlay)
  const ref = useOnInView(inView => {
    setVisibility(previous => inView ? 'near' : previous === 'pending' ? 'pending' : 'away')
  }, { rootMargin: '200px', scrollMargin: '0px 320px', skip })
  const activate = skip ? undefined : () => { setActivated(true) }
  return {
    showActions: skip || near,
    deferCover: !skip && visibility === 'pending',
    activate,
    coverProps: {
      ref,
      onPointerEnter: skip || near ? undefined : () => { setVisibility('near') },
      onPointerDownCapture: activate,
      onClickCapture: activate
    }
  }
}
