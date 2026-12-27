import { useSyncExternalStore } from 'react'

interface Atom<AtomType> {
  get: () => AtomType
  set: (newValue: AtomType) => void
  subscribe: (callback: (newValue: AtomType) => void) => () => void
  watch: (watcher: (newValue: AtomType) => void) => void
}

interface StorageAtom<AtomType> extends Atom<AtomType> {
  mutate: (mutator: (newValue: AtomType, previousValue: AtomType) => void) => void
}

const noSubscription = () => () => {}

export const useAtom = <T>(atom: Atom<T>, active = true): [T, (newValue: T) => void] => {
  return [useAtomValue(atom, active), atom.set]
}

export const useAtomValue = <T>(atom: Atom<T>, active = true): T => {
  return useSyncExternalStore(active ? atom.subscribe : noSubscription, atom.get)
}

export const atom = <T>(initialValue: T): Atom<T> => {
  let value = initialValue

  const subscribes = new Set<(newValue: T) => void>()
  const watchers = new Set<(newValue: T) => void>()

  return {
    get: () => value,
    set: (newValue) => {
      if (value === newValue) {
        return
      }

      value = newValue

      subscribes.forEach((callback) => { callback(value) })
      watchers.forEach((watcher) => { watcher(value) })
    },
    subscribe: (callback) => {
      subscribes.add(callback)
      return () => subscribes.delete(callback)
    },
    watch: (watcher) => {
      watchers.add(watcher)
    }
  }
}

export const lsAtom = <T extends string>(keyName: string, initialValue: T): Atom<T> => {
  let value = window.localStorage.getItem(keyName) as T ?? initialValue

  const subscribes = new Set<(newValue: T) => void>()
  const watchers = new Set<(newValue: T) => void>()

  return {
    get: () => value,
    set: (newValue) => {
      if (value === newValue) {
        return
      }

      value = newValue

      window.localStorage.setItem(keyName, value)
      subscribes.forEach((callback) => { callback(value) })
      watchers.forEach((watcher) => { watcher(value) })
    },
    subscribe: (callback) => {
      subscribes.add(callback)
      return () => subscribes.delete(callback)
    },
    watch: (watcher) => {
      watchers.add(watcher)
    }
  }
}

interface StorageRead {
  key: string
  resolve: (items: Record<string, unknown>) => void
  reject: (error: unknown) => void
}

let pendingReads: StorageRead[] = []

const readStorage = (key: string): Promise<Record<string, unknown>> => new Promise((resolve, reject) => {
  pendingReads.push({ key, resolve, reject })
  if (pendingReads.length === 1) queueMicrotask(flushStorageReads)
})

export const flushStorageReads = () => {
  const batch = pendingReads
  pendingReads = []
  if (batch.length === 0) return
  void (async () => {
    try {
      const items = await chrome.storage.local.get([...new Set(batch.map(read => read.key))])
      for (const read of batch) read.resolve(items)
    } catch (error) {
      for (const read of batch) read.reject(error)
    }
  })()
}

export const storageAtom = <T>({
  key: keyName,
  initial: initialValue,
  default: defaultValue,
  compareObjects,
  shareFromStorage,
  onReady
}: {
  key: string
  initial: T
  default?: T
  compareObjects: ((previousValue: T | undefined, newValue: T | undefined) => boolean) | false
  shareFromStorage?: (previousValue: T, newValue: T) => T
  onReady?: () => void
}
): StorageAtom<T> => {
  let value = initialValue
  let revision = 0
  let ready = false

  const subscribes = new Set<(newValue: T) => void>()
  const mutators = new Set<(newValue: T, previousValue: T) => void>()
  const watchers = new Set<(newValue: T) => void>()

  chrome.storage.local.onChanged.addListener((changes: Record<string, chrome.storage.StorageChange>) => {
    const change = changes[keyName]
    if (change != null) {
      revision++
      memorySet(change.newValue as T | undefined, true)
    }
  })

  const memorySet = (newValue: T | undefined, fromStorage: boolean): boolean => {
    const incoming = newValue ?? defaultValue ?? initialValue

    if (value === incoming) {
      return false
    }

    if (fromStorage && compareObjects !== false && compareObjects(value, incoming)) {
      return false
    }

    const safeNewValue = fromStorage && shareFromStorage != null ? shareFromStorage(value, incoming) : incoming
    if (safeNewValue !== defaultValue && safeNewValue !== initialValue) {
      mutators.forEach((mutator) => { mutator(safeNewValue, value) })
    }

    value = safeNewValue

    subscribes.forEach(callback => { callback(value) })
    watchers.forEach(watcher => { watcher(value) })

    return true
  }

  const initialRevision = revision
  void readStorage(keyName).then(items => {
    if (revision === initialRevision) memorySet(items[keyName] as T | undefined, true)
  }).catch(() => {
    console.warn('Stored value could not be loaded')
  }).finally(() => {
    ready = true
    onReady?.()
  })

  return {
    get: () => value,
    set: (newValue) => {
      if (memorySet(newValue, false) || !ready) {
        const writeRevision = ++revision
        void chrome.storage.local.set({ [keyName]: newValue }).catch(async () => {
          console.warn('Stored value could not be saved')
          try {
            const items = await chrome.storage.local.get(keyName)
            if (revision === writeRevision) memorySet(items[keyName] as T | undefined, true)
          } catch { console.warn('Stored value could not be restored') }
        })
      }
    },
    subscribe: (callback) => {
      subscribes.add(callback)
      return () => subscribes.delete(callback)
    },
    mutate: (mutator) => {
      mutators.add(mutator)
    },
    watch: (watcher) => {
      watchers.add(watcher)
    }
  }
}
