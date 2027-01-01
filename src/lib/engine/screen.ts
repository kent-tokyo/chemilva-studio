// Calls the engine. Shared by the worker and the contract tests; the WASM must be initialised.
import { regulatory_label, regulatory_lookup_json, RegulatoryRegistry } from '@kent-tokyo/chemilva'
import type { Query } from './cas'
import {
  lawCodes,
  lookupSchema,
  screeningSchema,
  type LabelMap,
  type LawResult,
  type OwnLists,
  type ScreenItem,
  type ScreenOutcome,
} from './schema'

let registry: RegulatoryRegistry | undefined
// Building a registry parses the whole list, so the last one is kept.
let imported: { json: string; registry: RegulatoryRegistry } | undefined

function importedRegistry(json: string) {
  if (imported?.json !== json) {
    imported?.registry.free()
    imported = undefined
    imported = { json, registry: new RegulatoryRegistry(json) }
  }
  return imported.registry
}

function screenLaw(query: Query, law: string, asOf: string, own?: OwnLists): LawResult {
  // The PRTR/SDS list is served by the lookup function, not by the registry.
  if (law === 'jp_prtr') {
    const r = lookupSchema.parse(JSON.parse(regulatory_lookup_json(JSON.stringify(query), 'JP', asOf)))
    return {
      law,
      status: r.status,
      reasons: r.reasons,
      matches: r.matches.map((m) => ({
        legalName: m.designations.map((d) => d.legal_name).join(' / ') || m.name,
        names: [m.name],
        cas: m.cas ? [m.cas] : [],
        designation: m.designations.map((d) => d.category).join(', '),
        details: m.designations.map((d) => ['management_number', d.management_number]),
      })),
      dataVersions: [r.snapshot_id],
      sources: r.sources,
    }
  }
  const source = own?.laws.includes(law) ? importedRegistry(own.json) : (registry ??= new RegulatoryRegistry())
  const r = screeningSchema.parse(JSON.parse(source.screen(JSON.stringify(query), law, asOf)))
  return {
    law,
    status: r.status,
    reasons: r.reasons,
    matches: r.matches.map(({ entry }) => ({
      legalName: entry.legal_name,
      names: entry.names,
      cas: entry.cas_numbers,
      designation: entry.designation,
      details: [
        ...Object.entries(entry.codes),
        ...(entry.notes ? [['notes', entry.notes]] : []),
        ...(entry.effective.from ? [['effective_from', entry.effective.from]] : []),
        ...(entry.effective.until ? [['effective_until', entry.effective.until]] : []),
        ...(entry.source_locator ? [['source_locator', entry.source_locator]] : []),
      ] as [string, string][],
    })),
    dataVersions: r.snapshot_ids,
    sources: r.sources,
  }
}

export function screenItems(items: ScreenItem[], laws: string[], asOf: string, own?: OwnLists): ScreenOutcome[] {
  return items.map(({ key, query }) => {
    try {
      return { key, ok: true, results: laws.map((law) => screenLaw(query, law, asOf, own)) }
    } catch (error) {
      const message = String(error)
      return { key, ok: false, error: /invalid CAS/i.test(message) ? 'invalid' : 'failed', message }
    }
  })
}

export function availableLaws(): string[] {
  return lawCodes.filter((law) => !screenLaw({ cas: '71-43-2' }, law, '2026-12-27').reasons.includes('no_source_for_law'))
}

export function labelsFor(codes: Iterable<string>): LabelMap {
  const map: LabelMap = {}
  for (const code of new Set(codes)) {
    const label = (lang: string) => regulatory_label(code, lang) ?? code
    map[code] = { en: label('en'), ja: label('ja'), 'zh-CN': label('zh-cn') }
  }
  return map
}
