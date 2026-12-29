import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Formulations } from '@/features/items/useFormulations'

/** "P-1 Thinner v2" */
export const versionName = (data: Formulations, revisionId: string) => {
  const revision = data.revisions.get(revisionId)
  const item = revision && data.items.get(revision.itemId)
  return item ? `${item.code} ${item.name} v${revision.number}` : ''
}

export const itemName = (data: Formulations, itemId: string) => {
  const item = data.items.get(itemId)
  return item ? `${item.code} ${item.name}` : ''
}

/** The CAS numbers written in a text, each once. */
export const casIn = (text: string) => [...new Set(text.normalize('NFKC').replace(/[\u2010-\u2015\u2212\u30fc]/g, '-').match(/(?<![\d-])\d{2,7}-\d{2}-\d(?![\d-])/g) ?? [])]

export function Checks({ legend, options, chosen, onChange }: { legend: string; options: (readonly [string, string])[]; chosen: string[]; onChange: (next: string[]) => void }) {
  return (
    <fieldset className="grid gap-1">
      <legend className="mb-1 font-medium">{legend}</legend>
      {options.map(([value, label]) => (
        <Label key={value} className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={chosen.includes(value)}
            onCheckedChange={(on) => onChange(on === true ? [...chosen, value] : chosen.filter((v) => v !== value))}
          />
          <span className="break-all">{label}</span>
        </Label>
      ))}
    </fieldset>
  )
}

export function Grid({ label, head, rows }: { label: string; head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="min-w-0 rounded-lg border">
      <Table aria-label={label}>
        <TableHeader>
          <TableRow>
            {head.map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {row.map((cell, j) => (
                <TableCell key={j} className="whitespace-normal">
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
