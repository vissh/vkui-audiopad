import { Icon16Cancel, Icon24GearOutline, Icon24Like, Icon24LikeOutline } from '@vkontakte/icons'
import { Badge, Flex, Footnote, IconButton, Popover, Text } from '@vkontakte/vkui'
import { type FC } from 'react'
import { setLikeModal, setSettingsModal } from '@/entities/modal'
import { updateLikeState, updateSettingsState, useLikeNewVersion, useSettingsNewVersion } from '../model/atom'
import { useEqualizerHint } from '../model/equalizer-hint'
import './ActionTabs.css'

export const ActionTabs: FC = () => {
  const likeNewVersion = useLikeNewVersion()
  const settingsNewVersion = useSettingsNewVersion()
  const { hint, shown, close } = useEqualizerHint()

  return (
    <Flex align='center' noWrap className='vkap_navigation_actions' role='group' aria-label='Настройки и поддержка'>
      <IconButton
        label='Поддержать проект'
        aria-haspopup='dialog'
        aria-description={likeNewVersion ? 'Есть обновления' : undefined}
        onClick={() => {
          setLikeModal()
          updateLikeState()
        }}
      >
        {likeNewVersion ? <Icon24Like className='vkap_navigation_support_new' /> : <Icon24LikeOutline />}
      </IconButton>
      <Popover
        role='region'
        aria-label='Подсказка настроек'
        trigger='manual'
        shown={shown}
        placement='top-end'
        arrow
        autoFocus={false}
        restoreFocus={false}
        disableFocusTrap
        hideWhenReferenceHidden
        onShownChange={shown => { if (!shown) close() }}
        content={
          <div className='vkap_settings_hint' role='status'>
            <IconButton className='vkap_settings_hint_close' aria-label='Закрыть подсказку' onClick={close}><Icon16Cancel /></IconButton>
            <Text weight='2'>{hint === 'access' ? 'Эквалайзеру нужен доступ' : 'Доступен эквалайзер'}</Text>
            <Footnote className='vkap_settings_hint_description'>{hint === 'access' ? 'Для обработки музыки с okcdn.ru выдайте доступ в настройках звука' : 'Настройте звучание в разделе «Звук» в настройках'}</Footnote>
          </div>
        }
      >
        <IconButton
          label='Настройки'
          aria-haspopup='dialog'
          aria-description={settingsNewVersion ? 'Есть обновления' : undefined}
          onClick={() => {
            close()
            setSettingsModal()
            updateSettingsState()
          }}
        >
          <Icon24GearOutline />
          {settingsNewVersion && <Badge className='vkap_navigation_settings_badge' aria-hidden='true' />}
        </IconButton>
      </Popover>
    </Flex>
  )
}
