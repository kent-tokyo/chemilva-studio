import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Choice, Text } from '@/features/sds/fields'
import { addContainer, addLocation } from '@/lib/db/inventory'
import { formatQuantity, total, units, type Unit } from '@/lib/inventory/model'
import { Scan } from './Scan'
import { SdsLink } from './SdsLink'
import { today, useStock, type Stock } from './useStock'

export function InventoryPage() {
  const { t } = useTranslation()
  const { active } = useStudio()
  const stock = useStock()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState<'container' | 'location' | null>(null)
  const read = useCallback((code: string) => setQuery(code), [])
  if (!active) return <NeedProject />
  if (!stock) return <p>{t('common.loading')}</p>

  const wanted = query.trim().toLowerCase()
  const shown = stock.containers
    .filter((c) => `${c.code} ${c.lot} ${stock.productName(c.itemId, c.revisionId)}`.toLowerCase().includes(wanted))
    .sort((a, b) => a.code.localeCompare(b.code))

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.inventory')}</h1>
      <div className="grid max-w-xl gap-2">
        <Text id="stock-search" label={t('inventory.search')} value={query} onChange={setQuery} />
        <Scan onRead={read} />
      </div>
      <ul className="grid gap-2" aria-label={t('inventory.containers')}>
        {shown.length === 0 && <li className="text-muted-foreground">{t('inventory.noContainers')}</li>}
        {shown.map((c) => {
          const at = stock.stock(c.id)
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border p-3">
              <Link className="font-medium underline" to={`/inventory/${c.id}`}>
                {c.code}
              </Link>
              <span className="min-w-0 break-words">
                {stock.productName(c.itemId, c.revisionId)}
                {c.lot && ` · ${t('inventory.lot')} ${c.lot}`}
              </span>
              <span className="tabular-nums">
                {formatQuantity(total(at))} {c.unit}
              </span>
              <span className="text-muted-foreground">
                {[...at].filter(([, v]) => v > 0n).map(([id]) => stock.locationName(id)).join(', ')}
              </span>
              {c.expiresOn && (
                <Badge variant={c.expiresOn < today() ? 'destructive' : 'outline'}>
                  {t(c.expiresOn < today() ? 'inventory.expired' : 'inventory.expires', { date: c.expiresOn })}
                </Badge>
              )}
              <SdsLink stock={stock} itemId={c.itemId} revisionId={c.revisionId} />
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setAdding('container')}>{t('inventory.newContainer')}</Button>
        <Button variant="outline" onClick={() => setAdding('location')}>
          {t('inventory.newLocation')}
        </Button>
      </div>
      {adding === 'location' && <LocationForm onDone={() => setAdding(null)} />}
      {adding === 'container' && <ContainerForm stock={stock} />}
    </div>
  )
}

function LocationForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [site, setSite] = useState('')
  const [name, setName] = useState('')
  const [problem, setProblem] = useState('')
  return (
    <form
      className="grid max-w-md gap-3 rounded-lg border p-3"
      aria-label={t('inventory.newLocation')}
      onSubmit={(e) => {
        e.preventDefault()
        if (!active || !site.trim() || !name.trim()) return setProblem(t('inventory.required'))
        addLocation(workspace, active.id, site, name).then(onDone, () => setProblem(t('inventory.duplicate')))
      }}
    >
      <Text id="site" label={t('inventory.site')} value={site} onChange={setSite} />
      <Text id="location-name" label={t('inventory.location')} value={name} onChange={setName} />
      {problem && <p className="text-destructive">{problem}</p>}
      <Button type="submit" className="justify-self-start">
        {t('common.save')}
      </Button>
    </form>
  )
}

function ContainerForm({ stock }: { stock: Stock }) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [revisionId, setRevisionId] = useState('')
  const [lot, setLot] = useState('')
  const [unit, setUnit] = useState<Unit>('kg')
  const [expiresOn, setExpiresOn] = useState('')
  const [problem, setProblem] = useState('')
  // Only an issued version is a definite content of a container.
  const versions = stock.revisions.filter((r) => r.status === 'issued' && stock.items.some((i) => i.id === r.itemId))
  if (versions.length === 0) return <p>{t('inventory.needProduct')}</p>
  return (
    <form
      className="grid max-w-md gap-3 rounded-lg border p-3"
      aria-label={t('inventory.newContainer')}
      onSubmit={(e) => {
        e.preventDefault()
        const version = versions.find((r) => r.id === revisionId)
        if (!active || !code.trim() || !version) return setProblem(t('inventory.required'))
        addContainer(workspace, { projectId: active.id, code, itemId: version.itemId, revisionId, lot, unit, expiresOn }).then(
          (id) => navigate(`/inventory/${id}`),
          () => setProblem(t('inventory.duplicate')),
        )
      }}
    >
      <Text id="container-code" label={t('inventory.code')} value={code} onChange={setCode} />
      <Choice
        id="container-product"
        label={t('inventory.product')}
        value={revisionId}
        onChange={setRevisionId}
        options={versions.map((r) => [r.id, stock.productName(r.itemId, r.id)])}
      />
      <Text id="lot" label={t('inventory.lot')} value={lot} onChange={setLot} />
      <Choice id="unit" label={t('inventory.unit')} value={unit} onChange={(v) => setUnit(v as Unit)} options={units.map((u) => [u, u])} />
      <Text id="expires" type="date" label={t('inventory.expiry')} value={expiresOn} onChange={setExpiresOn} />
      {problem && <p className="text-destructive">{problem}</p>}
      <Button type="submit" className="justify-self-start">
        {t('common.save')}
      </Button>
    </form>
  )
}
