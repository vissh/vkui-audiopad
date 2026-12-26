import { commonUtils } from '@vk-audiopad/common'

const PERMISSION_TIMEOUT_MS = 2000

export const equalizerMixAccess = async (): Promise<boolean> => {
  try {
    return await commonUtils.withTimeout(() => chrome.permissions.contains({ origins: ['https://*.okcdn.ru/*'] }), PERMISSION_TIMEOUT_MS)
  } catch { return false }
}
