import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import type { Attachment } from '@/lib/db/db'
import type { Area } from '@/lib/received/extract'

/** One page of the received PDF with the place a line was read from marked on it. */
export function SourcePage({ file, area, text }: { file: Attachment; area: Area; text: string }) {
  const { t } = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const [drawn, setDrawn] = useState<number | null>(null)

  useEffect(() => {
    let gone = false
    let close = () => {}
    void (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
      pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
      // pdf.js takes the buffer over, so it gets its own copy.
      const task = pdfjs.getDocument({ data: new Uint8Array(file.data.slice(0)) })
      close = () => void task.destroy()
      const page = await (await task.promise).getPage(area.page)
      const viewport = page.getViewport({ scale: Math.min(2, 2000 / page.getViewport({ scale: 1 }).width) })
      const target = canvas.current
      if (gone || !target) return
      target.width = Math.ceil(viewport.width)
      target.height = Math.ceil(viewport.height)
      await page.render({ canvas: target, viewport }).promise
      if (!gone) setDrawn(area.page)
    })().catch(() => !gone && setFailed(true))
    return () => {
      gone = true
      close()
    }
  }, [file, area.page])

  useEffect(() => {
    if (drawn === area.page) mark.current?.scrollIntoView({ block: 'center' })
  }, [drawn, area])

  const [left, top, right, bottom] = area.box
  // Room around the letters, so that the border does not run through them.
  const above = (bottom - top) * 0.05
  const below = (bottom - top) * 0.3
  const percent = (v: number) => `${v * 100}%`
  if (failed) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{t('received.viewFailed')}</AlertDescription>
      </Alert>
    )
  }
  return (
    <div className="grid gap-2">
      <p>{t('received.sourceMarked', { page: area.page })}</p>
      <p className="text-muted-foreground break-all whitespace-pre-wrap">{text}</p>
      <div data-testid="source-page" className="h-[55vh] overflow-auto rounded-lg border">
        <div className="relative">
          <canvas ref={canvas} className="block w-full" />
          {drawn === area.page && (
            <div
              ref={mark}
              data-testid="source-mark"
              className="border-primary bg-primary/10 pointer-events-none absolute -mx-1 box-content border px-1"
              style={{ left: percent(left), top: percent(top - above), width: percent(right - left), height: percent(bottom - top + above + below) }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
