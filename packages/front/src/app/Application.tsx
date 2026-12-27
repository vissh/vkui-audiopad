import { commonTypes } from '@vk-audiopad/common'
import {
  AdaptivityProvider,
  ConfigProvider,
  Panel,
  Platform,
  SplitCol,
  SplitLayout,
  View
} from '@vkontakte/vkui'
import '@vkontakte/vkui/dist/vkui.css'
import { useEffect, useState, type FC } from 'react'
import { Player } from '@/widgets/player'
import { PlaylistDialogs } from '@/features/manage-playlists'
import { SignIn } from '@/features/sign-in'
import { AppModalRoot, setRequestPermissionModal, themeAtom } from '@/entities/modal'
import { atom, useAtomValue } from '@/shared/lib/atom'
import { Notification } from '@/shared/ui/notification'
import { ApplicationViewport } from './ApplicationViewport'
import { Pages } from './Pages'
import { SessionQueryProvider } from './SessionQueryProvider'
import { StartupSkeleton } from './StartupSkeleton'
import { usePlaybackShortcut } from './use-playback-shortcut'
import { useSystemColorScheme } from './use-system-color-scheme'
import './base.css'

export const createVkAccessCheck = () => {
  const result = atom<boolean | null>(null)
  let started = false
  const start = async () => {
    if (started) return
    started = true
    let allowed = false
    try { allowed = await chrome.permissions.contains({ origins: ['*://*.vk.ru/*'] }) } catch {}
    result.set(allowed)
  }
  return { result, start }
}

export const Application: FC<{ initialAccess?: ReturnType<typeof createVkAccessCheck> }> = ({ initialAccess }) => {
  const [access] = useState(() => initialAccess ?? createVkAccessCheck())
  const vkAccess = useAtomValue(access.result)
  usePlaybackShortcut(vkAccess === true)
  const theme = useAtomValue(themeAtom)
  const systemColorScheme = useSystemColorScheme()

  useEffect(() => { void access.start() }, [access])
  useEffect(() => {
    if (vkAccess === false) setRequestPermissionModal()
  }, [vkAccess])

  return (
    <SessionQueryProvider>
      <ConfigProvider
        platform={Platform.ANDROID}
        hasCustomPanelHeaderAfter={false}
        colorScheme={theme === commonTypes.Theme.SYSTEM ? systemColorScheme : theme}
      >
        <AdaptivityProvider>
          <ApplicationViewport>
            <SplitLayout center>
              <SplitCol
                maxWidth={1216}
                minWidth={780}
              >
                <View activePanel='vkaudiopad'>
                  <Panel id='vkaudiopad'>
                    {vkAccess === true && (
                      <>
                        <a className='vkap_skip_link' href='#vkap-content'>Перейти к содержимому</a>
                        <a className='vkap_skip_link' href='#vkap-player'>Перейти к плееру</a>
                        <Player />
                        <SignIn />
                        <Pages />
                        <Notification />
                      </>
                    )}
                    {vkAccess === null && <StartupSkeleton />}
                  </Panel>
                </View>
              </SplitCol>
              <AppModalRoot />
              {vkAccess === true && <PlaylistDialogs />}
            </SplitLayout>
          </ApplicationViewport>
        </AdaptivityProvider>
      </ConfigProvider>
    </SessionQueryProvider>
  )
}
