import { onDurationMode } from '../actions/duration-mode'
import { onShuffle } from '../actions/shuffle'
import { onBroadcast } from '../actions/broadcast'
import { updateVolume } from '../offscreen/update-volume'
import { updateEqualizer } from '../offscreen/update-equalizer'
import { storage } from '../storage'

import { applicationState } from '../state'
import { type Readiness } from '../readiness'

export const startListeningStorageEvents = (readiness: Readiness): void => {
  storage.durationMode.listen(value => { readiness.run(() => { onDurationMode(value) }) })
  storage.volume.listen(value => { readiness.runAudioSetting(() => updateVolume(value ?? 0)) })
  storage.equalizer.listen(value => { readiness.runAudioSetting(() => updateEqualizer(value)) })
  storage.shuffle.listen(shuffle => { readiness.runPlayback(() => onShuffle(shuffle)) })
  storage.castToStatus.listen(enabled => { readiness.runPlayback(() => onBroadcast(enabled ?? false)) })
  storage.activeTrack.listen((activeTrack) => {
    if (activeTrack == null) return
    readiness.runPlayback(async () => {
      if (applicationState.castToStatus && applicationState.activeTrack?.id === activeTrack.id) await onBroadcast(true, activeTrack)
    })
  })
}
