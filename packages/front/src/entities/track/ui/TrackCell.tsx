import { commonUtils } from '@vk-audiopad/common'
import { Cell } from '@vkontakte/vkui'
import { useCallback, useMemo, useRef, useState, type FC, type HTMLAttributes } from 'react'
import { getText } from '@/shared/lib/cast-to-types'
import { hasTextSelection } from '@/shared/lib/text-selection'
import { observeTrackRow } from '../model/observe-track-row'
import { type TrackState } from '../model/types'
import './TrackCell.css'
import { TrackImage } from './TrackImage'

type ActionState = 'unseen' | 'idle' | 'prepared' | 'retained'

interface TrackCellProps {
  title: string
  artist: React.ReactNode
  duration: number
  image: string
  artwork?: string
  trackState: TrackState
  actions?: React.ReactNode
  removed?: boolean
  editMode?: boolean
  onClick?: () => void
  onAdd?: () => void
  onRemove?: () => void
  onDragFinish?: ({ from, to }: { from: number, to: number }) => void
}

export const TrackCell: FC<TrackCellProps> = ({
  title,
  artist,
  duration,
  image,
  artwork,
  trackState,
  actions,
  editMode = false,
  removed = false,
  onClick,
  onRemove,
  onDragFinish
}) => {
  const titleText = useMemo(() => getText(title), [title])
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const eagerActions = editMode || removed || typeof IntersectionObserver === 'undefined'
  const [actionState, setActionState] = useState<ActionState>(eagerActions ? 'idle' : 'unseen')
  // Observer notifications can arrive before React commits the previous timer's update.
  const schedule = useRef<{ state: ActionState, timer?: number }>({ state: actionState })
  const changeActions = useCallback((state: ActionState) => {
    const current = schedule.current
    window.clearTimeout(current.timer)
    if (current.state === 'retained' || current.state === state) return
    current.state = state
    setActionState(state)
  }, [])
  const observeActions = !eagerActions && actionState !== 'retained'
  const rootRef = useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    if (editMode) element.setAttribute('role', 'listitem')
    if (!observeActions) return
    const current = schedule.current
    const stop = observeTrackRow(element, inView => {
      window.clearTimeout(current.timer)
      if (inView === 'release') { changeActions('unseen'); return }
      // Start the thumbnail on approach, independently of the slower action preparation.
      if (inView && current.state === 'unseen') changeActions('idle')
      if (inView && current.state === 'idle') current.timer = window.setTimeout(() => { changeActions('prepared') }, 150)
      if (!inView && current.state === 'prepared') current.timer = window.setTimeout(() => { changeActions('idle') }, 750)
    })
    return () => {
      stop()
      window.clearTimeout(current.timer)
    }
  }, [changeActions, editMode, observeActions])
  const showActions = eagerActions || actionState === 'prepared' || actionState === 'retained'
  const disabled = trackState === 'disabled'
  const showOverlay = !editMode || trackState !== 'normal'

  const rowProps: HTMLAttributes<HTMLDivElement> = {
    className: `vkap_track_cell${!editMode ? ' vkap_track_cell_contained vkap_track_cell_native' : ''}${removed ? ' vkap_track_cell_removed' : ''}${keyboardFocus ? ' vkap_track_cell_keyboard_focus' : ''}`,
    onFocusCapture: event => { changeActions('retained'); setKeyboardFocus(event.target.matches(':focus-visible')) },
    onPointerEnter: () => { changeActions('prepared') },
    onBlurCapture: () => { setKeyboardFocus(false) },
    onPointerDownCapture: () => { changeActions('retained'); setKeyboardFocus(false) },
    onClickCapture: () => { changeActions('retained') },
    onClick: disabled || removed || onClick == null ? undefined : event => { if (!hasTextSelection(event)) onClick() }
  }
  const titleControl = removed || onClick == null
    ? <span className={removed ? 'vkap_track_cell_muted' : undefined}>{titleText}</span>
    : (
        <button
          type='button'
          className='vkap_track_title_button vkap_track_cell_heading'
          disabled={disabled}
          aria-label={`${trackState === 'played' ? 'Приостановить' : 'Воспроизвести'} ${titleText}`}
          onClick={event => { event.stopPropagation(); if (!hasTextSelection(event)) onClick() }}
        >{titleText}
        </button>
      )
  const cover = (editMode && !image && !artwork && !showOverlay) || (actionState === 'unseen' && !eagerActions && trackState === 'normal')
    ? <span aria-hidden='true' className='vkap_track_cover' />
    : <TrackImage imageSrc={image} artwork={artwork} trackState={trackState} showOverlay={showOverlay} showPlayIcon={showActions} />
  if (editMode) {
    return (
      <Cell
        {...rowProps}
        Component='div'
        getRootRef={rootRef}
        draggable
        mode='removable'
        onDragFinish={onDragFinish}
        onRemove={onRemove}
        before={cover}
        after={<span className='vkap_track_cell_actions'>{actions}</span>}
        subtitle={artist}
      >
        {titleControl}
      </Cell>
    )
  }

  const time = duration !== 0 ? commonUtils.toHHMMSS(duration) : ''
  const tail = showActions
    ? (
        <span className='vkap_track_cell_tail vkap_track_cell_after'>
          <span className='vkap_track_cell_actions'>{actions}</span>
          {!removed && <span className='vkap_track_cell_duration'>{time}</span>}
        </span>
      )
    : <span className='vkap_track_cell_duration vkap_track_cell_after'>{time}</span>

  return (
    <div {...rowProps} ref={rootRef} role='listitem' data-disabled={disabled || removed || onClick == null || undefined}>
      {cover}
      <div className='vkap_track_cell_metadata'>
        {removed || onClick == null ? <div className='vkap_track_cell_heading'>{titleControl}</div> : titleControl}
        <div inert={removed} className={`vkap_track_cell_subtitle${removed ? ' vkap_track_cell_muted' : ''}`}>{artist}</div>
      </div>
      {tail}
    </div>
  )
}
