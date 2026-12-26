import { expect, it } from 'vitest'
import { isPlayerCommand, isRuntimeMessage, isTrustedSender } from '../../packages/common/src/message-validation'
import { MessageTarget, MessageType } from '../../packages/common/src/types'
import { createChrome } from '../helpers/chrome'
import { playlist, track } from '../helpers/playback'

it('validates nested playlist and queue input instead of trusting static types', () => {
  const message = { target: MessageTarget.SERVICE_WORKER, type: MessageType.ACTIVE_TRACK, trackId: '1_1', playlist: playlist(['1_1']) }
  expect(isPlayerCommand(message)).toBe(true)
  expect(isPlayerCommand({ ...message, playlist: { ...message.playlist, tracks: [{ ...track('1_1'), duration: NaN }] } })).toBe(false)
  expect(isPlayerCommand({ ...message, playlist: { ...message.playlist, tracks: [null] } })).toBe(false)
  expect(isPlayerCommand({ ...message, playlist: { ...message.playlist, tracks: [{ ...track('1_1'), artwork: 123 }] } })).toBe(false)
  expect(isPlayerCommand({ ...message, playlist: { ...message.playlist, isVkMix: 'true' } })).toBe(false)
})

it.each([null, [], {}, { target: 'service-worker', type: 'unknown' }, { target: MessageTarget.SERVICE_WORKER, type: 'reload-track' }, { target: 'offscreen', type: 'change-volume', value: 2 }, { target: 'offscreen', type: 'change-current-time', value: -1 }, { target: 'service-worker', type: 'current-time', value: Infinity }, { target: 'service-worker', type: 'play-or-pause', played: 'false' }])('rejects malformed input %#', input => {
  expect(isRuntimeMessage(input)).toBe(false)
})

it.each([
  { target: MessageTarget.SERVICE_WORKER, type: MessageType.CURRENT_TIME },
  { target: MessageTarget.OFFSCREEN, type: MessageType.CHANGE_CURRENT_TIME }
])('checks the optional seek source for $target', command => {
  const seek = { ...command, value: 12 }
  expect(isPlayerCommand(seek)).toBe(true)
  expect(isPlayerCommand({ ...seek, playbackId: 'source' })).toBe(true)
  for (const playbackId of [null, '', 42]) expect(isPlayerCommand({ ...seek, playbackId })).toBe(false)
})

it('requires media session metadata on play-track commands', () => {
  const message = {
    target: MessageTarget.OFFSCREEN,
    type: MessageType.PLAY_TRACK,
    playbackId: 'id',
    url: 'https://audio.invalid/source.mp3',
    volume: 1,
    metadata: { title: 'Song', artist: 'Artist', artwork: '' }
  }
  expect(isPlayerCommand(message)).toBe(true)
  expect(isPlayerCommand({ ...message, metadata: undefined })).toBe(false)
  expect(isPlayerCommand({ ...message, metadata: { ...message.metadata, title: 1 } })).toBe(false)
  expect(isPlayerCommand({ ...message, metadata: { ...message.metadata, artwork: null } })).toBe(false)
})

it('requires finite observed media times and a recognized status', () => {
  const message = { target: MessageTarget.SERVICE_WORKER, type: MessageType.AUDIO_PLAYER_TIMEUPDATED, playbackId: 'source', paused: false, currentTime: 3, duration: 30 }
  expect(isRuntimeMessage(message)).toBe(true)
  expect(isRuntimeMessage({ ...message, duration: NaN })).toBe(false)
  expect(isRuntimeMessage({ ...message, paused: true, seeked: true })).toBe(true)
  expect(isRuntimeMessage({ ...message, seeked: 'true' })).toBe(false)
  expect(isRuntimeMessage({ target: MessageTarget.SERVICE_WORKER, type: MessageType.EQUALIZER_STATUS, playbackId: null, status: 'unknown' })).toBe(false)
})

it('accepts media errors with optional finite, nonnegative played seconds', () => {
  const message = { target: MessageTarget.SERVICE_WORKER, type: MessageType.AUDIO_PLAYER_ERROR, playbackId: 'source' }
  expect(isRuntimeMessage(message)).toBe(true)
  expect(isRuntimeMessage({ ...message, playedSeconds: 0 })).toBe(true)
  expect(isRuntimeMessage({ ...message, playedSeconds: 5.25 })).toBe(true)
  for (const playedSeconds of [-1, NaN, Infinity, '5', null]) {
    expect(isRuntimeMessage({ ...message, playedSeconds })).toBe(false)
  }
})

it('does not downgrade malformed request metadata to a one-way command', () => {
  const command = { target: MessageTarget.SERVICE_WORKER, type: MessageType.REPEAT }
  expect(isPlayerCommand(command)).toBe(true)
  for (const metadata of [{ requestId: '' }, { requestId: 1, expiresAt: 1000 }, { requestId: 'id' }, { expiresAt: 1000 }]) {
    expect(isRuntimeMessage({ ...command, ...metadata })).toBe(false)
  }
})

it('compares parsed extension scheme and host, including Firefox opaque URL origins', () => {
  const browser = createChrome()
  expect(isTrustedSender({ id: browser.api.runtime.id, url: browser.api.runtime.getURL('index.html') })).toBe(true)
  for (const url of ['https://test-extension/index.html', 'chrome-extension://test-extension.evil/index.html', 'not a URL']) {
    expect(isTrustedSender({ id: browser.api.runtime.id, url })).toBe(false)
  }
  expect(isTrustedSender({ id: 'other', url: browser.api.runtime.getURL('index.html') })).toBe(false)
  browser.api.runtime.getURL = path => `moz-extension://a-uuid/${path}`
  expect(isTrustedSender({ id: browser.api.runtime.id, url: 'moz-extension://a-uuid/offscreen.html' })).toBe(true)
})

it('accepts an optional bounded volume on offscreen resume', () => {
  const resume = { target: MessageTarget.OFFSCREEN, type: MessageType.PLAY_OR_PAUSE, played: true }
  expect(isPlayerCommand(resume)).toBe(true)
  expect(isPlayerCommand({ ...resume, volume: 0 })).toBe(true)
  for (const volume of [-1, 1.1, NaN, '0', null]) expect(isPlayerCommand({ ...resume, volume })).toBe(false)
})
