// A dialog opened from state has no trigger, so Radix leaves the focus on <body> when it closes.
// This remembers what had the focus at opening and gives it back.
import { useRef } from 'react'

export function useReturnFocus(onOpen?: (event: Event) => void, onClose?: (event: Event) => void) {
  const opener = useRef<Element | null>(null)
  return {
    onOpenAutoFocus: (event: Event) => {
      opener.current = document.activeElement
      onOpen?.(event)
    },
    onCloseAutoFocus: (event: Event) => {
      onClose?.(event)
      const target = opener.current
      if (event.defaultPrevented || !(target instanceof HTMLElement) || !target.isConnected || target === document.body) return
      event.preventDefault()
      target.focus()
    },
  }
}
