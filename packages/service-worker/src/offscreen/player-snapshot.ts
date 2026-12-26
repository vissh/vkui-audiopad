import { commandClient, commonTypes, commonUtils, messageValidation, sessionClient } from '@vk-audiopad/common'

const SNAPSHOT_TIMEOUT_MS = 2000

const lookupDocument = async (): Promise<boolean> => {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [chrome.runtime.getURL('offscreen.html')]
  })
  return contexts.length > 0
}

export const hasOffscreenDocument = async ({ signal, startup = false }: { signal?: AbortSignal, startup?: boolean } = {}): Promise<boolean> => {
  signal?.throwIfAborted()
  const lookup = lookupDocument()
  // The session owner cancels discovery when the caller leaves or its shared deadline expires.
  if (signal != null) return await commonUtils.withTimeout(() => lookup, sessionClient.TIMEOUT_MS, signal)
  try {
    return await commonUtils.withTimeout(() => lookup, SNAPSHOT_TIMEOUT_MS)
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'TimeoutError')) throw error
  }

  // A live player can confirm its presence while Chrome is still enumerating contexts.
  // Only getContexts can confirm absence and allow creation.
  const probe = new AbortController()
  try {
    return await Promise.race([
      lookup,
      probePlayer(true, () => {}, { waitForReady: true, signal: probe.signal }).then(() => true)
    ])
  } catch (error) {
    if (!startup) throw error
  } finally {
    probe.abort()
  }

  // A cold start has no listener. Allow a late empty result or one fresh
  // lookup to confirm absence within the command deadline.
  return await commonUtils.withTimeout(() => Promise.any([lookup, lookupDocument()]), commandClient.TIMEOUT_MS - 2 * SNAPSHOT_TIMEOUT_MS)
}

const validSnapshot = (value: unknown): value is commonTypes.PlayerSnapshot => {
  if (typeof value !== 'object' || value == null) return false
  const snapshot = value as Record<string, unknown>
  return typeof snapshot.documentId === 'string' &&
    typeof snapshot.activityRevision === 'number' && Number.isSafeInteger(snapshot.activityRevision) && snapshot.activityRevision >= 0 &&
    typeof snapshot.idle === 'boolean' && (snapshot.playbackId === null || typeof snapshot.playbackId === 'string') &&
    ['hasSource', 'requested', 'paused', 'playing', 'ended', 'failed'].every(key => typeof snapshot[key] === 'boolean') &&
    ['currentTime', 'duration'].every(key => typeof snapshot[key] === 'number' && Number.isFinite(snapshot[key]) && snapshot[key] >= 0)
}

interface SnapshotOptions {
  startup?: boolean
  waitForReady?: boolean
  isCurrent?: () => boolean
}

export const requestPlayerSnapshot = async (offscreen: boolean, acceptMedia: () => void, options: SnapshotOptions = {}): Promise<commonTypes.PlayerSnapshot | null> => {
  if (offscreen && !options.waitForReady && !await hasOffscreenDocument({ startup: options.startup })) {
    acceptMedia()
    return null
  }
  return await probePlayer(offscreen, acceptMedia, options)
}

const probePlayer = async (offscreen: boolean, acceptMedia: () => void, { waitForReady = false, isCurrent = () => true, signal }: SnapshotOptions & { signal?: AbortSignal }): Promise<commonTypes.PlayerSnapshot | null> => {
  return await new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID()
    let removeBridge = (): void => {}
    let retry: ReturnType<typeof setInterval> | undefined
    const cleanup = (): void => {
      signal?.removeEventListener('abort', fail)
      clearTimeout(timer)
      clearInterval(retry)
      chrome.runtime.onMessage.removeListener(runtimeReceive)
      removeBridge()
    }
    const fail = (): void => {
      cleanup()
      reject(new Error('Player snapshot unavailable'))
    }
    const receive = (message: unknown): void => {
      if (!sessionClient.isObject(message)) return
      if (message.target !== commonTypes.MessageTarget.SERVICE_WORKER || message.type !== commonTypes.MessageType.PLAYER_SNAPSHOT || message.requestId !== requestId) return
      if (!validSnapshot(message.snapshot)) {
        fail()
        return
      }
      cleanup()
      acceptMedia()
      resolve(message.snapshot)
    }
    const timer = setTimeout(fail, SNAPSHOT_TIMEOUT_MS)
    signal?.addEventListener('abort', fail)
    const runtimeReceive = (message: unknown, sender: chrome.runtime.MessageSender): void => {
      if (messageValidation.isTrustedSender(sender)) receive(message)
    }
    chrome.runtime.onMessage.addListener(runtimeReceive)
    const message: commonTypes.GetPlayerSnapshotMessage = {
      target: commonTypes.MessageTarget.OFFSCREEN,
      type: commonTypes.MessageType.GET_PLAYER_SNAPSHOT,
      requestId
    }
    const send = (): void => {
      if (!isCurrent()) {
        cleanup()
        resolve(null)
        return
      }
      try {
        if (offscreen) void chrome.runtime.sendMessage(message).catch(() => { if (!waitForReady) fail() })
        else commonUtils.sendBackgroundMessage(message)
      } catch {
        fail()
      }
    }
    try {
      if (!offscreen) removeBridge = commonUtils.addBackgroundMessageListener(receive)
      if (waitForReady) retry = setInterval(send, 50)
      send()
    } catch {
      fail()
    }
  })
}
