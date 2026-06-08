import { useEffect, useMemo } from 'react'
import { useI18n } from '../i18n'
import { buildMarketingLandingContent } from './MarketingLanding.content'
import {
  BotsSection,
  ComparisonSection,
  EngineSection,
  HeroSection,
  LandingFooter,
  LandingNav,
  PainPointsSection,
  PlansSection,
  ProductSection,
  ReportsSection,
  StartSection,
  WorkflowSection,
} from './MarketingLanding.sections'
import './MarketingLanding.css'

type MarketingLandingProps = {
  isAuthenticated: boolean
  onOpenWorkspace: () => void
  onSignIn: () => void
}

function MarketingLanding({ isAuthenticated, onOpenWorkspace, onSignIn }: MarketingLandingProps) {
  const { language, languages, setLanguage, t } = useI18n()
  const content = useMemo(() => buildMarketingLandingContent(t), [t])
  const heroTitle = t('landing.hero.title')
  const heroTitleLines = useMemo(() => splitHeroTitle(heroTitle), [heroTitle])
  const authActionLabel = isAuthenticated ? t('landing.nav.workspace') : t('landing.nav.signIn')
  const handleAuthAction = isAuthenticated ? onOpenWorkspace : onSignIn

  useEffect(() => {
    if (!window.location.hash) return
    const section = document.getElementById(window.location.hash.slice(1))
    window.requestAnimationFrame(() => section?.scrollIntoView({ block: 'start' }))
  }, [])

  return (
    <main className="marketing-shell">
      <LandingNav
        authActionLabel={authActionLabel}
        language={language}
        languages={languages}
        navLinks={content.navLinks}
        onAuthAction={handleAuthAction}
        onLanguageChange={setLanguage}
      />
      <HeroSection
        demoProgress={content.demoProgress}
        heroTitle={heroTitle}
        heroTitleLines={heroTitleLines}
      />
      <PainPointsSection painPoints={content.painPoints} />
      <WorkflowSection
        workflowOutcomes={content.workflowOutcomes}
        workflowSteps={content.workflowSteps}
      />
      <ProductSection
        productEvidenceRows={content.productEvidenceRows}
        productPillars={content.productPillars}
        validationPreview={content.validationPreview}
      />
      <EngineSection architectureSteps={content.architectureSteps} />
      <BotsSection botOpsPreview={content.botOpsPreview} botSignals={content.botSignals} />
      <ReportsSection
        reportSamples={content.reportSamples}
        reportSignals={content.reportSignals}
        reportSourceRows={content.reportSourceRows}
      />
      <ComparisonSection
        comparisonProofRows={content.comparisonProofRows}
        comparisonRows={content.comparisonRows}
      />
      <PlansSection plans={content.plans} pricingBenchmarks={content.pricingBenchmarks} />
      <StartSection
        demoFlowSteps={content.demoFlowSteps}
        faqs={content.faqs}
        onAuthAction={handleAuthAction}
      />
      <LandingFooter />
    </main>
  )
}

function splitHeroTitle(title: string) {
  const words = title.trim().split(/\s+/)
  if (words.length < 8) return [title]
  return [
    words.slice(0, 2).join(' '),
    words.slice(2, 4).join(' '),
    words.slice(4, 7).join(' '),
    words.slice(7).join(' '),
  ]
}

export default MarketingLanding
