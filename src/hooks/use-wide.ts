import { useEffect, useState } from 'react'

/** Whether the window is at least this wide. */
export function useWide(pixels: number) {
  const query = `(min-width: ${pixels}px)`
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const changed = () => setWide(list.matches)
    changed()
    list.addEventListener('change', changed)
    return () => list.removeEventListener('change', changed)
  }, [query])
  return wide
}
