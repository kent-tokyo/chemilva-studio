import { prtrFields, surveyColumns, type PrtrField } from '@/lib/reports/model'
import { units, workFields, type WorkField } from '@/lib/inventory/model'
import { z } from 'zod'
import { bases, lineSchema } from '@/lib/composition/model'
import { reviewKinds } from '@/lib/trade/schema'
import { ruleSchema } from '@/lib/impact/model'
import { elementSchema, paperSchema } from '@/lib/label/model'
import { rowSchema } from '@/lib/received/model'
import { fieldTypes, MAX_FIELDS, MAX_TEXT } from '@/lib/masters/model'
import { documentSchema } from '@/lib/sds/model'
import { newId, type CustomMaster, type CustomRecord, type ItemLink, type EvaluationInput, type GhsDataset, type Scenario, type SdsRecord, type SdsRevision, type FieldDef, type ReceivedDoc, type LabelRecord, type LabelTemplate, type RegDataset, type Assessment, type CustomerList, type TradeReview, type Location, type Container, type StockMove, type Phrase,
  type Report, type Work, type SubstanceReview, type Attachment, type Project, type StudioDb, type Substance } from '@/lib/db/db'

export const BACKUP_FORMAT = 'chemilva-studio-backup'
export const BACKUP_VERSION = 16
export const MAX_BACKUP_BYTES = 200 * 1024 * 1024

export type BackupErrorCode =
  | 'tooLarge'
  | 'notJson'
  | 'notBackup'
  | 'futureVersion'
  | 'invalid'
  | 'integrity'
  | 'quota'
  | 'unknown'

export class BackupError extends Error {
  readonly code: BackupErrorCode
  constructor(code: BackupErrorCode) {
    super(code)
    this.code = code
  }
}

const id = z.string().min(1).max(200)
const hash = z.string().regex(/^[0-9a-f]{64}$/)
const size = z.number().int().nonnegative()

/** Added in format 6; older files have neither. */
const texts = {
  names: z.partialRecord(z.enum(['en', 'ja', 'zh-CN']), z.string().max(300)).optional(),
  custom: z.record(z.string().max(200), z.string().max(2000)).optional(),
}
const fieldDefSchema = z.strictObject({
  id: z.string().min(1).max(200),
  projectId: z.string().min(1).max(200),
  target: z.enum(['supplier', 'material', 'product', 'substance']),
  labels: z.partialRecord(z.enum(['en', 'ja', 'zh-CN']), z.string().max(100)),
  order: z.number().int().nonnegative(),
})

