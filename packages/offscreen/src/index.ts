import { startActivityChecker } from './activity-checker'
import { startListeningMessages } from './listeners/messages'
import { startListeningPlayerEvents } from './listeners/player-events'
import { startMediaSession } from './media-session'

startActivityChecker()
startListeningPlayerEvents()
startMediaSession()
startListeningMessages()
