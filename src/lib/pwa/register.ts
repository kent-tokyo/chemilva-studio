// Registers the service worker of a built app, and holds a new build until the user takes it.
import { useSyncExternalStore } from 'react'

export interface PwaState {
  /** The whole app is in this browser: it starts with no network. */
  offlineReady: boolean
  /** A newer build has been fetched and waits. */
  waiting: boolean
}

let state: PwaState = { offlineReady: false, waiting: false }
const listeners = new Set<() => void>()
let registration: ServiceWorkerRegistration | undefined
let asked = false

function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

export async function register() {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only the tab whose user asked reloads; another tab keeps its unsaved input.
    if (asked) window.location.reload()
  })
  try {
    registration = await navigator.serviceWorker.register('/sw.js')
    const watch = (worker: ServiceWorker | null) => {
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) set({ waiting: true })
      })
    }
    if (registration.waiting && navigator.serviceWorker.controller) set({ waiting: true })
    watch(registration.installing)
    registration.addEventListener('updatefound', () => watch(registration!.installing))
    await navigator.serviceWorker.ready
    set({ offlineReady: true })
  } catch {
    // Without a service worker the app works while online; "offline ready" is just never shown.
  }
}

export function applyUpdate() {
  asked = true
  registration?.waiting?.postMessage('activate')
}

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => state,
  )
}
