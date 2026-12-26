import { commandClient, commonUtils, commonTypes } from '@vk-audiopad/common'
import { commitPlayback, getPlaybackIntentRevision, getRequestedPlayback } from '../playback-operation'
import { hasOffscreenDocument, requestPlayerSnapshot } from './player-snapshot'

const path = 'offscreen.html'
let lifecycle = Promise.resolve()
let pendingControls = Promise.resolve()
let documentRevision = 0
let commandRevision = 0
let pendingCommands = 0
let closing = false

const exclusive = <T>(action: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
  const previous = lifecycle
  const task = previous.then(() => {
    signal?.throwIfAborted()
    return action()
  })
  lifecycle = task.then(() => {}, () => {})
  if (signal == null) return task

  // A cancelled session can release the state writer while its turn is pending.
  // Once started, the action owns cancellation and the queue waits for it to settle.
  return new Promise((resolve, reject) => {
    const cancel = (): void => { reject(signal.reason) }
    signal.addEventListener('abort', cancel, { once: true })
    void previous.then(() => { signal.removeEventListener('abort', cancel) })
    void task.then(resolve, reject)
  })
}

export const beginOffscreenCommand = (): (() => void) => {
  commandRevision++
  pendingCommands++
  return () => { pendingCommands-- }
}

export const isOffscreenClosing = (): boolean => closing

export const resetPlayer = async (offscreen: boolean, signal?: AbortSignal, timeoutMs?: number): Promise<void> => {
  const reply = await commandClient.requestCommand({
    target: commonTypes.MessageTarget.OFFSCREEN,
    type: commonTypes.MessageType.RESET_PLAYER
  }, !offscreen, signal, timeoutMs)
  if (!reply.ok) throw new Error('Player could not be reset')
}

export const resetExistingPlayer = async (offscreen: boolean, isCurrent: () => boolean, signal?: AbortSignal): Promise<void> => {
  const reset = async (): Promise<void> => {
    if (!isCurrent()) return
    const player = await requestPlayerSnapshot(offscreen, () => {}, { waitForReady: true, isCurrent })
    if (player != null && isCurrent()) await resetPlayer(offscreen, signal)
  }
  if (!offscreen) return await reset()
  if (signal == null) {
    return await exclusive(async () => {
      if (isCurrent() && await hasOffscreenDocument()) await reset()
    })
  }

  // Block idle closure while allowing volume changes during slow session discovery.
  const finish = beginOffscreenCommand()
  try {
    await withDiscoveredDocument(isCurrent, async exists => {
      if (exists) await reset()
    }, { signal })
  } finally {
    finish()
  }
}

export const resetAfterFailure = async (isCurrent: () => boolean): Promise<void> => {
  await resetExistingPlayer(await commonUtils.offscreenDocumentSupport(), isCurrent)
}

const withDiscoveredDocument = async (isCurrent: () => boolean, action: (exists: boolean) => Promise<void>, options: { signal?: AbortSignal, startup?: boolean, after?: Promise<void> }): Promise<void> => {
  while (isCurrent()) {
    const revision = documentRevision
    // Start the lookup immediately, but keep our place even if it fails early.
    const exists = await hasOffscreenDocument(options).finally(() => options.after)
    if (!isCurrent()) return
    const settled = await exclusive(async () => {
      // An overlapping create or close invalidates the lookup, even if it reported absence.
      if (revision !== documentRevision) return false
      if (isCurrent()) await action(exists)
      return true
    }, options.signal)
    if (settled) return
  }
}

const createDocument = async (): Promise<void> => {
  await chrome.offscreen.createDocument({
    url: path,
    reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK, chrome.offscreen.Reason.WORKERS],
    justification: 'audio-player'
  })
  documentRevision++
}

export type DocumentMode = 'playback' | 'create' | 'existing'

export const setupOffscreenDocument = async (isCurrent: () => boolean = () => true, action: () => Promise<void> = async () => {}, mode: DocumentMode = 'create'): Promise<void> => {
  if (!isCurrent()) return
  // Pause, seek and EQ must reach Audio in order and before resume. A pending
  // launch can be superseded, and must never hold up mute or session reset.
  const after = mode === 'create' ? undefined : pendingControls
  const task = withDiscoveredDocument(isCurrent, async exists => {
    if (!exists && mode === 'existing') return
    if (!exists) await createDocument()
    if (isCurrent()) await action()
  }, { startup: mode === 'playback', after })
  if (mode === 'existing') pendingControls = task.catch(() => {})
  await task
}

export const closeOffscreenDocument = async (request: commonTypes.CloseOffscreenDocumentMessage): Promise<void> => {
  const revision = commandRevision
  const intent = getPlaybackIntentRevision()
  const canClose = (): boolean => commandRevision === revision && getPlaybackIntentRevision() === intent && pendingCommands === 0 && !getRequestedPlayback()
  if (!await commonUtils.offscreenDocumentSupport()) return
  const closed = await exclusive(async () => {
    if (!canClose()) return false
    const player = await requestPlayerSnapshot(true, () => {})
    if (!canClose() || player == null || !player.idle || !player.paused || player.requested || player.documentId !== request.documentId || player.playbackId !== request.playbackId || player.activityRevision !== request.activityRevision) return false
    closing = true
    try {
      await chrome.offscreen.closeDocument()
      documentRevision++
      return true
    } finally {
      closing = false
    }
  })
  // Retirement holds the state writer while waiting for the lifecycle queue.
  // Release the queue before taking the writer to avoid a circular wait.
  if (closed) await commitPlayback(canClose, { played: false, playbackRequested: false, playbackId: null })
}