const projectSchema = z.strictObject({
  id,
  name: z.string().min(1).max(100),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
const settingSchema = z.strictObject({ key: z.string(), value: z.string() })
const attachmentSchema = z.strictObject({
  id,
  projectId: id,
  name: z.string(),
  mimeType: z.string(),
  size,
  sha256: hash,
  dataBase64: z.string(),
})
const substanceSchema = z.strictObject({
  id,
  projectId: id,
  cas: z.string().min(1).max(20),
  name: z.string().min(1).max(300),
  inputText: z.string().max(300),
  createdAt: z.iso.datetime(),
  ...texts,
})

const stamp = z.iso.datetime()
const supplierSchema = z.strictObject({
  id,
  projectId: id,
  code: z.string().min(1).max(100),
  name: z.string().min(1).max(300),
  archived: z.boolean(),
  createdAt: stamp,
  updatedAt: stamp,
  ...texts,
})
const itemSchema = z.strictObject({
  id,
  projectId: id,
  kind: z.enum(['material', 'product']),
  code: z.string().min(1).max(100),
  name: z.string().min(1).max(300),
  supplierId: id.nullable(),
  archived: z.boolean(),
  createdAt: stamp,
  updatedAt: stamp,
  ...texts,
})
const revisionSchema = z.strictObject({
  id,
  projectId: id,
  itemId: id,
  number: z.number().int().positive(),
  status: z.enum(['draft', 'issued']),
  basis: z.enum(bases),
  lines: z.array(lineSchema),
  note: z.string().max(1000),
  createdAt: stamp,
  issuedAt: stamp.nullable(),
})

const scenarioSchema = z.strictObject({
  id,
  projectId: id,
  itemId: id,
  slot: z.enum(['a', 'b']),
  baseRevisionId: id,
  basis: z.enum(bases),
  lines: z.array(lineSchema),
  updatedAt: stamp,
})
const datasetSchema = z.strictObject({
  id,
  projectId: id,
  datasetId: z.string().min(1).max(200),
  jurisdiction: z.string().max(20),
  edition: z.string().max(1000),
  availableFrom: z.iso.date(),
  availableUntil: z.iso.date(),
  publisher: z.string().max(1000),
  termsUrl: z.string().max(2000),
  json: z.string(),
  importedAt: stamp,
})
const reviewSchema = z.strictObject({
  id,
  projectId: id,
  substanceId: id,
  groups: z.array(z.string().max(100)).max(100),
  groupSource: z.string().max(1000),
  ghs: z
    .strictObject({ datasetId: z.string(), recordId: z.string(), classifications: z.record(z.string(), z.string()) })
    .nullable(),
  confirmedAt: stamp,
})
const inputSchema = z.strictObject({
  itemId: id,
  projectId: id,
  complete: z.boolean(),
  state: z.enum(['solid_or_liquid', 'gas', '']),
  viscosity: z.string().max(30),
  facts: z.record(z.string(), z.enum(['yes', 'no', 'unknown'])),
  factSource: z.string().max(1000),
})

const sdsSchema = z.strictObject({
  id,
  projectId: id,
  itemId: id,
  title: z.string().min(1).max(300),
  createdAt: stamp,
  updatedAt: stamp,
})
const sdsRevisionSchema = z.strictObject({
  id,
  projectId: id,
  sdsId: id,
  productRevisionId: id,
  number: z.number().int().positive(),
  status: z.enum(['draft', 'issued']),
  reason: z.string().max(1000),
  document: documentSchema,
  manual: z.array(z.string().max(30)).max(40),
  withheld: z
    .array(
      z.strictObject({
        componentId: z.string().max(200),
        substitute: z.string().max(1000),
        name: z.string().max(1000),
        cas: z.string().max(20),
        note: z.string().max(10_000),
        min: z.number(),
        max: z.number(),
        attestedAt: stamp,
      }),
    )
    .max(500)
    .optional(),
  logo: z.string().max(1_000_000).regex(/^(data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+)?$/),
  createdAt: stamp,
  issuedAt: stamp.nullable(),
})

const receivedSchema = z.strictObject({
  id,
  projectId: id,
  kind: z.enum(['sds', 'ingredients']),
  supplierId: id.nullable(),
  productCode: z.string().max(100),
  productName: z.string().max(300),
  issuedOn: z.string().max(10),
  receivedOn: z.string().max(10),
  reviewBy: z.string().max(10),
  attachmentId: id,
  lines: z.array(
    z.strictObject({
      location: z.string().max(300),
      text: z.string().max(100_000),
      component: z
        .strictObject({ name: z.string(), cas: z.string(), min: z.string(), max: z.string() })
        .optional(),
      area: z
        .strictObject({ page: z.number().int().min(1), box: z.tuple([z.number(), z.number(), z.number(), z.number()]) })
        .optional(),
    }),
  ),
  ignored: z.array(z.number().int().min(0)).optional(),
  rows: z.array(rowSchema),
  confirmedAt: stamp.nullable(),
  materialId: id.nullable(),
  adoptedRevisionId: id.nullable(),
  createdAt: stamp,
})

const masterSchema = z.strictObject({
  id,
  projectId: id,
  name: z.string().min(1).max(100),
  targets: z.array(z.enum(['material', 'product'])).max(2),
  fields: z
    .array(z.strictObject({ id, name: z.string().min(1).max(100), type: z.enum(fieldTypes), hidden: z.boolean() }))
    .max(MAX_FIELDS),
  archived: z.boolean(),
  createdAt: stamp,
  updatedAt: stamp,
})
const masterRecordSchema = z.strictObject({
  id,
  projectId: id,
  masterId: id,
  code: z.string().min(1).max(100),
  name: z.string().min(1).max(300),
  values: z.record(id, z.string().max(MAX_TEXT)),
  archived: z.boolean(),
  createdAt: stamp,
  updatedAt: stamp,
})
const itemLinkSchema = z.strictObject({ projectId: id, itemId: id, masterId: id, recordId: id })
const labelSchema = z.strictObject({
  id,
  projectId: id,
  sdsRevisionId: id,
  name: z.string().max(200),
  paper: paperSchema,
  elements: z.array(elementSchema).max(200),
  logo: z.string().regex(/^(data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]*)?$/).max(500_000),
  createdAt: stamp,
  updatedAt: stamp,
})
const labelTemplateSchema = z.strictObject({
  id,
  projectId: id,
  name: z.string().max(200),
  paper: paperSchema,
  elements: z.array(elementSchema).max(200),
})

const regDatasetSchema = z.strictObject({
  id,
  projectId: id,
  name: z.string().max(300),
  json: z.string().max(20 * 1024 * 1024),
  importedAt: stamp,
})
const assessmentSchema = z.strictObject({
  id,
  projectId: id,
  createdAt: stamp,
  previousName: z.string(),
  currentName: z.string(),
  previousSources: z.array(z.string()),
  currentSources: z.array(z.string()),
  asOf: z.string(),
  engineVersion: z.string(),
  amendment: z.strictObject({ url: z.string(), checkedOn: z.string() }).nullable(),
  changes: z.array(
    z.strictObject({
      law: z.string(),
      kind: z.enum(['added', 'removed', 'modified']),
      legalName: z.string(),
      cas: z.array(z.string()),
      manual: z.boolean(),
      from: z.string(),
      until: z.string(),
    }),
  ),
  products: z.array(
    z.strictObject({
      itemId: z.string(),
      code: z.string(),
      name: z.string(),
      kind: z.enum(['material', 'product']),
      status: z.enum(['review', 'unjudged']),
      hits: z.array(z.strictObject({ change: z.number().int(), route: z.string() })),
      sds: z.array(z.strictObject({ id: z.string(), title: z.string(), number: z.number().int() })),
      labels: z.array(z.strictObject({ id: z.string(), name: z.string() })),
      note: z.string(),
      done: z.boolean(),
      history: z.array(z.strictObject({ at: stamp, done: z.boolean(), note: z.string() })),
    }),
  ),
})
const customerListSchema = z.strictObject({
  id,
  projectId: id,
  customer: z.string().min(1).max(200),
  name: z.string().max(300),
  rules: z.array(ruleSchema).max(20_000),
  importedAt: stamp,
})

const unit = z.enum(units)
const locationSchema = z.strictObject({ id, projectId: id, site: z.string(), name: z.string(), createdAt: z.iso.datetime() })
const containerSchema = z.strictObject({
  id,
  projectId: id,
  code: z.string(),
  itemId: id,
  revisionId: id,
  lot: z.string(),
  unit,
  expiresOn: z.string(),
  createdAt: z.iso.datetime(),
})
const stockMoveSchema = z.strictObject({
  id,
  projectId: id,
  containerId: id,
  requestId: z.string(),
  kind: z.enum(['in', 'out', 'move', 'adjust']),
  quantity: z.string().regex(/^-?\d+(\.\d{1,6})?$/),
  from: id.nullable(),
  to: id.nullable(),
  note: z.string(),
  at: z.iso.datetime(),
  on: z.iso.date().optional(),
})
const workSchema = z.strictObject({
  id,
  projectId: id,
  title: z.string(),
  itemId: id,
  revisionId: id,
  unit,
  ...(Object.fromEntries(workFields.map((f) => [f, z.string()])) as Record<WorkField, z.ZodString>),
  method: z.strictObject({ name: z.string(), version: z.string(), result: z.string() }),
  history: z.array(z.strictObject({ at: z.iso.datetime(), measures: z.string(), reviewer: z.string() })),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})

const reportBase = { id, projectId: id, title: z.string(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() }
const reportSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...reportBase,
    kind: z.literal('survey'),
    customer: z.string(),
    dueOn: z.string(),
    revisionIds: z.array(id),
    substances: z.string(),
    columns: z.array(z.enum(surveyColumns)),
    hidden: z.array(id),
    issued: z.array(z.strictObject({ at: z.iso.datetime(), csv: z.string() })),
  }),
  z.strictObject({
    ...reportBase,
    kind: z.literal('prtr'),
    site: z.string(),
    year: z.number().int(),
    rows: z.array(z.strictObject({ cas: z.string(), ...(Object.fromEntries(prtrFields.map((f) => [f, z.string()])) as Record<PrtrField, z.ZodString>) })),
  }),
])

