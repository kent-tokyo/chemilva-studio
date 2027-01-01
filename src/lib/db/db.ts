import type { Withheld } from '@/lib/sds/masking'
import type { PrtrRow, SurveyColumn } from '@/lib/reports/model'
import type { Movement, Unit, WorkFacts } from '@/lib/inventory/model'
import { markStale } from './saveState'
import type { Rule } from '@/lib/impact/model'
import type { ReviewKind } from '@/lib/trade/schema'
import type { LabelElement, Paper } from '@/lib/label/model'
import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Basis, Line } from '@/lib/composition/model'
import type { Row } from '@/lib/received/model'
import type { TextLine } from '@/lib/received/extract'
import type { SdsDocument } from '@/lib/sds/model'
import type { CustomValues, Names } from '@/lib/names'

export type Workspace = 'real' | 'demo'

export interface Project {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface Setting {
  key: string
  value: string
}

export interface Attachment {
  id: string
  projectId: string
  name: string
  mimeType: string
  size: number
  sha256: string
  data: ArrayBuffer
}

export interface Substance {
  id: string
  projectId: string
  cas: string
  name: string
  /** What the user typed, kept as entered. */
  inputText: string
  createdAt: string
  /** The name in other UI languages; `name` is the base name. */
  names?: Names
  /** Values of custom fields, by field id. */
  custom?: CustomValues
}

export interface Supplier {
  id: string
  projectId: string
  code: string
  name: string
  archived: boolean
  createdAt: string
  updatedAt: string
  /** The name in other UI languages; `name` is the base name. */
  names?: Names
  /** Values of custom fields, by field id. */
  custom?: CustomValues
}

export type ItemKind = 'material' | 'product'

export interface Item {
  id: string
  projectId: string
  kind: ItemKind
  code: string
  name: string
  supplierId: string | null
  archived: boolean
  createdAt: string
  updatedAt: string
  /** The name in other UI languages; `name` is the base name. */
  names?: Names
  /** Values of custom fields, by field id. */
  custom?: CustomValues
}

/** A draft can change; an issued revision never does. */
export interface Revision {
  id: string
  projectId: string
  itemId: string
  number: number
  status: 'draft' | 'issued'
  basis: Basis
  lines: Line[]
  note: string
  createdAt: string
  issuedAt: string | null
}

/** A comparison draft of a product. It becomes a revision only when adopted. */
export interface Scenario {
  id: string
  projectId: string
  itemId: string
  slot: 'a' | 'b'
  baseRevisionId: string
  basis: Basis
  lines: Line[]
  updatedAt: string
}

/** Published GHS facts the user imported; `json` is one dataset exactly as read. */
export interface GhsDataset {
  id: string
  projectId: string
  datasetId: string
  jurisdiction: string
  edition: string
  availableFrom: string
  availableUntil: string
  publisher: string
  termsUrl: string
  json: string
  importedAt: string
}

/** What a person confirmed about a substance, kept apart from the candidates. */
export interface SubstanceReview {
  id: string
  projectId: string
  substanceId: string
  /** PRTR ordinance numbers the substance was confirmed to belong to. */
  groups: string[]
  groupSource: string
  ghs: { datasetId: string; recordId: string; classifications: Record<string, string> } | null
  confirmedAt: string
}

export type Answer = 'yes' | 'no' | 'unknown'

/** Facts about a product that composition alone cannot tell. */
export interface EvaluationInput {
  itemId: string
  projectId: string
  complete: boolean
  state: 'solid_or_liquid' | 'gas' | ''
  viscosity: string
  facts: Record<string, Answer>
  factSource: string
}

/** One SDS of a product. Its content lives in the revisions. */
/** A label bound to one version of an SDS. A revised SDS never rewrites it. */
export interface LabelRecord {
  id: string
  projectId: string
  sdsRevisionId: string
  name: string
  paper: Paper
  elements: LabelElement[]
  /** Data URL of the company logo, or ''. */
  logo: string
  createdAt: string
  updatedAt: string
}

export interface LabelTemplate {
  id: string
  projectId: string
  name: string
  paper: Paper
  elements: LabelElement[]
}

/** Editions of a regulation list, as imported. */
export interface RegDataset {
  id: string
  projectId: string
  name: string
  /** The engine's registry snapshot array, as text. */
  json: string
  importedAt: string
}

export interface AssessedProduct {
  itemId: string
  code: string
  name: string
  kind: ItemKind
  /** 'review' when a change reaches it; 'unjudged' when something in it is not disclosed. */
  status: 'review' | 'unjudged'
  /** Indexes into the assessment's changes, with each way the substance gets in. */
  hits: { change: number; route: string }[]
  sds: { id: string; title: string; number: number }[]
  labels: { id: string; name: string }[]
  note: string
  done: boolean
  history: { at: string; done: boolean; note: string }[]
}

/** One comparison of two editions, kept with what it found. A new one never replaces it. */
export interface Assessment {
  id: string
  projectId: string
  createdAt: string
  previousName: string
  currentName: string
  previousSources: string[]
  currentSources: string[]
  asOf: string
  engineVersion: string
  /** Set only when a person confirmed against the publisher that this is an amendment. */
  amendment: { url: string; checkedOn: string } | null
  changes: {
    law: string
    kind: 'added' | 'removed' | 'modified'
    legalName: string
    cas: string[]
    manual: boolean
    from: string
    until: string
  }[]
  products: AssessedProduct[]
}

export interface CustomerList {
  id: string
  projectId: string
  customer: string
  name: string
  rules: Rule[]
  importedAt: string
}

/** A trade or transport check kept as it was answered, with the person's note. */
export interface TradeReview {
  id: string
  projectId: string
  kind: ReviewKind
  title: string
  /** What was asked and what the engine answered, as JSON text. */
  input: string
  output: string
  memo: string
  engineVersion: string
  createdAt: string
}

export interface SdsRecord {
  id: string
  projectId: string
  itemId: string
  title: string
  createdAt: string
  updatedAt: string
}

/** A draft can change; an issued revision never does. */
/** The company's own wording for an SDS section. */
export interface Phrase {
  id: string
  projectId: string
  section: number
  language: string
  text: string
  createdAt: string
}

export interface SdsRevision {
  id: string
  projectId: string
  sdsId: string
  /** The product revision the candidates were taken from. */
  productRevisionId: string
  number: number
  status: 'draft' | 'issued'
  /** Why this revision was made. */
  reason: string
  document: SdsDocument
  /** Components notified under a substitute name, with what they replaced. */
  withheld?: Withheld[]
  /** Candidate keys the author changed by hand. */
  manual: string[]
  /** A data URL, kept with the revision so an issued print does not change. */
  logo: string
  createdAt: string
  issuedAt: string | null
}

export type FieldTarget = 'supplier' | 'material' | 'product' | 'substance'

/** A field the user added to one master, named per language. */
export interface FieldDef {
  id: string
  projectId: string
  target: FieldTarget
  labels: Names
  order: number
}

export type ReceivedKind = 'sds' | 'ingredients'

/** A document another company made. The original is an attachment and never changes. */
export interface ReceivedDoc {
  id: string
  projectId: string
  kind: ReceivedKind
  supplierId: string | null
  productCode: string
  productName: string
  issuedOn: string
  receivedOn: string
  reviewBy: string
  attachmentId: string
  /** Text read from the original, with its place. */
  lines: TextLine[]
  /** Positions in `lines` a person marked as not holding a component. */
  ignored?: number[]
  /** Rows a person confirmed. */
  rows: Row[]
  confirmedAt: string | null
  materialId: string | null
  adoptedRevisionId: string | null
  createdAt: string
}

export type FieldType = 'text' | 'number' | 'date'

/** A field the user defined. Records refer to it by ID, so a new name keeps the data. */
export interface MasterField {
  id: string
  name: string
  type: FieldType
  /** Not shown any more; stored values stay. */
  hidden: boolean
}

/** A master the user defined, such as departments or storage places. */
export interface CustomMaster {
  id: string
  projectId: string
  name: string
  /** Where one of its records can be chosen. */
  targets: ItemKind[]
  fields: MasterField[]
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface CustomRecord {
  id: string
  projectId: string
  masterId: string
  code: string
  name: string
  /** Field ID to value: text as typed, a plain decimal, or YYYY-MM-DD. */
  values: Record<string, string>
  archived: boolean
  createdAt: string
  updatedAt: string
}

/** The record chosen for a material or product, at most one for each master. */
export interface ItemLink {
  projectId: string
  itemId: string
  masterId: string
  recordId: string
}

export type StudioDb = Dexie & {
  customMasters: EntityTable<CustomMaster, 'id'>
  customRecords: EntityTable<CustomRecord, 'id'>
  itemLinks: Table<ItemLink, [string, string]>
  received: EntityTable<ReceivedDoc, 'id'>
  labels: EntityTable<LabelRecord, 'id'>
  regDatasets: EntityTable<RegDataset, 'id'>
  assessments: EntityTable<Assessment, 'id'>
  customerLists: EntityTable<CustomerList, 'id'>
  tradeReviews: EntityTable<TradeReview, 'id'>
  locations: EntityTable<Location, 'id'>
  containers: EntityTable<Container, 'id'>
  stockMoves: EntityTable<StockMove, 'id'>
  works: EntityTable<Work, 'id'>
  reports: Table<Report, string>
  phrases: Table<Phrase, string>
  labelTemplates: EntityTable<LabelTemplate, 'id'>
  fieldDefs: EntityTable<FieldDef, 'id'>
  sds: EntityTable<SdsRecord, 'id'>
  sdsRevisions: EntityTable<SdsRevision, 'id'>
  scenarios: EntityTable<Scenario, 'id'>
  ghsDatasets: EntityTable<GhsDataset, 'id'>
  reviews: EntityTable<SubstanceReview, 'id'>
  inputs: EntityTable<EvaluationInput, 'itemId'>
  suppliers: EntityTable<Supplier, 'id'>
  items: EntityTable<Item, 'id'>
  revisions: EntityTable<Revision, 'id'>
  substances: EntityTable<Substance, 'id'>
  projects: EntityTable<Project, 'id'>
  settings: EntityTable<Setting, 'key'>
  attachments: EntityTable<Attachment, 'id'>
}

export interface Location {
  id: string
  projectId: string
  site: string
  name: string
  createdAt: string
}

export interface Container {
  id: string
  projectId: string
  /** The container's own number, as printed on it. */
  code: string
  itemId: string
  /** The product version that is in it. */
  revisionId: string
  lot: string
  unit: Unit
  expiresOn: string
  createdAt: string
}

/** One movement; the stock is the sum of them, and none is ever changed. */
export interface StockMove extends Movement {
  id: string
  projectId: string
  containerId: string
  requestId: string
  note: string
  at: string
  /** The day it happened (YYYY-MM-DD), when the person gave one. */
  on?: string
}

export interface Work extends WorkFacts {
  id: string
  projectId: string
  title: string
  itemId: string
  revisionId: string
  unit: Unit
  history: { at: string; measures: string; reviewer: string }[]
  createdAt: string
  updatedAt: string
}

interface ReportBase {
  id: string
  projectId: string
  title: string
  createdAt: string
  updatedAt: string
}

/** A customer's content survey. What was sent out is kept as it was. */
export interface Survey extends ReportBase {
  kind: 'survey'
  customer: string
  dueOn: string
  revisionIds: string[]
  /** CAS numbers, as typed or taken from a customer list. */
  substances: string
  columns: SurveyColumn[]
  /** Materials whose names, and everything under them, stay inside. */
  hidden: string[]
  issued: { at: string; csv: string }[]
}

export interface PrtrRecord extends ReportBase {
  kind: 'prtr'
  site: string
  year: number
  rows: PrtrRow[]
}

export type Report = Survey | PrtrRecord

export function createDb(name: string): StudioDb {
  const db = new Dexie(name) as StudioDb
  // A new table or index needs a new version() here and a place in the backup format.
  db.version(1).stores({ projects: 'id, name, updatedAt', settings: 'key', attachments: 'id, projectId' })
  db.version(2).stores({ substances: 'id, projectId, &[projectId+cas]' })
  db.version(3).stores({
    suppliers: 'id, projectId, &[projectId+code]',
    items: 'id, projectId, &[projectId+code]',
    revisions: 'id, projectId, itemId, &[itemId+number]',
  })
  db.version(4).stores({
    scenarios: 'id, projectId, &[itemId+slot]',
    ghsDatasets: 'id, projectId, &[projectId+datasetId]',
    reviews: 'id, projectId, &[projectId+substanceId]',
    inputs: 'itemId, projectId',
  })
  db.version(5).stores({ sds: 'id, projectId', sdsRevisions: 'id, projectId, sdsId, productRevisionId' })
  db.version(6).stores({ fieldDefs: 'id, projectId' })
  db.version(7).stores({ received: 'id, projectId, attachmentId' })
  db.version(8).stores({
    customMasters: 'id, projectId, &[projectId+name]',
    customRecords: 'id, projectId, masterId, &[masterId+code]',
    itemLinks: '[itemId+masterId], itemId, projectId',
  })
  db.version(9).stores({ labels: 'id, projectId, sdsRevisionId', labelTemplates: 'id, projectId' })
  db.version(10).stores({ regDatasets: 'id, projectId', assessments: 'id, projectId', customerLists: 'id, projectId' })
  db.version(11).stores({ tradeReviews: 'id, projectId' })
  db.version(12).stores({
    locations: 'id, projectId, &[projectId+site+name]',
    containers: 'id, projectId, itemId, &[projectId+code]',
    stockMoves: 'id, projectId, containerId',
    works: 'id, projectId, itemId',
  })
  db.version(13).stores({ reports: 'id, projectId' })
  db.version(14).stores({ phrases: 'id, projectId' })
  // A newer build in another tab upgrades the database: this one can no longer write.
  db.on('versionchange', markStale)
  return db
}

/** Real and sample data live in separate databases and use separate ID prefixes. */
export const databases: Record<Workspace, StudioDb> = {
  real: createDb('chemilva-studio'),
  demo: createDb('chemilva-studio-demo'),
}

export function newId(kind: 'prj' | 'att' | 'sub' | 'sup' | 'itm' | 'rev' | 'scn' | 'ghs' | 'rvw' | 'sds' | 'sdv' | 'fld' | 'rcv' | 'mst' | 'mrc' | 'lbl' | 'tpl' | 'rds' | 'asm' | 'cst' | 'trv' | 'loc' | 'cnt' | 'mov' | 'wrk' | 'rep' | 'phr', workspace: Workspace = 'real'): string {
  return `${workspace === 'demo' ? 'demo_' : ''}${kind}_${crypto.randomUUID()}`
}
