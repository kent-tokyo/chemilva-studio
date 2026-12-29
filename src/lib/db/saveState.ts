import { useSyncExternalStore } from 'react'

export type SaveState = 'saving' | 'saved' | 'error'

let state: SaveState = 'saved'
let pending = 0
const listeners = new Set<() => void>()

let stale = false

function notify() {
  listeners.forEach((listener) => listener())
}

function set(next: SaveState) {
  state = next
  notify()
}

// Editors hold what they loaded. After another tab writes records, saving from this one would
// put the older content back, so it stops until it is reloaded.
const channel = typeof window === 'undefined' || !('BroadcastChannel' in window) ? null : new BroadcastChannel('chemilva-studio')

export function markStale() {
  stale = true
  notify()
}

channel?.addEventListener('message', markStale)

export class StaleTab extends Error {}

/** Every write goes through here so the header can show its outcome. */
export async function tracked<T>(write: () => Promise<T>, { records = true } = {}): Promise<T> {
  // Choosing a language or a project overwrites no record, so it is neither stopped nor announced.
  if (records && stale) {
    set('error')
    throw new StaleTab()
  }
  pending += 1
  set('saving')
  try {
    const result = await write()
    pending -= 1
    if (pending === 0) set('saved')
    if (records) channel?.postMessage('written')
    written.forEach((listener) => listener())
    return result
  } catch (error) {
    pending -= 1
    set('error')
    throw error
  }
}

const written = new Set<() => void>()

export function onWritten(listener: () => void) {
  written.add(listener)
  return () => {
    written.delete(listener)
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSaveState(): SaveState {
  return useSyncExternalStore(subscribe, () => state)
}

export function useStale(): boolean {
  return useSyncExternalStore(subscribe, () => stale)
}
