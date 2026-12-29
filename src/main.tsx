import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from '@/app/App'
import { defaultLanguage, initI18n } from '@/i18n'
import i18n from '@/i18n'
import { getLanguage } from '@/lib/db/repo'
import { register } from '@/lib/pwa/register'
import './index.css'

async function start() {
  const root = createRoot(document.getElementById('root')!)
  let language
  try {
    language = await getLanguage()
  } catch {
    await initI18n(defaultLanguage)
    root.render(<p role="alert">{i18n.t('errors.storage')}</p>)
    return
  }
  await initI18n(language)
  root.render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  )
}

void start()
// The dev server has no service worker: it is written by the build.
if (import.meta.env.PROD) void register()
