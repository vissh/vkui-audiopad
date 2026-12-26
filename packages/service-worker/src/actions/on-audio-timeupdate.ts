import { commonUtils, type commonTypes } from '@vk-audiopad/common'
import { applicationState } from '../state'
import { commitPlayback, getPlaybackOperation, getRequestedPlayback, isCurrentPlayer } from '../playback-operation'
import { setBadgeText } from '../utils'

let previousDuration = 0
let previousTime = 0
let previousPlaybackId: string | null = null

export const onTimeUpdate = async (message: commonTypes.AudioPlayerTimeupdateMessage): Promise<void> => {
  const isCurrent = (): boolean => {
    if (message.seeked !== true) return isCurrentPlayer(message.playbackId)
    // Pause cancels the operation but retains the launched source for seeking and resume.
    const operation = getPlaybackOperation()
    return message.paused && !getRequestedPlayback() && operation?.launched === true &&
      operation.playbackId === message.playbackId && applicationState.playbackId === message.playbackId
  }
  if (!isCurrent()) return
  const duration = message.duration
  const currentTime = Math.floor(message.currentTime)
  if (message.seeked !== true && previousPlaybackId === message.playbackId && previousDuration === duration && previousTime === currentTime) return
  previousDuration = duration
  previousTime = currentTime
  previousPlaybackId = message.playbackId

  if (!await commitPlayback(isCurrent, { duration, currentTime })) return

  if (message.paused) {
    return
  }

  if (commonUtils.isFirefox()) {
    void chrome.action.setBadgeText({ text: '►' })
    return
  }

  setBadgeText(applicationState.durationMode, duration, currentTime)
}