const tradeReviewSchema = z.strictObject({
  id,
  projectId: id,
  kind: z.enum(reviewKinds),
  title: z.string().max(500),
  input: z.string().max(1024 * 1024),
  output: z.string().max(4 * 1024 * 1024),
  memo: z.string().max(5000),
  engineVersion: z.string().max(100),
  createdAt: stamp,
})

const recordsV1 = {
  projects: z.array(projectSchema),
  settings: z.array(settingSchema),
  attachments: z.array(attachmentSchema),
}
const manifestV1 = {
  projects: size,
  settings: size,
  attachments: z.array(z.strictObject({ id, name: z.string(), size, sha256: hash })),
}
const envelope = {
  format: z.literal(BACKUP_FORMAT),
  createdAt: z.iso.datetime(),
  appVersion: z.string(),
  integrity: z.strictObject({ algorithm: z.literal('SHA-256'), digest: hash }),
}

/** Format 1 was written by 0.1.0, before substances existed. */
const backupV1 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(1),
  records: z.strictObject(recordsV1),
  manifest: z.strictObject(manifestV1),
})
/** Format 2 was written by 0.2.0, before formulations existed. */
const recordsV2 = { ...recordsV1, substances: z.array(substanceSchema) }
const manifestV2 = { ...manifestV1, substances: size }
const backupV2 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(2),
  records: z.strictObject(recordsV2),
  manifest: z.strictObject(manifestV2),
})
const recordsV3 = {
  ...recordsV2,
  suppliers: z.array(supplierSchema),
  items: z.array(itemSchema),
  revisions: z.array(revisionSchema),
}
const manifestV3 = { ...manifestV2, suppliers: size, items: size, revisions: size }
/** Format 3 was written by 0.3.0, before comparisons existed. */
const backupV3 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(3),
  records: z.strictObject(recordsV3),
  manifest: z.strictObject(manifestV3),
})
const recordsV4 = {
  ...recordsV3,
  scenarios: z.array(scenarioSchema),
  ghsDatasets: z.array(datasetSchema),
  reviews: z.array(reviewSchema),
  inputs: z.array(inputSchema),
}
const manifestV4 = { ...manifestV3, scenarios: size, ghsDatasets: size, reviews: size, inputs: size }
/** Format 4 was written by 0.4.0, before SDS documents existed. */
const backupV4 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(4),
  records: z.strictObject(recordsV4),
  manifest: z.strictObject(manifestV4),
})
const recordsV5 = { ...recordsV4, sds: z.array(sdsSchema), sdsRevisions: z.array(sdsRevisionSchema) }
const manifestV5 = { ...manifestV4, sds: size, sdsRevisions: size }
/** Format 5 was written by 0.5.0, before custom fields existed. */
const backupV5 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(5),
  records: z.strictObject(recordsV5),
  manifest: z.strictObject(manifestV5),
})
const recordsV6 = { ...recordsV5, fieldDefs: z.array(fieldDefSchema) }
const manifestV6 = { ...manifestV5, fieldDefs: size }
/** Format 6 was written by 0.5.1, before received documents existed. */
const backupV6 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(6),
  records: z.strictObject(recordsV6),
  manifest: z.strictObject(manifestV6),
})
const recordsV7 = { ...recordsV6, received: z.array(receivedSchema) }
const manifestV7 = { ...manifestV6, received: size }
/** Format 7 was written by 0.6.0, before custom masters and labels existed. */
const backupV7 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(7),
  records: z.strictObject(recordsV7),
  manifest: z.strictObject(manifestV7),
})
const recordsV8 = {
  ...recordsV7,
  customMasters: z.array(masterSchema),
  customRecords: z.array(masterRecordSchema),
  itemLinks: z.array(itemLinkSchema),
}
const manifestV8 = { ...manifestV7, customMasters: size, customRecords: size, itemLinks: size }
/** Format 8 was written by 0.6.1, before labels existed. */
const backupV8 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(8),
  records: z.strictObject(recordsV8),
  manifest: z.strictObject(manifestV8),
})
const recordsV9 = { ...recordsV8, labels: z.array(labelSchema), labelTemplates: z.array(labelTemplateSchema) }
const manifestV9 = { ...manifestV8, labels: size, labelTemplates: size }
/** Format 9 was written by 0.7.0, before impact analysis existed. */
const backupV9 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(9),
  records: z.strictObject(recordsV9),
  manifest: z.strictObject(manifestV9),
})
const recordsV10 = {
  ...recordsV9,
  regDatasets: z.array(regDatasetSchema),
  assessments: z.array(assessmentSchema),
  customerLists: z.array(customerListSchema),
}
const manifestV10 = { ...manifestV9, regDatasets: size, assessments: size, customerLists: size }
/** Format 10 was written by 0.8.x, before trade reviews existed. */
const backupV10 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(10),
  records: z.strictObject(recordsV10),
  manifest: z.strictObject(manifestV10),
})
const backupV11 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(11),
  records: z.strictObject({ ...recordsV10, tradeReviews: z.array(tradeReviewSchema) }),
  manifest: z.strictObject({ ...manifestV10, tradeReviews: size }),
})

const recordsV11 = { ...recordsV10, tradeReviews: z.array(tradeReviewSchema) }
const manifestV11 = { ...manifestV10, tradeReviews: size }
const recordsV12 = {
  ...recordsV11,
  locations: z.array(locationSchema),
  containers: z.array(containerSchema),
  stockMoves: z.array(stockMoveSchema),
  works: z.array(workSchema),
}
const manifestV12 = { ...manifestV11, locations: size, containers: size, stockMoves: size, works: size }
const backupV12 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(12),
  records: z.strictObject(recordsV12),
  manifest: z.strictObject(manifestV12),
})
const recordsV13 = { ...recordsV12, reports: z.array(reportSchema) }
const manifestV13 = { ...manifestV12, reports: size }
const backupV13 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(13),
  records: z.strictObject(recordsV13),
  manifest: z.strictObject(manifestV13),
})
/** Adds the text of a received amount and which side of a threshold is accepted. */
const backupV14 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(14),
  records: z.strictObject(recordsV13),
  manifest: z.strictObject(manifestV13),
})

