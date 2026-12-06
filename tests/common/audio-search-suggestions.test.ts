import { expect, it, vi } from 'vitest'
import { createChrome } from '../helpers/chrome'
import { controlledFetch } from '../helpers/fetch'

const setup = async () => {
  createChrome({ userId: '1', webToken: { userId: '1', accessToken: 'synthetic', expires: Number.MAX_SAFE_INTEGER, logoutHash: '', error: null } })
  const { startSessionService } = await import('../../packages/service-worker/src/session')
  startSessionService()
  vi.resetModules()
  return await import('../../packages/common/src/vk-api-client')
}

it('requests VK music suggestions and retains the first seven distinct nonempty titles in server order', async () => {
  const api = await setup()
  const titles = ['Мелодия', 'Melody', 'Music', 'Musician', 'Musical', 'Muse', 'Museum', 'Mustard']
  const network = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({
    response: {
      suggestions: [null, {}, { title: 1 }, { title: '  ' }, { title: ' Мелодия ' }, { title: 'МЕЛОДИЯ' }, ...titles.slice(1).map(title => ({ title }))]
    }
  }))
  vi.stubGlobal('fetch', network)

  expect(await api.getAudioSearchSuggestions('1', 'Мел & Co')).toEqual(titles.slice(0, 7))
  expect(network).toHaveBeenCalledOnce()
  const [url, options] = network.mock.calls[0]
  expect(String(url)).toBe('https://api.vk.ru/method/catalog.getAudioSearch?v=5.291&client_id=6287487')
  expect(options?.method).toBe('POST')
  expect(Object.fromEntries(new URLSearchParams(String(options?.body)))).toMatchObject({
    query: 'Мел & Co', show_suggests: '1', need_blocks: '1', screen_ref: 'search_music_service'
  })
})

it.each([{}, { suggestions: [] }])('accepts a successful response with no suggestions: %j', async response => {
  const api = await setup()
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ response })))
  expect(await api.getAudioSearchSuggestions('1', 'Mel')).toEqual([])
})

it.each([{ response: null }, { response: [] }, { response: { suggestions: null } }, { response: { suggestions: 'invalid' } }])('rejects a malformed suggestion response: %j', async ({ response }) => {
  const api = await setup()
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ response })))
  await expect(api.getAudioSearchSuggestions('1', 'Mel')).rejects.toMatchObject({ kind: 'format' })
})

it('rejects requests from a retired account before sending its query', async () => {
  const api = await setup()
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  await expect(api.getAudioSearchSuggestions('2', 'Mel')).rejects.toMatchObject({ kind: 'unauthorized' })
  expect(network).not.toHaveBeenCalled()
})

it('cancels the suggestion request without a retry', async () => {
  const api = await setup()
  const network = controlledFetch()
  const controller = new AbortController()
  const pending = expect(api.getAudioSearchSuggestions('1', 'Mel', controller.signal)).rejects.toBe('query changed')
  await vi.waitFor(() => { expect(network.requests).toHaveLength(1) })
  controller.abort('query changed')
  await pending
  expect(network.requests[0].init?.signal?.aborted).toBe(true)
  expect(network.requests).toHaveLength(1)
})
