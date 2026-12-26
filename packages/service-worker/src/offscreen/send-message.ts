import { commonUtils, commandClient, messageValidation, commonTypes } from '@vk-audiopad/common'
import { type DocumentMode, beginOffscreenCommand, setupOffscreenDocument } from './setup'
import { requestPlayerSnapshot } from './player-snapshot'

const LAUNCH_REPLY_TIMEOUT_MS = 2000

export const sendOffscreenMessage = async (message: commonTypes.OffscreenMessage | (() => commonTypes.OffscreenMessage | Promise<commonTypes.OffscreenMessage>), isCurrent: () => boolean = () => true, mode: DocumentMode = 'existing'): Promise<commonTypes.CommandOutcome | undefined> => {
  let outcome: commonTypes.CommandOutcome | undefined
  const payload = async (): Promise<commonTypes.OffscreenMessage> => typeof message === 'function' ? message() : message
  const deliver = async (prepared: commonTypes.OffscreenMessage, background: boolean): Promise<void> => {
    if (!messageValidation.isPlayerCommand(prepared)) throw new Error('Invalid player command')
    const launching = prepared.type === commonTypes.MessageType.PLAY_TRACK
    const reply = await commandClient.requestCommand(prepared, background, undefined, launching ? LAUNCH_REPLY_TIMEOUT_MS : undefined)
    if (reply.ok) {
      outcome = reply.outcome
      return
    }
    // Audio may have accepted the source before the reply was lost.
    if (launching) {
      const player = await requestPlayerSnapshot(!background, () => {}, { waitForReady: true })
      if (player?.hasSource === true && player.playbackId === prepared.playbackId && !player.failed && !player.ended) {
        outcome = 'handled'
        return
      }
    }
    throw new Error('Player command unavailable')
  }
  const finish = beginOffscreenCommand()
  try {
    if (await commonUtils.offscreenDocumentSupport()) {
      await setupOffscreenDocument(isCurrent, async () => {
        await requestPlayerSnapshot(true, () => {}, { waitForReady: true, isCurrent })
        if (!isCurrent()) return
        const prepared = await payload()
        if (isCurrent()) await deliver(prepared, false)
      }, mode)
    } else {
      if (!isCurrent()) return
      await requestPlayerSnapshot(false, () => {}, { waitForReady: true, isCurrent })
      if (!isCurrent()) return
      const prepared = await payload()
      if (isCurrent()) await deliver(prepared, true)
    }
    return outcome
  } finally {
    finish()
  }
}