const phraseSchema = z.strictObject({
  id,
  projectId: id,
  section: z.number().int().min(1).max(16),
  language: z.string().max(10),
  text: z.string().max(100_000),
  createdAt: stamp,
})
/** Adds saved phrases and components notified under a substitute name. */
const recordsV15 = { ...recordsV13, phrases: z.array(phraseSchema) }
const manifestV15 = { ...manifestV13, phrases: size }
const backupV15 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(15),
  records: z.strictObject(recordsV15),
  manifest: z.strictObject(manifestV15),
})
/** Adds where a received line stands on its PDF page. */
const backupV16 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(BACKUP_VERSION),
  records: z.strictObject(recordsV15),
  manifest: z.strictObject(manifestV15),
})

export type Backup = z.infer<typeof backupV16>

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value)
}

export async function sha256(data: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function toBase64(buffer: ArrayBuffer): string {
  let binary = ''
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(text: string): ArrayBuffer {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export function digestOf(backup: Omit<Backup, 'integrity'>): Promise<string> {
  return sha256(new TextEncoder().encode(canonical(backup)))
}

export async function exportBackup(db: StudioDb, appVersion: string): Promise<Backup> {
  // One read transaction, so the backup is a consistent snapshot.
  const tables = [
    db.projects,
    db.settings,
    db.attachments,
    db.substances,
    db.suppliers,
    db.items,
    db.revisions,
    db.scenarios,
    db.ghsDatasets,
    db.reviews,
    db.inputs,
    db.sds,
    db.sdsRevisions,
    db.fieldDefs,
    db.received,
    db.customMasters,
    db.customRecords,
    db.itemLinks,
    db.labels,
    db.labelTemplates,
    db.regDatasets,
    db.assessments,
    db.customerLists,
    db.tradeReviews,
    db.locations,
    db.containers,
    db.stockMoves,
    db.works,
    db.reports,
    db.phrases,
  ]
  const [projects, settings, attachments, substances, suppliers, items, revisions, ...comparisons] = await db.transaction(
    'r',
    tables,
    () =>
      Promise.all([
        db.projects.toArray(),
        db.settings.toArray(),
        db.attachments.toArray(),
        db.substances.toArray(),
        db.suppliers.toArray(),
        db.items.toArray(),
        db.revisions.toArray(),
        db.scenarios.toArray(),
        db.ghsDatasets.toArray(),
        db.reviews.toArray(),
        db.inputs.toArray(),
        db.sds.toArray(),
        db.sdsRevisions.toArray(),
        db.fieldDefs.toArray(),
        db.received.toArray(),
        db.customMasters.toArray(),
        db.customRecords.toArray(),
        db.itemLinks.toArray(),
        db.labels.toArray(),
        db.labelTemplates.toArray(),
        db.regDatasets.toArray(),
        db.assessments.toArray(),
        db.customerLists.toArray(),
        db.tradeReviews.toArray(),
        db.locations.toArray(),
        db.containers.toArray(),
        db.stockMoves.toArray(),
        db.works.toArray(),
        db.reports.toArray(),
        db.phrases.toArray(),
      ]),
  )
  const [scenarios, ghsDatasets, reviews, inputs, sds, sdsRevisions, fieldDefs, received, customMasters, customRecords, itemLinks, labels, labelTemplates, regDatasets, assessments, customerLists, tradeReviews, locations, containers, stockMoves, works, reports, phrases] = comparisons as [
    Scenario[],
    GhsDataset[],
    SubstanceReview[],
    EvaluationInput[],
    SdsRecord[],
    SdsRevision[],
    FieldDef[],
    ReceivedDoc[],
    CustomMaster[],
    CustomRecord[],
    ItemLink[],
    LabelRecord[],
    LabelTemplate[],
    RegDataset[],
    Assessment[],
    CustomerList[],
    TradeReview[],
    Location[],
    Container[],
    StockMove[],
    Work[],
    Report[],
    Phrase[],
  ]
  const body: Omit<Backup, 'integrity'> = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    appVersion,
    records: {
      projects,
      settings,
      substances,
      suppliers,
      items,
      revisions,
      scenarios,
      ghsDatasets,
      reviews,
      inputs,
      sds,
      sdsRevisions,
      fieldDefs,
      received,
      customMasters,
      customRecords,
      itemLinks,
      labels,
      labelTemplates,
      regDatasets,
      assessments,
      customerLists,
      tradeReviews,
      locations,
      containers,
      stockMoves,
      works,
      reports,
      phrases,
      attachments: attachments.map(({ data, ...meta }) => ({ ...meta, dataBase64: toBase64(data) })),
    },
    manifest: {
      projects: projects.length,
      settings: settings.length,
      substances: substances.length,
      suppliers: suppliers.length,
      items: items.length,
      revisions: revisions.length,
      scenarios: scenarios.length,
      ghsDatasets: ghsDatasets.length,
      reviews: reviews.length,
      inputs: inputs.length,
      sds: sds.length,
      sdsRevisions: sdsRevisions.length,
      fieldDefs: fieldDefs.length,
      received: received.length,
      customMasters: customMasters.length,
      customRecords: customRecords.length,
      itemLinks: itemLinks.length,
      labels: labels.length,
      labelTemplates: labelTemplates.length,
      regDatasets: regDatasets.length,
      assessments: assessments.length,
      customerLists: customerLists.length,
      tradeReviews: tradeReviews.length,
      locations: locations.length,
      containers: containers.length,
      stockMoves: stockMoves.length,
      works: works.length,
      reports: reports.length,
      phrases: phrases.length,
      attachments: attachments.map(({ id, name, size, sha256 }) => ({ id, name, size, sha256 })),
    },
  }
  return { ...body, integrity: { algorithm: 'SHA-256', digest: await digestOf(body) } }
}

type Parsed = z.infer<typeof backupV1> | z.infer<typeof backupV2> | z.infer<typeof backupV3> | z.infer<typeof backupV4> | z.infer<typeof backupV5> | z.infer<typeof backupV6> | z.infer<typeof backupV7> | z.infer<typeof backupV8> | z.infer<typeof backupV9> | z.infer<typeof backupV10> | z.infer<typeof backupV11> | z.infer<typeof backupV12> | z.infer<typeof backupV13> | z.infer<typeof backupV14> | z.infer<typeof backupV15> | Backup

/** Tables an older format did not have are empty. */
function upgrade(parsed: Parsed): Backup {
  if (parsed.formatVersion === BACKUP_VERSION) return parsed as Backup
  const added = ['substances', 'suppliers', 'items', 'revisions', 'scenarios', 'ghsDatasets', 'reviews', 'inputs', 'sds', 'sdsRevisions', 'fieldDefs', 'received', 'customMasters', 'customRecords', 'itemLinks', 'labels', 'labelTemplates', 'regDatasets', 'assessments', 'customerLists', 'tradeReviews', 'locations', 'containers', 'stockMoves', 'works', 'reports', 'phrases']
  const records: Record<string, unknown> = { ...parsed.records }
  const manifest: Record<string, unknown> = { ...parsed.manifest }
  for (const table of added) {
    records[table] ??= []
    manifest[table] ??= 0
  }
  return { ...parsed, formatVersion: BACKUP_VERSION, records, manifest } as unknown as Backup
}

/** Every reference stays inside its own project and points at something in the file. */
function formulationsLinked(records: Backup['records']): boolean {
  const { projects, substances, suppliers, items, revisions, scenarios, ghsDatasets, reviews, inputs, sds, sdsRevisions } = records
  const projectIds = new Set(projects.map((p) => p.id))
  const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]))
  const [supplierMap, itemMap, revisionMap, substanceMap] = [byId(suppliers), byId(items), byId(revisions), byId(substances)]
  const distinct = (keys: string[]) => new Set(keys).size === keys.length
  const linked = (projectId: string, lines: Backup['records']['revisions'][number]['lines']) =>
    lines.every(({ component }) => {
      if (component.kind === 'substance') return substanceMap.get(component.substanceId)?.projectId === projectId
      if (component.kind === 'material') return revisionMap.get(component.revisionId)?.projectId === projectId
      return true
    })
  const sdsMap = byId(sds)
  if (
    sdsMap.size !== sds.length ||
    byId(sdsRevisions).size !== sdsRevisions.length ||
    !distinct(sdsRevisions.map((r) => `${r.sdsId} ${r.number}`)) ||
    !sds.every((s) => itemMap.get(s.itemId)?.projectId === s.projectId) ||
    !sdsRevisions.every(
      (r) => sdsMap.get(r.sdsId)?.projectId === r.projectId && revisionMap.get(r.productRevisionId)?.projectId === r.projectId,
    )
  ) {
    return false
  }
  return (
    scenarios.every(
      (s) =>
        itemMap.get(s.itemId)?.projectId === s.projectId &&
        revisionMap.get(s.baseRevisionId)?.projectId === s.projectId &&
        linked(s.projectId, s.lines),
    ) &&
    distinct(scenarios.map((s) => `${s.itemId} ${s.slot}`)) &&
    ghsDatasets.every((d) => projectIds.has(d.projectId)) &&
    distinct(ghsDatasets.map((d) => `${d.projectId} ${d.datasetId}`)) &&
    reviews.every((r) => substanceMap.get(r.substanceId)?.projectId === r.projectId) &&
    distinct(reviews.map((r) => `${r.projectId} ${r.substanceId}`)) &&
    inputs.every((i) => itemMap.get(i.itemId)?.projectId === i.projectId) &&
    supplierMap.size === suppliers.length &&
    itemMap.size === items.length &&
    revisionMap.size === revisions.length &&
    distinct(suppliers.map((s) => `${s.projectId} ${s.code}`)) &&
    distinct(items.map((i) => `${i.projectId} ${i.code}`)) &&
    distinct(revisions.map((r) => `${r.itemId} ${r.number}`)) &&
    suppliers.every((s) => projectIds.has(s.projectId)) &&
    items.every(
      (i) => projectIds.has(i.projectId) && (!i.supplierId || supplierMap.get(i.supplierId)?.projectId === i.projectId),
    ) &&
    revisions.every((r) => itemMap.get(r.itemId)?.projectId === r.projectId && linked(r.projectId, r.lines))
  )
}

