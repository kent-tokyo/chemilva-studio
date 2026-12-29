import { useSyncExternalStore } from 'react'

export type SaveState = 'saving' | 'saved' | 'error'

let state: SaveState = 'saved'
let pending = 0
const listeners = new Set<() => void>()

function set(next: SaveState) {
  state = next
  listeners.forEach((listener) => listener())
}

/** Every write goes through here so the header can show its outcome. */
export async function tracked<T>(write: () => Promise<T>): Promise<T> {
  pending += 1
  set('saving')
  try {
    const result = await write()
    pending -= 1
    if (pending === 0) set('saved')
    return result
  } catch (error) {
    pending -= 1
    set('error')
    throw error
  }
}

export function useSaveState(): SaveState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}
