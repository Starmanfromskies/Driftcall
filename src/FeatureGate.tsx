import { createContext, useContext, type ReactNode } from 'react'
import { LockKeyhole, Ban } from 'lucide-react'
import {
  getFeatureState,
  featureMessage,
  type FeatureKey,
  type FeatureMap,
  type FeatureState,
} from '../server/features.mjs'
import './feature-gate.css'

const FeatureContext = createContext<Partial<FeatureMap> | undefined>(undefined)

export function FeatureProvider({
  features,
  children,
}: {
  features?: Partial<FeatureMap>
  children: ReactNode
}) {
  return <FeatureContext.Provider value={features}>{children}</FeatureContext.Provider>
}

export function useFeatures() {
  return useContext(FeatureContext)
}

export function useFeature(key: FeatureKey, fallback: FeatureState = 'enabled'): FeatureState {
  return getFeatureState(useContext(FeatureContext), key, fallback)
}

export function FeatureBadge({ state, compact = false }: { state: FeatureState; compact?: boolean }) {
  if (state === 'enabled' || state === 'hidden') return null
  if (state === 'locked') {
    return (
      <span className={'fg-pill fg-locked' + (compact ? ' fg-compact' : '')} title="Locked for your role">
        <LockKeyhole size={compact ? 11 : 12} />
        {!compact && 'Locked'}
      </span>
    )
  }
  return (
    <span
      className={'fg-pill fg-disabled' + (compact ? ' fg-compact' : '')}
      title="This feature is currently unavailable."
    >
      <Ban size={compact ? 11 : 12} />
      {compact ? 'Unavailable' : 'This feature is currently unavailable.'}
    </span>
  )
}

export function FeatureNotice({ state, label }: { state: FeatureState; label?: string }) {
  if (state === 'enabled' || state === 'hidden') return null
  return (
    <div className={'fg-notice fg-' + state} role="status">
      {state === 'locked' ? <LockKeyhole size={15} /> : <Ban size={15} />}
      <span>{featureMessage(state, label)}</span>
    </div>
  )
}

export function FeatureGuard({
  feature,
  state: explicitState,
  label,
  fallback = 'enabled',
  inline = false,
  children,
}: {
  feature?: FeatureKey
  state?: FeatureState
  label?: string
  fallback?: FeatureState
  inline?: boolean
  children: ReactNode
}) {
  const ctx = useContext(FeatureContext)
  const state = explicitState ?? (feature ? getFeatureState(ctx, feature, fallback) : 'enabled')
  if (state === 'hidden') return null
  if (state === 'enabled') return <>{children}</>
  if (inline) {
    return (
      <div className={'fg-inline fg-state-' + state} title={featureMessage(state, label)}>
        <div className="fg-inert" aria-disabled="true">
          {children}
        </div>
        <FeatureBadge state={state} />
      </div>
    )
  }
  return (
    <div className={'fg-block fg-state-' + state}>
      <div className="fg-inert" aria-disabled="true">
        {children}
      </div>
      <div className="fg-overlay" role="status">
        {state === 'locked' ? <LockKeyhole size={16} /> : <Ban size={16} />}
        <span>
          {state === 'disabled' ? 'This feature is currently unavailable.' : featureMessage(state, label)}
        </span>
      </div>
    </div>
  )
}

export function optionLabel(label: string, state: FeatureState) {
  if (state === 'locked') return '🔒 ' + label
  if (state === 'disabled') return label + ' (Currently unavailable)'
  return label
}
