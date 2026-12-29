import { useEffect, useState } from 'react'
import { LABEL_FONT } from './graphics'

/**
 * Loads the fonts for the characters of a label. A CJK font comes in parts that the browser
 * only fetches when asked, and widths measured or pages printed before then are wrong.
 */
export function useLabelFonts(text: string): boolean {
  const [loaded, setLoaded] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    void Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 16px ${LABEL_FONT}`, text)))
      .catch(() => undefined)
      .then(() => current && setLoaded(text))
    return () => {
      current = false
    }
  }, [text])
  // Once shown, an edit does not hide the label while its new characters load.
  return loaded !== null
}
