import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { RegDataset } from '@/lib/db/db'
import { joinSnapshots, ownLists } from '@/lib/impact/own'

const text = (name: string) => readFileSync(`tests/fixtures/${name}.json`, 'utf8')
const dataset = (id: string, json: string, importedAt = '2026-12-30T00:00:00Z'): RegDataset => ({ id, projectId: 'p', name: id, json, importedAt })
const hazchem = joinSnapshots([text('hazchem-base'), text('hazchem-add')])

describe('imported lists used in checks', () => {
  it('joins several files into one dataset', () => {
    expect(ownLists([dataset('a', hazchem)], []).laws).toEqual(['cn_hazchem'])
    expect(JSON.parse(hazchem)).toHaveLength(2)
  })
  it('takes the most recently retrieved dataset of a law and never merges editions', () => {
    const older = dataset('old', hazchem.replaceAll('2026-12-29', '2026-01-01'), '2026-12-31T00:00:00Z')
    const chosen = ownLists([dataset('new', text('hazchem-base')), older], [])
    expect([...chosen.used.keys()]).toEqual(['new'])
    expect(JSON.parse(chosen.json)).toHaveLength(1)
  })
  it('never replaces a bundled list, and skips a damaged dataset', () => {
    expect(ownLists([dataset('a', hazchem), dataset('b', '{')], ['cn_hazchem'])).toMatchObject({ laws: [], json: '' })
  })
})
