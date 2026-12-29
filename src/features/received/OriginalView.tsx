import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import type { Attachment } from '@/lib/db/db'
import type { FileKind } from '@/lib/received/extract'

let loading: Promise<unknown> | undefined

/** Registers the element from the copy this site serves; see scripts/copy-reader.mjs. */
function loadReader() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.type = 'module'
    script.src = `${import.meta.env.BASE_URL}fumi/fumi-reader.js`
    script.onerror = () => {
      loading = undefined
      script.remove()
      reject(new Error('reader not loaded'))
    }
    document.head.append(script)
    void customElements.whenDefined('fumi-reader').then(resolve)
  })
  return loading
}

/**
 * The original as received, shown by fumi. Nothing it links to on the web is loaded, and
 * no reading position or title is kept.
 */
export function OriginalView({ file, kind }: { file: Attachment; kind: Extract<FileKind, 'pdf' | 'docx'> }) {
  const { t, i18n } = useTranslation()
  const host = useRef<HTMLDivElement>(null)
  const [problem, setProblem] = useState<'failed' | 'fonts' | null>(null)
  const language = i18n.language === 'zh-CN' ? 'zh-Hans' : i18n.language

  useEffect(() => {
    let gone = false
    const container = host.current!
    void loadReader().then(async () => {
      if (gone) return
      const reader = document.createElement('fumi-reader') as HTMLElement & {
        open: (file: File, options: { format: string }) => Promise<void>
        pdfFonts: Record<string, string>
      }
      const latin = `${import.meta.env.BASE_URL}fumi/LiberationSans-Regular.ttf`
      reader.pdfFonts = { sans: latin, serif: latin, mono: latin }
      for (const [name, value] of [['remote-content', 'block'], ['no-persist', ''], ['controls', ''], ['ui-lang', language]]) {
        reader.setAttribute(name!, value!)
      }
      reader.style.height = '100%'
      reader.addEventListener('fumi-missing-fonts', () => setProblem('fonts'))
      reader.addEventListener('fumi-error', () => setProblem('failed'))
      container.replaceChildren(reader)
      await reader.open(new File([file.data], file.name), { format: kind })
    }).catch(() => !gone && setProblem('failed'))
    return () => {
      gone = true
      container.replaceChildren()
    }
  }, [file, kind, language])

  return (
    <div className="grid gap-2">
      {problem && (
        <Alert variant={problem === 'failed' ? 'destructive' : 'default'}>
          <AlertDescription>{t(problem === 'failed' ? 'received.viewFailed' : 'received.missingFonts')}</AlertDescription>
        </Alert>
      )}
      <div ref={host} data-testid="original" className="h-[65vh] min-w-0 overflow-hidden rounded-lg border" />
    </div>
  )
}
