import { useState } from 'react'
import { useOnInView } from 'react-intersection-observer'

// Native lazy loading can still start every background in several offscreen rails.
export const useNearbyImage = (eager = false) => {
  const [seen, setSeen] = useState(false)
  const ready = eager || seen || typeof IntersectionObserver === 'undefined'
  const ref = useOnInView(visible => {
    if (visible) setSeen(true)
  }, { rootMargin: '300px', scrollMargin: '0px 330px', skip: ready })
  return { ref, ready, prepare: ready ? undefined : () => { setSeen(true) } }
}
