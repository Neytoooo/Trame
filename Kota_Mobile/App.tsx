import React, { useState, useEffect, useCallback } from 'react'
import {
  StyleSheet,
  View,
  Text,
  Image,
  ActivityIndicator,
  AppState,
  type AppStateStatus,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as Linking from 'expo-linking'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { colors, fonts } from './src/theme/colors'
import Header from './src/components/Header'
import BottomNav, { TabType } from './src/components/BottomNav'
import PlanningScreen from './src/screens/PlanningScreen'
import PhotoDevisScreen from './src/screens/PhotoDevisScreen'
import DepotScreen from './src/screens/DepotScreen'
import DevisHistoryScreen from './src/screens/DevisHistoryScreen'
import SettingsScreen from './src/screens/SettingsScreen'
import LoginScreen from './src/screens/LoginScreen'
import { CreatedDevisSummary } from './src/types/devis'
import {
  ensureAutoConnection,
  subscribeConnectionState,
  getConnectionState,
  type ConnectionState,
} from './src/config/env'
import { supabase } from './src/config/supabase'
import {
  restoreMobileAuthSession,
  handleInitialAuthUrlIfPresent,
  completeAuthFromCallbackUrl,
  isAuthCallbackUrl,
  signOutMobile,
  type MobileUserProfile,
} from './src/services/authService'

const kotaSymbol = require('./assets/kota-symbol.png')

export default function App() {
  const [authLoading, setAuthLoading] = useState(true)
  const [userProfile, setUserProfile] = useState<MobileUserProfile | null>(null)
  const [bypassAuth, setBypassAuth] = useState(false)
  const [currentTab, setCurrentTab] = useState<TabType>('planning')
  const [connState, setConnState] = useState<ConnectionState>(getConnectionState())
  const [, setNotificationCount] = useState(0)

  // Restauration rapide de session + gestion deep-link OAuth Google (sans jamais bloquer sur le tunnel)
  useEffect(() => {
    let mounted = true

    // Lancer la détection KOTA Web en arrière-plan sans bloquer l'affichage
    ensureAutoConnection(true).catch(() => {})

    const initAuth = async () => {
      try {
        const fromDeepLink = await handleInitialAuthUrlIfPresent()
        if (fromDeepLink && mounted) {
          setUserProfile(fromDeepLink)
          setAuthLoading(false)
          return
        }

        const profile = await restoreMobileAuthSession()
        if (mounted) {
          setUserProfile(profile)
          setAuthLoading(false)
        }
      } catch {
        if (mounted) setAuthLoading(false)
      }
    }

    initAuth()

    // Écoute globale des deep links OAuth au cas où Expo Go revient par Linking
    const linkSub = Linking.addEventListener('url', async ({ url }) => {
      if (isAuthCallbackUrl(url)) {
        const res = await completeAuthFromCallbackUrl(url)
        if (res.success && res.profile && mounted) {
          setUserProfile(res.profile)
          setAuthLoading(false)
        }
      }
    })

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && mounted) {
        setUserProfile(null)
        setCurrentTab('planning')
      }
    })

    return () => {
      mounted = false
      linkSub.remove()
      authSub.subscription.unsubscribe()
    }
  }, [])

  // Surveillance de la connexion KOTA Web
  useEffect(() => {
    const unsubscribe = subscribeConnectionState(setConnState)

    const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        ensureAutoConnection(true)
      }
    })

    return () => {
      unsubscribe()
      appStateSub.remove()
    }
  }, [])

  useEffect(() => {
    const delay = connState.status === 'connected' ? 45000 : 10000
    const timer = setInterval(() => {
      ensureAutoConnection(connState.status !== 'connected')
    }, delay)
    return () => clearInterval(timer)
  }, [connState.status])

  const handleManualReconnect = useCallback(() => {
    ensureAutoConnection(true)
  }, [])

  const handleSignOut = useCallback(async () => {
    await signOutMobile()
    setUserProfile(null)
    setBypassAuth(false)
    setCurrentTab('planning')
  }, [])

  const getHeaderMeta = () => {
    switch (currentTab) {
      case 'planning':
        return {
          title: 'Planning',
          subtitle: 'Vos interventions et rendez-vous chantier',
        }
      case 'depot':
        return {
          title: 'Dépôt Photos',
          subtitle: 'Capturez vos clichés terrain et classez-les par devis',
        }
      case 'photo':
        return {
          title: 'Devis Photo IA',
          subtitle: 'Transformez vos notes manuscrites en devis chiffré',
        }
      case 'history':
        return {
          title: 'Mes Devis',
          subtitle: 'Synchronisés en direct avec votre espace KOTA Web',
        }
      case 'settings':
        return {
          title: 'Réglages',
          subtitle: 'Compte connecté, entreprise et synchronisation',
        }
    }
  }

  const handleDevisCreated = (_devis: CreatedDevisSummary) => {
    setNotificationCount((prev) => prev + 1)
  }

  if (authLoading) {
    return (
      <SafeAreaProvider>
        <View style={styles.splash}>
          <StatusBar style="light" />
          <View style={styles.splashLogoWrap}>
            <Image source={kotaSymbol} style={styles.splashLogo} resizeMode="contain" />
          </View>
          <Text style={styles.splashTitle}>KOTA</Text>
          <Text style={styles.splashSub}>MOBILE BTP</Text>
          <ActivityIndicator size="small" color={colors.gold} style={{ marginTop: 24 }} />
        </View>
      </SafeAreaProvider>
    )
  }

  if (!userProfile && !bypassAuth) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <LoginScreen
          onLoginSuccess={(profile) => {
            setUserProfile(profile)
            setBypassAuth(false)
            setCurrentTab('planning')
            ensureAutoConnection(true)
          }}
          onSkipLogin={() => {
            setBypassAuth(true)
            setCurrentTab('planning')
          }}
        />
      </SafeAreaProvider>
    )
  }

  const headerMeta = getHeaderMeta()

  return (
    <SafeAreaProvider>
      <SafeAreaView
        key={userProfile?.companyId || 'local'}
        style={styles.safeArea}
        edges={['top']}
      >
        <StatusBar style="light" />

        <Header
          title={headerMeta.title}
          subtitle={headerMeta.subtitle}
          companyName={userProfile?.companyName}
          connectionStatus={connState.status}
          onRefresh={handleManualReconnect}
        />

        <View style={styles.content}>
          {currentTab === 'planning' && (
            <PlanningScreen
              onSyncRefresh={(offline) => {
                if (offline && connState.status === 'connected') {
                  ensureAutoConnection(true)
                }
              }}
            />
          )}

          {currentTab === 'depot' && <DepotScreen />}

          {currentTab === 'photo' && (
            <PhotoDevisScreen onDevisCreated={handleDevisCreated} />
          )}

          {currentTab === 'history' && (
            <DevisHistoryScreen
              companyId={userProfile?.companyId}
              onCreateNew={() => setCurrentTab('photo')}
            />
          )}

          {currentTab === 'settings' && (
            <SettingsScreen
              userProfile={userProfile}
              onSignOut={handleSignOut}
              onRequestLogin={() => setBypassAuth(false)}
            />
          )}
        </View>

        <BottomNav currentTab={currentTab} onTabChange={setCurrentTab} />
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
    backgroundColor: colors.background,
  },
  splash: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  splashLogoWrap: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: '#0A0E17',
    borderWidth: 1,
    borderColor: 'rgba(246, 235, 215, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  splashLogo: {
    width: 44,
    height: 44,
  },
  splashTitle: {
    color: colors.gold,
    fontFamily: fonts.brandSerif,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 6,
  },
  splashSub: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 2.2,
    marginTop: 4,
  },
})