function mastersLinked({ projects, items, customMasters, customRecords, itemLinks }: Backup['records']): boolean {
  const projectIds = new Set(projects.map((p) => p.id))
  const itemMap = new Map(items.map((i) => [i.id, i]))
  const masters = new Map(customMasters.map((m) => [m.id, m]))
  const records = new Map(customRecords.map((r) => [r.id, r]))
  const distinct = (keys: string[]) => new Set(keys).size === keys.length
  return (
    masters.size === customMasters.length &&
    records.size === customRecords.length &&
    distinct(customMasters.map((m) => `${m.projectId} ${m.name}`)) &&
    distinct(customRecords.map((r) => `${r.masterId} ${r.code}`)) &&
    distinct(itemLinks.map((l) => `${l.itemId} ${l.masterId}`)) &&
    customMasters.every((m) => projectIds.has(m.projectId) && distinct(m.fields.map((f) => f.id))) &&
    customRecords.every((r) => {
      const master = masters.get(r.masterId)
      return master?.projectId === r.projectId && Object.keys(r.values).every((key) => master.fields.some((f) => f.id === key))
    }) &&
    itemLinks.every((l) => {
      const record = records.get(l.recordId)
      return itemMap.get(l.itemId)?.projectId === l.projectId && record?.projectId === l.projectId && record.masterId === l.masterId
    })
  )
}

