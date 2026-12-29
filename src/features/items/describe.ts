import { nameOf } from '@/lib/names'
import type { TFunction } from 'i18next'
import type { Component } from '@/lib/composition/model'
import type { Formulations } from './useFormulations'

export function componentName(component: Component, data: Formulations, t: TFunction): string {
  if (component.kind === 'substance') {
    const substance = data.substances.get(component.substanceId)
    return substance ? `${nameOf(substance)} (${substance.cas})` : t('formulation.missing')
  }
  if (component.kind === 'material') {
    const revision = data.revisions.get(component.revisionId)
    const item = revision && data.items.get(revision.itemId)
    return item ? `${item.code} v${revision.number} ${nameOf(item)}` : t('formulation.missing')
  }
  if (component.kind === 'undisclosed') return component.name || t('formulation.undisclosed')
  return t('formulation.noComponent')
}
