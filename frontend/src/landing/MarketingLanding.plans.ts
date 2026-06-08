import type { Translate } from './MarketingLanding.contentTypes'

export const buildPlans = (t: Translate) => [
  {
    name: t('landing.plan.starter.name'),
    price: '$49',
    cadence: t('landing.plan.cadence'),
    fit: t('landing.plan.starter.fit'),
    features: [
      t('landing.plan.starter.feature.scan'),
      t('landing.plan.starter.feature.maps'),
      t('landing.plan.starter.feature.bot'),
      t('landing.plan.starter.feature.summary'),
    ],
  },
  {
    name: t('landing.plan.pro.name'),
    price: '$129',
    cadence: t('landing.plan.cadence'),
    fit: t('landing.plan.pro.fit'),
    features: [
      t('landing.plan.pro.feature.scans'),
      t('landing.plan.pro.feature.verify'),
      t('landing.plan.pro.feature.regimes'),
      t('landing.plan.pro.feature.bots'),
    ],
  },
  {
    name: t('landing.plan.team.name'),
    price: '$399',
    cadence: t('landing.plan.cadence'),
    fit: t('landing.plan.team.fit'),
    features: [
      t('landing.plan.team.feature.workspaces'),
      t('landing.plan.team.feature.libraries'),
      t('landing.plan.team.feature.reports'),
      t('landing.plan.team.feature.bots'),
    ],
  },
  {
    name: t('landing.plan.private.name'),
    price: t('landing.plan.private.price'),
    cadence: t('landing.plan.cadence'),
    fit: t('landing.plan.private.fit'),
    features: [
      t('landing.plan.private.feature.compute'),
      t('landing.plan.private.feature.hosts'),
      t('landing.plan.private.feature.integrations'),
      t('landing.plan.private.feature.support'),
    ],
  },
]
