// Runs in front of the hashed files only (run_worker_first in wrangler.jsonc). A file that is
// not there would otherwise be answered by the app's page, marked to be kept for a year as
// that file (public/_headers). During a deploy a browser can ask for such a file.
const worker = {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request)
    if (!response.headers.get('content-type')?.startsWith('text/html')) return response
    return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
  },
}

export default worker
