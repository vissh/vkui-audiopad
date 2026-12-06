import { Icon24Broadcast, Icon24BroadcastOutline } from '@vkontakte/icons'
import { type FC } from 'react'
import { useAtom } from '@/shared/lib/atom'
import { TooltipIconButton } from '@/shared/ui/tooltip-icon-button'
import { castToStatusAtom } from '../model/atom'

export const CastToStatusButton: FC = () => {
  const [castToStatus, setCastToStatus] = useAtom(castToStatusAtom)

  const toggle = () => {
    setCastToStatus(!castToStatus)
  }

  return (
    <TooltipIconButton
      className='vkap_broadcast_button'
      pressed={castToStatus}
      padding
      text='Транслировать музыку в статус'
      icon={castToStatus ? Icon24Broadcast : Icon24BroadcastOutline}
      onClick={toggle}
    />
  )
}
