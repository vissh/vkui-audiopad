import { type ComponentPropsWithoutRef } from 'react'
import './TrackEditButton.css'

// Thousands of rows can be mounted in either editor. Keep the buttons keyboard
// accessible without creating a separate VKUI interaction layer for every icon.
type TrackEditButtonProps = Omit<ComponentPropsWithoutRef<'button'>, 'type' | 'className'> & { narrow?: boolean }

export const TrackEditButton = ({ narrow, ...props }: TrackEditButtonProps) => (
  <button type='button' className='vkap_track_edit_button' data-narrow={narrow || undefined} {...props} />
)
