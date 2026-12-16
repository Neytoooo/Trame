import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Linking,
} from 'react-native'
import { colors, fonts } from '../theme/colors'
import { CreatedDevisSummary } from '../types/devis'
import { getKotaApiUrl } from '../config/env'
import { supabase } from '../config/supabase'
import { getAuthHeaders } from '../services/authService'
import {
  FileText,
  ExternalLink,
  User,
  Sparkles,
  RefreshCw,
} from 'lucide-react-native'

interface DevisHistoryScreenProps {
  companyId?: string
  onCreateNew?: () => void
}

export default function DevisHistoryScreen({
  companyId,
  onCreateNew,
}: DevisHistoryScreenProps) {
  const [devisList, setDevisList] = useState<CreatedDevisSummary[]>([])
  const [loading, setLoading] = useState(false)

  const fetchDevis = async () => {
    setLoading(true)
    const [kotaApiUrl, headers] = await Promise.all([
      getKotaApiUrl(),
      getAuthHeaders(),
    ])

    try {
      const res = await fetch(`${kotaApiUrl}/api/mobile/devis`, { headers })
      if (res.ok) {
        const data = await res.json()
        if (data.success && Array.isArray(data.devis)) {
          setDevisList(data.devis)
          setLoading(false)
          return
        }
      }
    } catch {}

    // Bascule directe sur Supabase filtrée par company_id
    try {
      let query = supabase
        .from('devis')
        .select(`
          id,
          reference,
          name,
          total_ht,
          status,
          created_at,
          chantiers ( name, clients ( name ) )
        `)
        .order('created_at', { ascending: false })
        .limit(20)

      if (companyId) {
        query = query.eq('company_id', companyId)
      }

      const { data } = await query

      if (data) {
        const formatted: CreatedDevisSummary[] = data.map((d: any) => ({
          id: d.id,
          reference: d.reference || d.id.slice(0, 8),
          projectName: d.chantiers?.name || d.name || 'Projet',
          clientName: d.chantiers?.clients?.name || 'Client',
          totalHT: Number(d.total_ht) || 0,
          itemsCount: 0,
          webEditUrl: `/dashboard/devis/${d.id}/edit`,
          status: d.status || 'brouillon',
          created_at: d.created_at,
        }))
        setDevisList(formatted)
      }
    } catch {}

    setLoading(false)
  }

  useEffect(() => {
    fetchDevis()
  }, [companyId])

  const openWebDevis = async (urlSuffix: string) => {
    const kotaApiUrl = await getKotaApiUrl()
    Linking.openURL(`${kotaApiUrl}${urlSuffix}`)
  }

  const getStatusStyle = (raw?: string) => {
    const s = (raw || 'brouillon').toLowerCase()
    if (s === 'signe' || s === 'accepte' || s === 'valide') {
      return { label: 'Signé', color: colors.success, bg: 'rgba(16, 185, 129, 0.14)' }
    }
    if (s === 'envoye' || s === 'en_attente') {
      return { label: 'Envoyé', color: colors.cyan, bg: 'rgba(56, 189, 248, 0.14)' }
    }
    if (s === 'refuse') {
      return { label: 'Refusé', color: colors.danger, bg: 'rgba(239, 68, 68, 0.14)' }
    }
    return { label: 'Brouillon', color: colors.gold, bg: 'rgba(246, 235, 215, 0.12)' }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={fetchDevis}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
    >
      <View style={styles.topBar}>
        <Text style={styles.countText}>
          {devisList.length} devis synchronisé{devisList.length > 1 ? 's' : ''}
        </Text>
        <TouchableOpacity
          style={styles.refreshPill}
          onPress={fetchDevis}
          disabled={loading}
          activeOpacity={0.75}
        >
          <RefreshCw size={12} color={colors.textSecondary} />
          <Text style={styles.refreshText}>Actualiser</Text>
        </TouchableOpacity>
      </View>

      {devisList.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconCircle}>
            <FileText size={28} color={colors.gold} />
          </View>
          <Text style={styles.emptyTitle}>Aucun devis pour le moment</Text>
          <Text style={styles.emptySub}>
            Photographiez vos notes ou métrés depuis l’onglet Devis IA pour générer un devis complet instantanément.
          </Text>
          {onCreateNew && (
            <TouchableOpacity
              style={styles.emptyCta}
              onPress={onCreateNew}
              activeOpacity={0.85}
            >
              <Sparkles size={15} color={colors.white} />
              <Text style={styles.emptyCtaText}>Créer un Devis Photo IA</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        devisList.map((item) => {
          const st = getStatusStyle(item.status)
          return (
            <View key={item.id} style={styles.devisCard}>
              <View style={styles.cardTop}>
                <View style={styles.refBadge}>
                  <Text style={styles.refText} numberOfLines={1}>
                    {item.reference}
                  </Text>
                </View>

                <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                  <Text style={[styles.statusBadgeText, { color: st.color }]}>
                    {st.label}
                  </Text>
                </View>
              </View>

              <Text style={styles.projectTitle} numberOfLines={2}>
                {item.projectName}
              </Text>

              <View style={styles.metaRow}>
                <User size={13} color={colors.textMuted} />
                <Text style={styles.clientName} numberOfLines={1}>
                  {item.clientName}
                </Text>
              </View>

              <View style={styles.cardBottom}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.totalLabel}>Montant HT</Text>
                  <Text style={styles.totalValue}>
                    {Number(item.totalHT || 0).toLocaleString('fr-FR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    €
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.openBtn}
                  onPress={() =>
                    openWebDevis(item.webEditUrl || `/dashboard/devis/${item.id}/edit`)
                  }
                  activeOpacity={0.75}
                >
                  <Text style={styles.openBtnText}>Ouvrir</Text>
                  <ExternalLink size={13} color={colors.white} />
                </TouchableOpacity>
              </View>
            </View>
          )
        })
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: 18,
    paddingBottom: 36,
    gap: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  countText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  refreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  refreshText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 44,
    paddingHorizontal: 24,
    marginTop: 8,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 16,
    textAlign: 'center',
  },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 19,
  },
  emptyCta: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 13,
  },
  emptyCtaText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  devisCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  refBadge: {
    backgroundColor: colors.surfaceElevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    flexShrink: 1,
  },
  refText: {
    color: colors.gold,
    fontFamily: fonts.mono,
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    flexShrink: 0,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  projectTitle: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21,
    marginBottom: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 14,
  },
  clientName: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
  },
  totalLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  totalValue: {
    color: colors.white,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
  },
  openBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
    flexShrink: 0,
  },
  openBtnText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
})
