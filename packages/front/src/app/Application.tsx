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
import { useAtomValue } from '@/shared/lib/atom'
import { Notification } from '@/shared/ui/notification'
import { ApplicationViewport } from './ApplicationViewport'
import { Pages } from './Pages'
import { SessionQueryProvider } from './SessionQueryProvider'
import { StartupSkeleton } from './StartupSkeleton'
import { usePlaybackShortcut } from './use-playback-shortcut'
import { useSystemColorScheme } from './use-system-color-scheme'
import './base.css'

export const Application: FC = () => {
  const [vkAccess, setVkAccess] = useState<boolean | null>(null)
  usePlaybackShortcut(vkAccess === true)
  const theme = useAtomValue(themeAtom)
  const systemColorScheme = useSystemColorScheme()

  useEffect(() => {
    let active = true
    const onResult = (allowed: boolean) => {
      if (!active) return
      setVkAccess(allowed)
      if (!allowed) setRequestPermissionModal()
    }
    void chrome.permissions.contains({ origins: ['*://*.vk.ru/*'] }).then(onResult, () => { onResult(false) })
    return () => { active = false }
  }, [])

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
