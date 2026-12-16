import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Alert,
} from 'react-native'
import { colors, fonts } from '../theme/colors'
import {
  ensureAutoConnection,
  getConnectionState,
  subscribeConnectionState,
  type ConnectionState,
} from '../config/env'
import {
  formatRoleLabel,
  type MobileUserProfile,
} from '../services/authService'
import {
  Wifi,
  WifiOff,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  FolderArchive,
  Calendar,
  Building2,
  LogOut,
  LogIn,
} from 'lucide-react-native'

const kotaSymbol = require('../../assets/kota-symbol.png')

interface SettingsScreenProps {
  userProfile: MobileUserProfile | null
  onSignOut: () => Promise<void> | void
  onRequestLogin?: () => void
}

export default function SettingsScreen({
  userProfile,
  onSignOut,
  onRequestLogin,
}: SettingsScreenProps) {
  const [connState, setConnState] = useState<ConnectionState>(getConnectionState())
  const [isReconnecting, setIsReconnecting] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  useEffect(() => {
    const unsubscribe = subscribeConnectionState(setConnState)
    ensureAutoConnection(false)
    return unsubscribe
  }, [])

  const handleReconnect = async () => {
    setIsReconnecting(true)
    try {
      await ensureAutoConnection(true)
    } finally {
      setIsReconnecting(false)
    }
  }

  const confirmLogout = () => {
    if (!userProfile) return
    Alert.alert(
      'Se déconnecter',
      `Voulez-vous vous déconnecter du compte ${userProfile.email} ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Déconnexion',
          style: 'destructive',
          onPress: async () => {
            setIsLoggingOut(true)
            try {
              await onSignOut()
            } finally {
              setIsLoggingOut(false)
            }
          },
        },
      ]
    )
  }

  const isConnected = connState.status === 'connected'
  const isConnecting = connState.status === 'connecting' || isReconnecting

  const lastCheckedLabel = connState.lastCheckedAt
    ? new Date(connState.lastCheckedAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null

  const initials = (userProfile?.fullName || userProfile?.email || 'K')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* CARTE COMPTE & ENTREPRISE ACTIVE */}
      {userProfile ? (
        <View style={styles.accountCard}>
          <View style={styles.accountTop}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{initials || 'K'}</Text>
            </View>
            <View style={styles.accountInfo}>
              <Text style={styles.accountName} numberOfLines={1}>
                {userProfile.fullName}
              </Text>
              <Text style={styles.accountEmail} numberOfLines={1}>
                {userProfile.email}
              </Text>
              <View style={styles.rolePill}>
                <Text style={styles.rolePillText}>
                  {formatRoleLabel(userProfile.role)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.companyRow}>
            <Building2 size={15} color={colors.gold} style={{ flexShrink: 0 }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.companyLabel}>Entreprise synchronisée</Text>
              <Text style={styles.companyValue} numberOfLines={1}>
                {userProfile.companyName}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.logoutBtn, isLoggingOut && styles.btnDisabled]}
            onPress={confirmLogout}
            disabled={isLoggingOut}
            activeOpacity={0.8}
          >
            {isLoggingOut ? (
              <ActivityIndicator size="small" color={colors.danger} />
            ) : (
              <>
                <LogOut size={15} color="#FCA5A5" />
                <Text style={styles.logoutBtnText}>Se déconnecter</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.accountCard}>
          <View style={styles.cardHeader}>
            <View style={styles.iconCircle}>
              <Building2 size={18} color={colors.gold} />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.cardTitle}>Non connecté</Text>
              <Text style={styles.cardSub}>
                Connectez votre compte KOTA pour synchroniser vos données avec votre entreprise.
              </Text>
            </View>
          </View>

          {onRequestLogin && (
            <TouchableOpacity
              style={styles.reconnectBtn}
              onPress={onRequestLogin}
              activeOpacity={0.8}
            >
              <LogIn size={15} color={colors.white} />
              <Text style={styles.reconnectBtnText}>Se connecter à mon compte</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* CARTE CONNEXION AUTOMATIQUE KOTA WEB */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View
            style={[
              styles.iconCircle,
              isConnected
                ? styles.iconCircleSuccess
                : isConnecting
                  ? styles.iconCircleConnecting
                  : styles.iconCircleOffline,
            ]}
          >
            {isConnecting ? (
              <ActivityIndicator size="small" color={colors.cyan} />
            ) : isConnected ? (
              <Wifi size={18} color={colors.success} />
            ) : (
              <WifiOff size={18} color={colors.warning} />
            )}
          </View>
          <View style={styles.headerText}>
            <Text style={styles.cardTitle}>Liaison KOTA Web</Text>
            <Text style={styles.cardSub}>
              Connexion automatique Wi-Fi et 5G sécurisée
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.statusBox,
            isConnected
              ? styles.statusBoxOnline
              : isConnecting
                ? styles.statusBoxConnecting
                : styles.statusBoxOffline,
          ]}
        >
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: isConnected
                  ? colors.success
                  : isConnecting
                    ? colors.cyan
                    : colors.warning,
              },
            ]}
          />
          <View style={styles.statusTextWrap}>
            <Text
              style={[
                styles.statusTitle,
                {
                  color: isConnected
                    ? colors.success
                    : isConnecting
                      ? colors.cyan
                      : colors.warning,
                },
              ]}
            >
              {isConnected
                ? connState.mode === 'wifi'
                  ? 'Connecté (Wi-Fi local)'
                  : 'Connecté (Cloud / 5G)'
                : isConnecting
                  ? 'Recherche du serveur en cours…'
                  : 'En attente de connexion'}
            </Text>
            <Text style={styles.statusDesc}>
              {isConnected
                ? `Synchronisation temps réel active${lastCheckedLabel ? ` • Vérifié à ${lastCheckedLabel}` : ''}.`
                : 'Dès que votre espace KOTA Web est joignable, la synchronisation reprend automatiquement.'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.reconnectBtn, isConnecting && styles.btnDisabled]}
          onPress={handleReconnect}
          disabled={isConnecting}
          activeOpacity={0.8}
        >
          {isConnecting ? (
            <ActivityIndicator size="small" color={colors.white} />
          ) : (
            <>
              <RefreshCw size={15} color={colors.white} />
              <Text style={styles.reconnectBtnText}>Synchroniser maintenant</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* CARTE SERVICES GÉRÉS AUTOMATIQUEMENT (Lecture seule) */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.iconCircle}>
            <ShieldCheck size={18} color={colors.gold} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.cardTitle}>Services KOTA Cloud</Text>
            <Text style={styles.cardSub}>
              Préconfigurés et sécurisés par votre administrateur
            </Text>
          </View>
        </View>

        <View style={styles.serviceList}>
          <View style={styles.serviceRow}>
            <View style={styles.serviceLeft}>
              <Sparkles size={15} color={colors.primary} />
              <Text style={styles.serviceLabel}>Analyse Devis Photo IA</Text>
            </View>
            <View style={styles.activeTag}>
              <CheckCircle2 size={12} color={colors.success} />
              <Text style={styles.activeTagText}>Actif</Text>
            </View>
          </View>

          <View style={styles.serviceRow}>
            <View style={styles.serviceLeft}>
              <FolderArchive size={15} color={colors.cyan} />
              <Text style={styles.serviceLabel}>Dépôt Photos Chantier</Text>
            </View>
            <View style={styles.activeTag}>
              <CheckCircle2 size={12} color={colors.success} />
              <Text style={styles.activeTagText}>Actif</Text>
            </View>
          </View>

          <View style={[styles.serviceRow, styles.serviceRowLast]}>
            <View style={styles.serviceLeft}>
              <Calendar size={15} color={colors.goldMuted} />
              <Text style={styles.serviceLabel}>Synchronisation Planning</Text>
            </View>
            <View style={styles.activeTag}>
              <CheckCircle2 size={12} color={colors.success} />
              <Text style={styles.activeTagText}>Actif</Text>
            </View>
          </View>
        </View>
      </View>

      {/* PIED DE PAGE IDENTITÉ KOTA */}
      <View style={styles.brandFooter}>
        <Image source={kotaSymbol} style={styles.footerLogo} resizeMode="contain" />
        <Text style={styles.footerBrand}>KOTA</Text>
        <Text style={styles.footerVersion}>• Mobile BTP v1.0.0</Text>
      </View>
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
    gap: 16,
  },
  accountCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    padding: 16,
    gap: 14,
  },
  accountTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarText: {
    color: colors.white,
    fontSize: 17,
    fontWeight: '800',
  },
  accountInfo: {
    flex: 1,
    minWidth: 0,
  },
  accountName: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '800',
  },
  accountEmail: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  rolePill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(246, 235, 215, 0.10)',
    borderWidth: 1,
    borderColor: colors.goldBorder,
  },
  rolePillText: {
    color: colors.gold,
    fontSize: 10.5,
    fontWeight: '700',
  },
  companyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
  },
  companyLabel: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  companyValue: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.30)',
    borderRadius: 13,
    paddingVertical: 12,
  },
  logoutBtnText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconCircleSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.25)',
  },
  iconCircleConnecting: {
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  iconCircleOffline: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.25)',
  },
  cardTitle: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  cardSub: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  statusBoxOnline: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderColor: 'rgba(16, 185, 129, 0.24)',
  },
  statusBoxConnecting: {
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
    borderColor: 'rgba(56, 189, 248, 0.24)',
  },
  statusBoxOffline: {
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderColor: 'rgba(245, 158, 11, 0.24)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 99,
    marginTop: 5,
    flexShrink: 0,
  },
  statusTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  statusTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  statusDesc: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
    lineHeight: 17,
  },
  reconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 13,
    paddingVertical: 13,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  reconnectBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  serviceList: {
    borderRadius: 14,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  serviceRowLast: {
    borderBottomWidth: 0,
  },
  serviceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  serviceLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  activeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    flexShrink: 0,
  },
  activeTagText: {
    color: colors.success,
    fontSize: 11,
    fontWeight: '700',
  },
  brandFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingTop: 4,
  },
  footerLogo: {
    width: 16,
    height: 16,
  },
  footerBrand: {
    color: colors.gold,
    fontFamily: fonts.brandSerif,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2.5,
  },
  footerVersion: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 11,
  },
})
