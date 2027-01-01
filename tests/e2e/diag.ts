// Temporary: records what happens to the paste box. Removed before review.
import { test } from '@playwright/test'

export function watchTextareas() {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { log: string[] }
      w.log = []
      const note = (m: string) => w.log.push(`${performance.now().toFixed(1)} ${location.pathname.slice(0, 12)} ${m}`)
      const ids = new WeakMap<Element, number>()
      let next = 0
      const id = (el: Element) => ids.get(el) ?? (ids.set(el, ++next), next)
      const name = (e: EventTarget | null) => {
        const el = e as Element | null
        return el?.tagName === 'TEXTAREA' ? `TEXTAREA@${id(el)}` : `${el?.tagName}#${el?.id}`
      }
      const proto = HTMLTextAreaElement.prototype
      const value = Object.getOwnPropertyDescriptor(proto, 'value')!
      Object.defineProperty(proto, 'value', {
        ...value,
        set(v: string) {
          note(`set ${name(this)} ${JSON.stringify(v)} was ${JSON.stringify(value.get!.call(this))}`)
          value.set!.call(this, v)
        },
      })
      for (const type of ['focusin', 'focusout', 'beforeinput', 'input'])
        addEventListener(
          type,
          (e) => {
            const t = e.target as HTMLTextAreaElement
            note(`${type} ${name(t)} ${t.tagName === 'TEXTAREA' ? JSON.stringify(value.get!.call(t)) : ''}`)
          },
          true,
        )
      let area: Element | null = null
      new MutationObserver(() => {
        const now = document.querySelector('textarea')
        if (now !== area) note(now ? `appears @${id(now)}` : 'gone')
        area = now
      }).observe(document, { subtree: true, childList: true })
    })
  })
  test.afterEach(async ({ page }, info) => {
    if (info.status === info.expectedStatus) return
    const log = await page.evaluate(() => (window as unknown as { log: string[] }).log)
    console.log(`DIAG ${info.title}\n${log.slice(-40).join('\n')}`)
  })
}