/** Checks a backup file completely. Nothing is written. */
/** Stock and work records must count what the manifest says and point at rows of the file. */
function stockLinked({ records, manifest }: Backup): boolean {
  const { projects, items, revisions, locations, containers, stockMoves, works } = records
  const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id))
  const [inProject, item, revision, location, container] = [projects, items, revisions, locations, containers].map(ids)
  const at = (id: string | null) => id === null || location!.has(id)
  return (
    manifest.locations === locations.length &&
    manifest.containers === containers.length &&
    manifest.stockMoves === stockMoves.length &&
    manifest.works === works.length &&
    [...locations, ...containers, ...stockMoves, ...works].every((r) => inProject!.has(r.projectId)) &&
    [...containers, ...works].every((r) => item!.has(r.itemId) && revision!.has(r.revisionId)) &&
    stockMoves.every((m) => container!.has(m.containerId) && at(m.from) && at(m.to))
  )
}

/** A report stays in its project, and names only versions and materials of it. */
function reportsLinked({ records, manifest }: Backup): boolean {
  const projects = new Set(records.projects.map((p) => p.id))
  const revisions = new Map(records.revisions.map((r) => [r.id, r.projectId]))
  const items = new Map(records.items.map((i) => [i.id, i.projectId]))
  return (
    manifest.reports === records.reports.length &&
    records.reports.every(
      (r) =>
        projects.has(r.projectId) &&
        (r.kind !== 'survey' ||
          (r.revisionIds.every((v) => revisions.get(v) === r.projectId) && r.hidden.every((h) => items.get(h) === r.projectId))),
    )
  )
}

export async function parseBackup(text: string): Promise<Backup> {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError('tooLarge')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('notJson')
  }
  const head = z.looseObject({ format: z.literal(BACKUP_FORMAT), formatVersion: z.number().int() }).safeParse(raw)
  if (!head.success) throw new BackupError('notBackup')
  if (head.data.formatVersion > BACKUP_VERSION) throw new BackupError('futureVersion')

  const schemas = { 1: backupV1, 2: backupV2, 3: backupV3, 4: backupV4, 5: backupV5, 6: backupV6, 7: backupV7, 8: backupV8, 9: backupV9, 10: backupV10, 11: backupV11, 12: backupV12, 13: backupV13, 14: backupV14, 15: backupV15, 16: backupV16 } as const
  const parsed = schemas[head.data.formatVersion as keyof typeof schemas]?.safeParse(raw)
  if (!parsed?.success) throw new BackupError('invalid')
  const { integrity, ...body } = parsed.data
  // The digest covers the file as written, so it is checked before any upgrade.
  if ((await digestOf(body as Omit<Backup, 'integrity'>)) !== integrity.digest) throw new BackupError('integrity')
  const backup = upgrade(parsed.data)

  const { projects, settings, attachments, substances, suppliers, items, revisions } = backup.records
  const projectIds = new Set(projects.map((p) => p.id))
  const listed = new Map(backup.manifest.attachments.map((a) => [a.id, a]))
  if (
    projectIds.size !== projects.length ||
    backup.manifest.projects !== projects.length ||
    backup.manifest.settings !== settings.length ||
    listed.size !== attachments.length ||
    new Set(attachments.map((a) => a.id)).size !== attachments.length ||
    attachments.some((a) => !projectIds.has(a.projectId)) ||
    backup.manifest.substances !== substances.length ||
    substances.some((sub) => !projectIds.has(sub.projectId)) ||
    new Set(substances.map((sub) => sub.id)).size !== substances.length ||
    new Set(substances.map((sub) => `${sub.projectId} ${sub.cas}`)).size !== substances.length
  ) {
    throw new BackupError('invalid')
  }
  if (
    backup.manifest.suppliers !== suppliers.length ||
    backup.manifest.items !== items.length ||
    backup.manifest.revisions !== revisions.length ||
    backup.manifest.scenarios !== backup.records.scenarios.length ||
    backup.manifest.ghsDatasets !== backup.records.ghsDatasets.length ||
    backup.manifest.reviews !== backup.records.reviews.length ||
    backup.manifest.inputs !== backup.records.inputs.length ||
    backup.manifest.sds !== backup.records.sds.length ||
    backup.manifest.sdsRevisions !== backup.records.sdsRevisions.length ||
    backup.manifest.fieldDefs !== backup.records.fieldDefs.length ||
    backup.manifest.received !== backup.records.received.length ||
    backup.manifest.labels !== backup.records.labels.length ||
    backup.manifest.tradeReviews !== backup.records.tradeReviews.length ||
    backup.manifest.customerLists !== backup.records.customerLists.length ||
    backup.manifest.assessments !== backup.records.assessments.length ||
    backup.manifest.regDatasets !== backup.records.regDatasets.length ||
    backup.manifest.labelTemplates !== backup.records.labelTemplates.length ||
    new Set(backup.records.received.map((r) => r.id)).size !== backup.records.received.length ||
    // A received document without its original is worth nothing.
    backup.records.received.some((r) => !attachments.some((a) => a.id === r.attachmentId && a.projectId === r.projectId)) ||
    new Set(backup.records.fieldDefs.map((f) => f.id)).size !== backup.records.fieldDefs.length ||
    backup.records.fieldDefs.some((f) => !projectIds.has(f.projectId)) ||
    backup.manifest.customMasters !== backup.records.customMasters.length ||
    backup.manifest.customRecords !== backup.records.customRecords.length ||
    backup.manifest.itemLinks !== backup.records.itemLinks.length ||
    !formulationsLinked(backup.records) ||
    !mastersLinked(backup.records) ||
    !stockLinked(backup) ||
    !reportsLinked(backup) ||
    backup.manifest.phrases !== backup.records.phrases.length ||
    backup.records.phrases.some((x) => !projectIds.has(x.projectId))
  ) {
    throw new BackupError('invalid')
  }
  for (const attachment of attachments) {
    const entry = listed.get(attachment.id)
    let data: ArrayBuffer
    try {
      data = fromBase64(attachment.dataBase64)
    } catch {
      throw new BackupError('integrity')
    }
    if (
      !entry ||
      entry.sha256 !== attachment.sha256 ||
      entry.size !== attachment.size ||
      data.byteLength !== attachment.size ||
      (await sha256(data)) !== attachment.sha256
    ) {
      throw new BackupError('integrity')
    }
  }
  return backup
}

