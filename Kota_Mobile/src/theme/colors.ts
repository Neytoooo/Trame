import { Platform } from 'react-native'

export const colors = {
  // Architectural Obsidian KOTA Palette (matches KOTA Web)
  background: '#070B12',
  surface: '#0F1623',
  surfaceElevated: '#151E30',
  surfaceLight: '#19243A',
  surfaceHighlight: 'rgba(255, 255, 255, 0.04)',

  border: 'rgba(255, 255, 255, 0.08)',
  borderLight: 'rgba(255, 255, 255, 0.14)',
  borderAccent: 'rgba(99, 102, 241, 0.38)',

  // Signature KOTA Accents (Indigo-Violet + Warm Champagne Gold)
  primary: '#6366F1',
  primaryDeep: '#4F46E5',
  primaryHover: '#7C3AED',
  primaryGlow: 'rgba(99, 102, 241, 0.22)',
  gold: '#F6EBD7',
  goldMuted: '#D5C6AC',
  goldBorder: 'rgba(246, 235, 215, 0.22)',

  secondary: '#3B82F6',
  cyan: '#38BDF8',

  success: '#10B981',
  successGlow: 'rgba(16, 185, 129, 0.14)',

  warning: '#F59E0B',
  warningGlow: 'rgba(245, 158, 11, 0.14)',

  danger: '#EF4444',
  dangerGlow: 'rgba(239, 68, 68, 0.16)',

  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textDim: '#475569',

  white: '#FFFFFF',
  black: '#000000',

  // Status Colors for Interventions
  statusPlanifie: '#38BDF8',
  statusEnCours: '#F59E0B',
  statusTermine: '#10B981',
}

/**
 * Typographie officielle KOTA (identique à KOTA Web : Serif éditoriale pour KOTA, Mono pour les sous-titres/références)
 */
export const fonts = {
  brandSerif: Platform.select({
    ios: 'Georgia',
    android: 'serif',
    default: 'Georgia, serif',
  }),
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
  sans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'System',
  }),
}
