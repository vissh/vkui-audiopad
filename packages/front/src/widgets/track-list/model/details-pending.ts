import { createContext } from 'react'

// Playback can use the first catalog response. Mutations require the confirmed row metadata.
export const TrackDetailsPending = createContext(false)
