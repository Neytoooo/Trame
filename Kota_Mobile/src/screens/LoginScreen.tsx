import React, { useState } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react-native'
import { colors, fonts } from '../theme/colors'
import {
  signInWithEmail,
  signInWithGoogleInApp,
  type MobileUserProfile,
} from '../services/authService'

const kotaSymbol = require('../../assets/kota-symbol.png')

function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <Path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <Path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </Svg>
  )
}

interface LoginScreenProps {
  onLoginSuccess: (profile: MobileUserProfile) => void
  onSkipLogin?: () => void
}

export default function LoginScreen({ onLoginSuccess, onSkipLogin }: LoginScreenProps) {
  const insets = useSafeAreaInsets()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [focusedField, setFocusedField] = useState<'email' | 'password' | null>(null)

  const handleGoogleLogin = async () => {
    if (loading || googleLoading) return
    setErrorMsg(null)
    setGoogleLoading(true)

    try {
      const res = await signInWithGoogleInApp()
      if (res.success && res.profile) {
        onLoginSuccess(res.profile)
      } else if (!res.cancelled) {
        setErrorMsg(res.error || 'Connexion Google impossible.')
      }
    } finally {
      setGoogleLoading(false)
    }
  }

  const handleSubmit = async () => {
    if (loading || googleLoading) return
    setErrorMsg(null)

    if (!email.trim() || !password) {
      setErrorMsg('Renseignez votre email et votre mot de passe KOTA.')
      return
    }

    setLoading(true)
    try {
      const res = await signInWithEmail(email, password)
      if (res.success && res.profile) {
        onLoginSuccess(res.profile)
      } else {
        setErrorMsg(res.error || 'Connexion impossible. Vérifiez vos identifiants.')
      }
    } finally {
      setLoading(false)
    }
  }

  const isBusy = loading || googleLoading

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 28, 48),
            paddingBottom: Math.max(insets.bottom + 24, 36),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Identité KOTA */}
        <View style={styles.brandHero}>
          <View style={styles.logoFrame}>
            <Image source={kotaSymbol} style={styles.logoImg} resizeMode="contain" />
          </View>
          <Text style={styles.brandWordmark}>KOTA</Text>
          <Text style={styles.brandTagline}>TECHNOLOGY & DESIGN • MOBILE BTP</Text>
        </View>

        {/* Carte de connexion */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Connexion à votre espace</Text>
          <Text style={styles.cardSub}>
            Connectez votre compte pour synchroniser vos photos, devis IA et interventions avec votre entreprise.
          </Text>

          {errorMsg && (
            <View style={styles.errorBanner}>
              <AlertCircle
                size={16}
                color={colors.danger}
                style={{ marginTop: 1, flexShrink: 0 }}
              />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {/* Bouton Google intégré */}
          <TouchableOpacity
            style={[styles.googleBtn, isBusy && styles.btnDisabled]}
            onPress={handleGoogleLogin}
            disabled={isBusy}
            activeOpacity={0.85}
          >
            {googleLoading ? (
              <ActivityIndicator size="small" color="#0F172A" />
            ) : (
              <GoogleLogo size={19} />
            )}
            <Text style={styles.googleBtnText}>
              {googleLoading ? 'Connexion Google…' : 'Continuer avec Google'}
            </Text>
          </TouchableOpacity>

          {/* Séparateur */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>ou avec votre email</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Champ Email */}
          <Text style={styles.label}>Adresse email professionnelle</Text>
          <View
            style={[
              styles.inputRow,
              focusedField === 'email' && styles.inputRowFocused,
            ]}
          >
            <Mail
              size={17}
              color={focusedField === 'email' ? colors.gold : colors.textMuted}
              style={{ flexShrink: 0 }}
            />
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={(t) => {
                setEmail(t)
                if (errorMsg) setErrorMsg(null)
              }}
              placeholder="prenom@entreprise.fr"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="next"
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField(null)}
              editable={!isBusy}
            />
          </View>

          {/* Champ Mot de passe */}
          <Text style={[styles.label, { marginTop: 14 }]}>Mot de passe</Text>
          <View
            style={[
              styles.inputRow,
              focusedField === 'password' && styles.inputRowFocused,
            ]}
          >
            <Lock
              size={17}
              color={focusedField === 'password' ? colors.gold : colors.textMuted}
              style={{ flexShrink: 0 }}
            />
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={(t) => {
                setPassword(t)
                if (errorMsg) setErrorMsg(null)
              }}
              placeholder="Votre mot de passe"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              onFocus={() => setFocusedField('password')}
              onBlur={() => setFocusedField(null)}
              editable={!isBusy}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((prev) => !prev)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              activeOpacity={0.7}
            >
              {showPassword ? (
                <EyeOff size={18} color={colors.textSecondary} />
              ) : (
                <Eye size={18} color={colors.textMuted} />
              )}
            </TouchableOpacity>
          </View>

          {/* Bouton principal email */}
          <TouchableOpacity
            style={[styles.submitBtn, isBusy && styles.btnDisabled]}
            onPress={handleSubmit}
            disabled={isBusy}
            activeOpacity={0.85}
          >
            {loading ? (
              <>
                <ActivityIndicator size="small" color={colors.white} />
                <Text style={styles.submitBtnText}>Connexion en cours…</Text>
              </>
            ) : (
              <>
                <Text style={styles.submitBtnText}>Se connecter</Text>
                <ArrowRight size={17} color={colors.white} />
              </>
            )}
          </TouchableOpacity>

          {onSkipLogin && (
            <TouchableOpacity
              style={styles.skipBtn}
              onPress={onSkipLogin}
              disabled={isBusy}
              activeOpacity={0.75}
            >
              <Text style={styles.skipBtnText}>
                Accéder à KOTA Mobile sans connexion
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Note de sécurité / info */}
        <View style={styles.footerInfo}>
          <ShieldCheck
            size={15}
            color={colors.goldMuted}
            style={{ flexShrink: 0, marginTop: 1 }}
          />
          <Text style={styles.footerText}>
            Connectez-vous avec le même compte Google ou email que sur KOTA Web. Vos données restent strictement cloisonnées à votre entreprise.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  brandHero: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoFrame: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: '#0A0E17',
    borderWidth: 1,
    borderColor: 'rgba(246, 235, 215, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  logoImg: {
    width: 44,
    height: 44,
  },
  brandWordmark: {
    color: colors.gold,
    fontFamily: fonts.brandSerif,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 6,
  },
  brandTagline: {
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 2,
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
  },
  cardTitle: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  cardSub: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    marginBottom: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    flex: 1,
    minWidth: 0,
    color: '#FCA5A5',
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '600',
  },
  googleBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleBtnText: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerLabel: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '600',
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  inputRowFocused: {
    borderColor: colors.goldBorder,
  },
  input: {
    flex: 1,
    minWidth: 0,
    color: colors.white,
    fontSize: 14.5,
    paddingVertical: 12,
  },
  submitBtn: {
    marginTop: 20,
    backgroundColor: colors.primary,
    borderRadius: 15,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  submitBtnText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  skipBtn: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtnText: {
    color: colors.gold,
    fontSize: 13,
    fontWeight: '700',
  },
  footerInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 18,
    paddingHorizontal: 8,
  },
  footerText: {
    flex: 1,
    minWidth: 0,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
})
