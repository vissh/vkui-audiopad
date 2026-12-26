export interface Readiness {
  run: (action: () => void | Promise<void>) => void
  runPlayback: (action: () => Promise<void>) => void
  runAudioSetting: (action: () => Promise<void>) => void
  execute: <T>(action: () => Promise<T>, prepare?: () => Promise<void>) => Promise<T>
  mediaRevision: () => number
}

// Account changes run serially under the state writer. A cancelled change finishes
// recovering the surviving source before queued playback events can claim it.
let sessionChange: Promise<void> | undefined
let sessionRevision = 0

export const trackSessionChange = (result: Promise<boolean>): void => {
  const pending = result.then(retired => {
    if (retired) sessionRevision++
  })
  sessionChange = pending
  void pending.then(() => {
    if (sessionChange === pending) sessionChange = undefined
  })
}

const createExecutor = (ready: Promise<boolean>): Omit<Readiness, 'mediaRevision'> => {
  const pending: Array<{ prepare?: () => Promise<void>, start: () => void, reject: (error: unknown) => void }> = []
  let draining = false
  const drain = async (): Promise<void> => {
    if (draining) return
    draining = true
    const success = await ready
    let entry: typeof pending[number] | undefined
    while ((entry = pending.shift()) != null) {
      try {
        if (!success) throw new Error('Background initialization failed')
        if (entry.prepare != null) {
          // Correlated commands already check the session through the writer with a deadline.
          await entry.prepare()
        } else {
          for (let change = sessionChange; change != null; change = sessionChange) await change
        }
        // Start ready actions in one turn so later intent can cancel earlier work.
        entry.start()
      } catch (error) { entry.reject(error) }
    }
    draining = false
  }
  const execute: Readiness['execute'] = async <T>(action: () => Promise<T>, prepare?: () => Promise<void>): Promise<T> => await new Promise<T>((resolve, reject) => {
    pending.push({ prepare, start: () => { resolve(action()) }, reject })
    void drain().catch(() => { console.warn('Command scheduling failed') })
  })
  const run: Readiness['run'] = action => { void execute(async () => { await action() }).catch(() => { console.warn('Background action failed') }) }
  return {
    execute,
    run,
    runAudioSetting: action => {
      // Local audio settings need startup readiness, but never an account or a queue.
      void ready.then(async success => {
        if (success) await action()
      }).catch(() => { console.warn('Audio setting could not be applied') })
    },
    runPlayback: action => {
      const revision = sessionRevision
      run(async () => {
        if (revision === sessionRevision) await action()
      })
    }
  }
}

export const immediateReadiness: Readiness = {
  ...createExecutor(Promise.resolve(true)),
  mediaRevision: () => 1
}

export const createReadiness = (initialize: (acceptMedia: () => void) => Promise<void>) => {
  let status: 'loading' | 'ready' | 'failed' = 'loading'
  let mediaRevision = 0
  let complete: (success: boolean) => void = () => {}
  const ready = new Promise<boolean>(resolve => { complete = resolve })
  const executor = createExecutor(ready)
  let starting: Promise<boolean> | undefined
  const start = (): Promise<boolean> => {
    starting ??= (async () => {
      try {
        await initialize(() => { mediaRevision++ })
        status = 'ready'
        complete(true)
        return true
      } catch {
        status = 'failed'
        complete(false)
        console.warn('Playback initialization failed')
        return false
      }
    })()
    return starting
  }
  return {
    start,
    getStatus: () => status,
    mediaRevision: () => status === 'failed' ? 0 : mediaRevision,
    ...executor
  }
}
