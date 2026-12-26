import { commitPlayback, getPlaybackOperation, isCurrentPlayer, isRunningPlayback, MAX_PLAYBACK_ATTEMPTS, restorePlayback, waitForPlayback } from '../playback-operation'
import { playbackFailureMessage, playNewTrack, stopPlayback } from './play-new-track'

const MIN_PLAYED_SECONDS_FOR_FRESH_BUDGET = 2

export const onError = async (playbackId: string, playedSeconds = 0): Promise<void> => {
  if (!isCurrentPlayer(playbackId)) return
  const operation = getPlaybackOperation() ?? restorePlayback(playbackId)
  if (operation == null) return
  operation.mediaFailures++
  if (!operation.retryBudgetRenewed && playedSeconds >= MIN_PLAYED_SECONDS_FOR_FRESH_BUDGET && operation.trackId != null) {
    operation.retryBudgetRenewed = true
    operation.visited = new Set([operation.trackId])
    operation.trackAttempts = new Map([[operation.trackId, 1]])
  }
  operation.retryPending = true
  operation.launched = false
  operation.loading = true
  if (!await commitPlayback(() => isRunningPlayback(operation), { played: false })) return
  if (operation.attempts >= MAX_PLAYBACK_ATTEMPTS) {
    await stopPlayback(operation, playbackFailureMessage(operation))
    return
  }
  if (!await waitForPlayback(operation, 300)) return
  operation.retryPending = false
  await playNewTrack(operation.trackId, operation.playlist, operation)
}
