import { describe, expect, it } from 'vitest'
// @ts-expect-error The worker is plain JavaScript, as Cloudflare runs it.
import worker from '../../worker/index.js'

const answer = (body: string, type: string): Promise<Response> =>
  worker.fetch(new Request('https://studio.example/assets/a.js'), {
    ASSETS: { fetch: async () => new Response(body, { headers: { 'content-type': type } }) },
  })

describe('the worker in front of the hashed files', () => {
  it('hands on a file', async () => {
    expect(await (await answer('export {}', 'text/javascript')).text()).toBe('export {}')
  })

  it("answers 404, not to be kept, where the app's page would stand in for a file", async () => {
    const response = await answer('<!doctype html>', 'text/html; charset=utf-8')
    expect(response.status).toBe(404)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})
