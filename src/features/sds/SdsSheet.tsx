import '@fontsource-variable/noto-sans-jp'
import '@fontsource-variable/noto-sans-sc'
import type { TFunction } from 'i18next'
import i18n from '@/i18n'
import { formatConcentration, type SdsDocument, type SdsSection } from '@/lib/sds/model'
import './sheet.css'

interface Props {
  document: SdsDocument
  status: 'draft' | 'issued'
  logo: string
  reason: string
}

/** The one layout used for both the preview and printing. Its language is the document's. */
export function SdsSheet({ document: d, status, logo, reason }: Props) {
  const language = d.language === 'ja' || d.language === 'zh-CN' ? d.language : 'en'
  const t = i18n.getFixedT(language)
  return (
    <article className="sds-sheet" lang={language} data-testid="sds-sheet">
      {status === 'draft' && (
        <p className="sds-watermark" aria-hidden>
          {t('sdsDoc.draft')}
        </p>
      )}
      <header className="sds-head">
        {logo && <img src={logo} alt="" />}
        <div>
          <h1>{t('sdsDoc.title')}</h1>
          <p>{d.product.name}</p>
          <p>
            {t('sdsDoc.revisionLine', { revision: d.revision, date: d.issued_on })}
            {d.supersedes && ` · ${t('sdsDoc.supersedes', { date: d.supersedes })}`}
            {status === 'draft' && ` · ${t('sdsDoc.draft')}`}
          </p>
          {reason && <p>{t('sdsDoc.reason', { reason })}</p>}
        </div>
      </header>
      {d.sections.map((section) => (
        <Section key={section.number} d={d} section={section} t={t} />
      ))}
      {Object.keys(d.sources).length > 0 && (
        <section>
          <h2>{t('sdsDoc.sources')}</h2>
          <ul>
            {Object.entries(d.sources).map(([id, s]) => (
              <li key={id}>
                [{id}] {s.publisher}, {s.title} ({s.retrieved_on}) {s.url}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  )
}

function Section({ d, section, t }: { d: SdsDocument; section: SdsSection; t: TFunction }) {
  const { number, state, text, references } = section
  const properties = d.properties.filter((p) => p.section === number)
  const rows: [string, string][] =
    number === 1
      ? [
          [t('sdsDoc.productName'), d.product.name],
          [t('sdsDoc.productCode'), d.product.id],
          [t('sdsDoc.cas'), d.product.cas ?? ''],
          [t('sdsDoc.uses'), d.product.recommended_uses],
          [t('sdsDoc.supplierName'), d.supplier.name],
          [t('sdsDoc.address'), d.supplier.address],
          [t('sdsDoc.contact'), d.supplier.contact],
          [t('sdsDoc.emergency'), d.supplier.emergency_contact],
        ]
      : []
  return (
    <section>
      <h2>
        {number}. {t(`sdsDoc.section${number}` as 'sdsDoc.section1')}
      </h2>
      {rows.length > 0 && (
        <dl>
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      )}
      {state !== 'reported' && text.trim() && <p className="sds-state">{t(`sdsDoc.${state}`)}</p>}
      <p className="sds-text">{text.trim() || t('sdsDoc.notEntered')}</p>
      {number === 3 && d.composition.components.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>{t('sdsDoc.component')}</th>
              <th>{t('sdsDoc.cas')}</th>
              <th>{t('sdsDoc.concentration')}</th>
              <th>{t('sdsDoc.basis')}</th>
            </tr>
          </thead>
          <tbody>
            {d.composition.components.map((c) => (
              <tr key={c.id}>
                <td>
                  {c.name}
                  {c.identity_note && <small> ({c.identity_note})</small>}
                </td>
                <td>{c.cas ?? '—'}</td>
                <td className="sds-number">{formatConcentration(c.concentration)}</td>
                <td>{t(`sdsDoc.${c.concentration.basis}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {number === 3 && <p>{t(d.composition.complete ? 'sdsDoc.complete' : 'sdsDoc.incomplete')}</p>}
      {properties.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>{t('sdsDoc.property')}</th>
              <th>{t('sdsDoc.value')}</th>
              <th>{t('sdsDoc.conditions')}</th>
              <th>{t('sdsDoc.method')}</th>
            </tr>
          </thead>
          <tbody>
            {properties.map((p, i) => (
              <tr key={i}>
                <td>{p.name}</td>
                <td>{p.value ? `${p.value} ${p.unit ?? ''}` : t('sdsDoc.not_available')}</td>
                <td>{p.conditions}</td>
                <td>{p.method}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {references.length > 0 && <p className="sds-refs">{references.map((r) => `[${r.source_id}] ${r.locator}`).join(' / ')}</p>}
    </section>
  )
}
