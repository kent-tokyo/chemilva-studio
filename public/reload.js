// During a deploy a file of the app can be missing for a moment: load the page again, once.
// A file of its own, not part of the app, because the app's own script can be the missing one.
;(() => {
  // Leaving a page drops the files it was still loading, which Firefox reports as failures.
  let leftAt = 0
  addEventListener('beforeunload', () => (leftAt = Date.now()))
  const again = () => {
    // Not for good: the move away can be cancelled.
    if (Date.now() - leftAt < 10_000) return
    try {
      if (Date.now() - Number(sessionStorage.getItem('reloadedAt')) < 60_000) return
      sessionStorage.setItem('reloadedAt', String(Date.now()))
    } catch {
      return // Without a record it could reload for ever.
    }
    location.reload()
  }
  addEventListener('vite:preloadError', again)
  addEventListener('error', (event) => ['SCRIPT', 'LINK'].includes(event.target.tagName) && again(), true)
})()