function isQuotaError(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 4) return false
  const e = error as { name?: unknown; inner?: unknown; failures?: unknown[] }
  return (
    e.name === 'QuotaExceededError' ||
    isQuotaError(e.inner, depth + 1) ||
    (e.failures?.some((failure) => isQuotaError(failure, depth + 1)) ?? false)
  )
}

/** Adds every project in a checked backup under new IDs, all or nothing. */
export async function restoreBackup(db: StudioDb, backup: Backup): Promise<number> {
  const ids = new Map(backup.records.projects.map((p) => [p.id, newId('prj')]))
  const projects: Project[] = backup.records.projects.map((p) => ({ ...p, id: ids.get(p.id)! }))
  const attachmentIds = new Map(backup.records.attachments.map((a) => [a.id, newId('att')]))
  const attachments: Attachment[] = backup.records.attachments.map(({ dataBase64, ...meta }) => ({
    ...meta,
    id: attachmentIds.get(meta.id)!,
    projectId: ids.get(meta.projectId)!,
    data: fromBase64(dataBase64),
  }))
  const remap = <T extends { id: string }>(rows: T[], kind: Parameters<typeof newId>[0]) =>
    new Map(rows.map((row) => [row.id, newId(kind)]))
  const substanceIds = remap(backup.records.substances, 'sub')
  const supplierIds = remap(backup.records.suppliers, 'sup')
  const itemIds = remap(backup.records.items, 'itm')
  const revisionIds = remap(backup.records.revisions, 'rev')

  const fieldIds = new Map(backup.records.fieldDefs.map((f) => [f.id, newId('fld')]))
  const fieldDefs = backup.records.fieldDefs.map((f) => ({ ...f, id: fieldIds.get(f.id)!, projectId: ids.get(f.projectId)! }))
  /** Custom values follow their fields to the new IDs; a value without a field is dropped. */
  const retext = <T extends { custom?: Record<string, string> }>(row: T): T =>
    row.custom
      ? {
          ...row,
          custom: Object.fromEntries(
            Object.entries(row.custom).flatMap(([key, value]) => (fieldIds.has(key) ? [[fieldIds.get(key)!, value]] : [])),
          ),
        }
      : row

  const substances: Substance[] = backup.records.substances.map((substance) => ({
    ...retext(substance),
    id: substanceIds.get(substance.id)!,
    projectId: ids.get(substance.projectId)!,
  }))
  const suppliers = backup.records.suppliers.map((s) => ({
    ...retext(s),
    id: supplierIds.get(s.id)!,
    projectId: ids.get(s.projectId)!,
  }))
  const items = backup.records.items.map((i) => ({
    ...retext(i),
    id: itemIds.get(i.id)!,
    projectId: ids.get(i.projectId)!,
    supplierId: i.supplierId ? supplierIds.get(i.supplierId)! : null,
  }))
  const relink = (lines: Backup['records']['revisions'][number]['lines']) =>
    lines.map((line) => {
      const { component } = line
      if (component.kind === 'substance') {
        return { ...line, component: { ...component, substanceId: substanceIds.get(component.substanceId)! } }
      }
      if (component.kind === 'material') {
        return { ...line, component: { ...component, revisionId: revisionIds.get(component.revisionId)! } }
      }
      return line
    })
  const revisions = backup.records.revisions.map((r) => ({
    ...r,
    id: revisionIds.get(r.id)!,
    projectId: ids.get(r.projectId)!,
    itemId: itemIds.get(r.itemId)!,
    lines: relink(r.lines),
  }))
  const scenarios = backup.records.scenarios.map((r) => ({
    ...r,
    id: newId('scn'),
    projectId: ids.get(r.projectId)!,
    itemId: itemIds.get(r.itemId)!,
    baseRevisionId: revisionIds.get(r.baseRevisionId)!,
    lines: relink(r.lines),
  }))
  const ghsDatasets = backup.records.ghsDatasets.map((d) => ({
    ...d,
    id: newId('ghs'),
    projectId: ids.get(d.projectId)!,
  }))
  const reviews = backup.records.reviews.map((r) => ({
    ...r,
    id: newId('rvw'),
    projectId: ids.get(r.projectId)!,
    substanceId: substanceIds.get(r.substanceId)!,
  }))
  const inputs = backup.records.inputs.map((i) => ({
    ...i,
    itemId: itemIds.get(i.itemId)!,
    projectId: ids.get(i.projectId)!,
  }))
  const sdsIds = remap(backup.records.sds, 'sds')
  const sds = backup.records.sds.map((s) => ({
    ...s,
    id: sdsIds.get(s.id)!,
    projectId: ids.get(s.projectId)!,
    itemId: itemIds.get(s.itemId)!,
  }))
  // The document itself is restored byte for byte; only the links around it change.
  const sdsRevisionIds = remap(backup.records.sdsRevisions, 'sdv')
  const sdsRevisions = backup.records.sdsRevisions.map((r) => ({
    ...r,
    id: sdsRevisionIds.get(r.id)!,
    projectId: ids.get(r.projectId)!,
    sdsId: sdsIds.get(r.sdsId)!,
    productRevisionId: revisionIds.get(r.productRevisionId)!,
  }))
  // A link to something deleted since is dropped rather than left pointing elsewhere.
  const received = backup.records.received.map((r) => ({
    ...r,
    id: newId('rcv'),
    projectId: ids.get(r.projectId)!,
    attachmentId: attachmentIds.get(r.attachmentId)!,
    supplierId: (r.supplierId && supplierIds.get(r.supplierId)) || null,
    materialId: (r.materialId && itemIds.get(r.materialId)) || null,
    adoptedRevisionId: (r.adoptedRevisionId && revisionIds.get(r.adoptedRevisionId)) || null,
  }))
  // Field IDs belong to their master, so they stay the same.
  const masterIds = remap(backup.records.customMasters, 'mst')
  const recordIds = remap(backup.records.customRecords, 'mrc')
  const customMasters = backup.records.customMasters.map((m) => ({
    ...m,
    id: masterIds.get(m.id)!,
    projectId: ids.get(m.projectId)!,
  }))
  const customRecords = backup.records.customRecords.map((r) => ({
    ...r,
    id: recordIds.get(r.id)!,
    projectId: ids.get(r.projectId)!,
    masterId: masterIds.get(r.masterId)!,
  }))
  const itemLinks = backup.records.itemLinks.map((l) => ({
    projectId: ids.get(l.projectId)!,
    itemId: itemIds.get(l.itemId)!,
    masterId: masterIds.get(l.masterId)!,
    recordId: recordIds.get(l.recordId)!,
  }))
  // A label without its SDS version has nothing to say, so it is left out.
  const labelIds = remap(backup.records.labels, 'lbl')
  const labels = backup.records.labels.flatMap((l) => {
    const sdsRevisionId = sdsRevisionIds.get(l.sdsRevisionId)
    return sdsRevisionId ? [{ ...l, id: labelIds.get(l.id)!, projectId: ids.get(l.projectId)!, sdsRevisionId }] : []
  })
  const owned = <T extends { id: string; projectId: string }>(rows: T[], kind: 'rds' | 'asm' | 'cst' | 'trv') =>
    rows.map((row) => ({ ...row, id: newId(kind), projectId: ids.get(row.projectId)! }))
  const regDatasets = owned(backup.records.regDatasets, 'rds')
  const customerLists = owned(backup.records.customerLists, 'cst')
  const tradeReviews = owned(backup.records.tradeReviews, 'trv')
  const locationIds = remap(backup.records.locations, 'loc')
  const containerIds = remap(backup.records.containers, 'cnt')
  const move = (id: string | null) => (id === null ? null : locationIds.get(id)!)
  const locations = backup.records.locations.map((l) => ({ ...l, id: locationIds.get(l.id)!, projectId: ids.get(l.projectId)! }))
  const containers = backup.records.containers.map((c) => ({
    ...c,
    id: containerIds.get(c.id)!,
    projectId: ids.get(c.projectId)!,
    itemId: itemIds.get(c.itemId)!,
    revisionId: revisionIds.get(c.revisionId)!,
  }))
  const stockMoves = backup.records.stockMoves.map((m) => ({
    ...m,
    id: newId('mov'),
    projectId: ids.get(m.projectId)!,
    containerId: containerIds.get(m.containerId)!,
    from: move(m.from),
    to: move(m.to),
  }))
  const works = backup.records.works.map((w) => ({
    ...w,
    id: newId('wrk'),
    projectId: ids.get(w.projectId)!,
    itemId: itemIds.get(w.itemId)!,
    revisionId: revisionIds.get(w.revisionId)!,
  }))
  // What an assessment found is history; only its links follow the new IDs.
  const assessments = owned(backup.records.assessments, 'asm').map((a) => ({
    ...a,
    products: a.products.map((p) => ({
      ...p,
      itemId: itemIds.get(p.itemId) ?? '',
      sds: p.sds.map((s) => ({ ...s, id: sdsRevisionIds.get(s.id) ?? '' })),
      labels: p.labels.map((l) => ({ ...l, id: labelIds.get(l.id) ?? '' })),
    })),
  }))
  // A kept customer file is history; only the links follow the new IDs.
  const reports = backup.records.reports.map((r) => {
    const base = { ...r, id: newId('rep'), projectId: ids.get(r.projectId)! }
    return base.kind === 'survey'
      ? { ...base, revisionIds: base.revisionIds.map((v) => revisionIds.get(v)!), hidden: base.hidden.map((h) => itemIds.get(h)!) }
      : base
  })
  const phrases = backup.records.phrases.map((x) => ({ ...x, id: newId('phr'), projectId: ids.get(x.projectId)! }))
  const labelTemplates = backup.records.labelTemplates.map((l) => ({ ...l, id: newId('tpl'), projectId: ids.get(l.projectId)! }))
  try {
    const tables = [
      db.projects,
      db.attachments,
      db.substances,
      db.suppliers,
      db.items,
      db.revisions,
      db.scenarios,
      db.ghsDatasets,
      db.reviews,
      db.inputs,
      db.sds,
      db.sdsRevisions,
      db.fieldDefs,
      db.received,
      db.customMasters,
      db.customRecords,
      db.itemLinks,
      db.labels,
      db.labelTemplates,
      db.regDatasets,
      db.assessments,
      db.customerLists,
      db.tradeReviews,
      db.locations,
      db.containers,
      db.stockMoves,
      db.works,
      db.reports,
      db.phrases,
    ]
    await db.transaction('rw', tables, async () => {
      await db.projects.bulkAdd(projects)
      await db.attachments.bulkAdd(attachments)
      await db.substances.bulkAdd(substances)
      await db.suppliers.bulkAdd(suppliers)
      await db.items.bulkAdd(items)
      await db.revisions.bulkAdd(revisions)
      await db.scenarios.bulkAdd(scenarios)
      await db.ghsDatasets.bulkAdd(ghsDatasets)
      await db.reviews.bulkAdd(reviews)
      await db.inputs.bulkAdd(inputs)
      await db.sds.bulkAdd(sds)
      await db.sdsRevisions.bulkAdd(sdsRevisions)
      await db.fieldDefs.bulkAdd(fieldDefs)
      await db.received.bulkAdd(received)
      await db.customMasters.bulkAdd(customMasters)
      await db.customRecords.bulkAdd(customRecords)
      await db.itemLinks.bulkAdd(itemLinks)
      await db.labels.bulkAdd(labels)
      await db.labelTemplates.bulkAdd(labelTemplates)
      await db.regDatasets.bulkAdd(regDatasets)
      await db.assessments.bulkAdd(assessments)
      await db.customerLists.bulkAdd(customerLists)
      await db.tradeReviews.bulkAdd(tradeReviews)
      await db.locations.bulkAdd(locations)
      await db.containers.bulkAdd(containers)
      await db.stockMoves.bulkAdd(stockMoves)
      await db.works.bulkAdd(works)
      await db.reports.bulkAdd(reports)
      await db.phrases.bulkAdd(phrases)
    })
  } catch (error) {
    throw new BackupError(isQuotaError(error) ? 'quota' : 'unknown')
  }
  return projects.length
}
