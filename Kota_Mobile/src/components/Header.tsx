import React from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Image,
} from 'react-native'
import { colors, fonts } from '../theme/colors'
import { Wifi, WifiOff } from 'lucide-react-native'
import type { ConnectionStatus } from '../config/env'

const kotaSymbol = require('../../assets/kota-symbol.png')

interface HeaderProps {
  title: string
  subtitle?: string
  companyName?: string
  connectionStatus?: ConnectionStatus
  isOffline?: boolean
  onRefresh?: () => void
}

export default function Header({
  title,
  subtitle,
  companyName,
  connectionStatus,
  isOffline = false,
  onRefresh,
}: HeaderProps) {
  const status: ConnectionStatus = connectionStatus || (isOffline ? 'offline' : 'connected')
  const isConnecting = status === 'connecting'
  const isOnline = status === 'connected'

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        {/* Lockup officiel KOTA (Emblème réel + Police Serif KOTA) */}
        <View style={styles.brandPill}>
          <View style={styles.emblemCircle}>
            <Image source={kotaSymbol} style={styles.emblemImage} resizeMode="contain" />
          </View>
          <View style={styles.brandTextWrap}>
            <Text style={styles.brandTitle} numberOfLines={1}>
              KOTA
            </Text>
            <Text style={styles.brandSub} numberOfLines={1}>
              {companyName ? companyName.toUpperCase() : 'TECH & DESIGN'}
            </Text>
          </View>
        </View>

        {/* Pastille discrète de synchronisation */}
        <TouchableOpacity
          style={[
            styles.syncBadge,
            isOnline
              ? styles.syncBadgeOnline
              : isConnecting
                ? styles.syncBadgeConnecting
                : styles.syncBadgeOffline,
          ]}
          onPress={onRefresh}
          activeOpacity={0.75}
        >
          {isConnecting ? (
            <ActivityIndicator size={11} color={colors.cyan} />
          ) : isOnline ? (
            <Wifi size={12} color={colors.success} />
          ) : (
            <WifiOff size={12} color={colors.warning} />
          )}
          <Text
            numberOfLines={1}
            style={[
              styles.syncText,
              {
                color: isOnline
                  ? colors.success
                  : isConnecting
                    ? colors.cyan
                    : colors.warning,
              },
            ]}
          >
            {isOnline ? 'Connecté' : isConnecting ? 'Synchro…' : 'Hors-ligne'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Titre de l'écran actif */}
      <View style={styles.titleBlock}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.background,
    paddingTop: 10,
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    borderRadius: 999,
    paddingVertical: 5,
    paddingLeft: 6,
    paddingRight: 14,
    flexShrink: 1,
    minWidth: 0,
  },
  emblemCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#0A0E17',
    borderWidth: 1,
    borderColor: 'rgba(246, 235, 215, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  emblemImage: {
    width: 21,
    height: 21,
  },
  brandTextWrap: {
    flexShrink: 1,
    minWidth: 0,
  },
  brandTitle: {
    color: colors.gold,
    fontFamily: fonts.brandSerif,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 3,
    lineHeight: 17,
  },
  brandSub: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 1.2,
    marginTop: 1,
  },
  syncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  syncBadgeOnline: {
    backgroundColor: 'rgba(16, 185, 129, 0.10)',
    borderColor: 'rgba(16, 185, 129, 0.28)',
  },
  syncBadgeConnecting: {
    backgroundColor: 'rgba(56, 189, 248, 0.10)',
    borderColor: 'rgba(56, 189, 248, 0.28)',
  },
  syncBadgeOffline: {
    backgroundColor: 'rgba(245, 158, 11, 0.10)',
    borderColor: 'rgba(245, 158, 11, 0.28)',
  },
  syncText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  titleBlock: {
    gap: 3,
  },
  title: {
    color: colors.white,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
})
