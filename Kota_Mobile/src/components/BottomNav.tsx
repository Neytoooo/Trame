import React from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors } from '../theme/colors'
import {
  Calendar,
  Camera,
  FileText,
  Settings,
  Sparkles,
  FolderArchive,
} from 'lucide-react-native'

export type TabType = 'planning' | 'depot' | 'photo' | 'history' | 'settings'

interface BottomNavProps {
  currentTab: TabType
  onTabChange: (tab: TabType) => void
}

export default function BottomNav({ currentTab, onTabChange }: BottomNavProps) {
  const insets = useSafeAreaInsets()
  const bottomPad = Math.max(insets.bottom, Platform.OS === 'ios' ? 18 : 10)

  const renderTab = (
    tab: TabType,
    label: string,
    Icon: React.ComponentType<{ size?: number; color?: string }>
  ) => {
    const active = currentTab === tab
    return (
      <TouchableOpacity
        key={tab}
        style={styles.tabItem}
        onPress={() => onTabChange(tab)}
        activeOpacity={0.75}
      >
        <View style={[styles.iconPill, active && styles.iconPillActive]}>
          <Icon size={19} color={active ? colors.white : colors.textMuted} />
        </View>
        <Text
          numberOfLines={1}
          style={[styles.tabText, active && styles.tabTextActive]}
        >
          {label}
        </Text>
      </TouchableOpacity>
    )
  }

  const isHeroActive = currentTab === 'photo'

  return (
    <View style={[styles.container, { paddingBottom: bottomPad }]}>
      {renderTab('planning', 'Planning', Calendar)}
      {renderTab('depot', 'Dépôt', FolderArchive)}

      {/* Action centrale : Devis Photo IA */}
      <TouchableOpacity
        style={styles.heroWrapper}
        onPress={() => onTabChange('photo')}
        activeOpacity={0.85}
      >
        <View style={[styles.heroButton, isHeroActive && styles.heroButtonActive]}>
          <Camera size={21} color={colors.white} />
          <View style={styles.heroSpark}>
            <Sparkles size={9} color={colors.primaryDeep} />
          </View>
        </View>
        <Text
          numberOfLines={1}
          style={[styles.tabText, styles.heroLabel, isHeroActive && styles.heroLabelActive]}
        >
          Devis IA
        </Text>
      </TouchableOpacity>

      {renderTab('history', 'Devis', FileText)}
      {renderTab('settings', 'Réglages', Settings)}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 8,
    paddingTop: 8,
    justifyContent: 'space-around',
    alignItems: 'flex-end',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  iconPill: {
    width: 42,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: 'rgba(99, 102, 241, 0.22)',
  },
  tabText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
    marginTop: 3,
  },
  tabTextActive: {
    color: colors.white,
    fontWeight: '700',
  },
  heroWrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -18,
  },
  heroButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.surface,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 8,
  },
  heroButtonActive: {
    backgroundColor: colors.primaryHover,
    transform: [{ scale: 1.04 }],
  },
  heroSpark: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLabel: {
    marginTop: 4,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  heroLabelActive: {
    color: colors.gold,
  },
})
