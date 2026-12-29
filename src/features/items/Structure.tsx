import { nameOf } from '@/lib/names'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { formatAmount, paths, tree, type Line, type TreeNode } from '@/lib/composition/model'
import type { Revision } from '@/lib/db/db'
import { componentName } from './describe'
import type { Formulations } from './useFormulations'

/** The tree and the routes to each substance, with every amount as entered. */
export function Structure({ revision, data }: { revision: Revision; data: Formulations }) {
  const { t } = useTranslation()
  const nodes = tree(revision.lines, data.revisions)
  const amount = (line: Line) =>
    `${formatAmount(line, t('formulation.undisclosed'), t('formulation.blank'))} (${t(`formulation.${line.basis}`)})`

  const render = (list: TreeNode[]) => (
    <ul className="grid gap-1 border-l pl-4">
      {list.map(({ line, children }) => (
        <li key={line.id} className="break-words">
          {componentName(line.component, data, t)}: <span className="tabular-nums">{amount(line)}</span>
          {children.length > 0 && render(children)}
        </li>
      ))}
    </ul>
  )

  const routes = [...paths(nodes)]
  return (
    <div className="grid min-w-0 gap-4 text-sm lg:grid-cols-2">
      <section className="grid content-start gap-2">
        <h3 className="font-medium">{t('formulation.tree')}</h3>
        {render(nodes)}
      </section>
      <section className="grid content-start gap-2" data-testid="by-substance">
        <h3 className="font-medium">{t('formulation.bySubstance')}</h3>
        <Alert>
          <AlertDescription>{t('formulation.totalsUnavailable')}</AlertDescription>
        </Alert>
        <ul className="grid gap-2">
          {routes.map(([key, found]) => {
            const substance = data.substances.get(key)
            return (
              <li key={key}>
                <details>
                  <summary className="cursor-pointer">
                    {substance ? `${nameOf(substance)} (${substance.cas})` : t('formulation.unknownPart')} ·{' '}
                    {t('formulation.routes', { count: found.length })}
                  </summary>
                  <ol className="mt-1 grid gap-1 pl-5">
                    {found.map((route) => (
                      <li key={route.map((l) => l.id).join('/')} className="list-decimal break-words">
                        {route.map((line) => `${componentName(line.component, data, t)} ${amount(line)}`).join(' → ')}
                      </li>
                    ))}
                  </ol>
                </details>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
