'use server'

import crypto from 'crypto'
import { cookies, headers } from 'next/headers'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { createClient } from '@/utils/supabase/server'
import { getURL } from '@/utils/getURL'
import { addStoredUser } from '@/lib/authorizedUsersStore'
import { ensureWorkspaceProvisionedForAuthenticatedUser } from '@/lib/onboardingProvision'
import { sendOnboardingWelcomeEmail, sendSignupOtpEmail } from '@/app/actions/email'

export interface RegisterCompanyInput {
    firstName: string
    lastName: string
    email: string
    password: string
    companyName: string
    siret?: string
    phone?: string
    acceptedTerms: boolean
}

interface PendingSignupPayload {
    firstName: string
    lastName: string
    email: string
    password: string
    companyName: string
    siret: string
    phone: string
    otpHash: string
    expiresAt: number
    attempts: number
}

const SIGNUP_OTP_COOKIE = 'kota_signup_otp'
const OTP_TTL_MS = 15 * 60 * 1000
const MAX_OTP_ATTEMPTS = 5

function getSigningSecret(): string {
    return (
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.RESEND_API_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        'kota-signup-otp-fallback-secret'
    )
}

function hashOtp(email: string, code: string): string {
    return crypto
        .createHmac('sha256', getSigningSecret())
        .update(`${email.toLowerCase()}:${code.trim()}`)
        .digest('hex')
}

function encodeSignedCookie(payload: PendingSignupPayload): string {
    const json = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url')
    const sig = crypto
        .createHmac('sha256', getSigningSecret())
        .update(json)
        .digest('base64url')
    return `${json}.${sig}`
}

function decodeSignedCookie(raw: string | undefined): PendingSignupPayload | null {
    if (!raw || !raw.includes('.')) return null
    const [json, sig] = raw.split('.')
    if (!json || !sig) return null

    const expected = crypto
        .createHmac('sha256', getSigningSecret())
        .update(json)
        .digest('base64url')

    const sigBuf = Buffer.from(sig)
    const expBuf = Buffer.from(expected)
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null
    }

    try {
        return JSON.parse(Buffer.from(json, 'base64url').toString('utf-8')) as PendingSignupPayload
    } catch {
        return null
    }
}

async function resolveOrigin(): Promise<string> {
    try {
        const hdrs = await headers()
        const origin = hdrs.get('origin')
        if (origin && origin.startsWith('http')) {
            return origin.replace(/\/$/, '')
        }
        const host = hdrs.get('x-forwarded-host') || hdrs.get('host')
        if (host) {
            const proto =
                hdrs.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https')
            return `${proto}://${host}`.replace(/\/$/, '')
        }
    } catch {
        // fallback ci-dessous
    }
    return getURL().replace(/\/$/, '')
}

function validateSignupInput(input: RegisterCompanyInput): string | null {
    if (!input.acceptedTerms) {
        return 'Veuillez accepter les CGU et la Politique de confidentialité pour créer votre espace.'
    }
    if (!input.firstName?.trim() || !input.lastName?.trim()) {
        return 'Veuillez renseigner votre prénom et votre nom.'
    }
    const email = input.email?.trim().toLowerCase() || ''
    if (!email || !email.includes('@')) {
        return 'Veuillez saisir une adresse email professionnelle valide.'
    }
    if (!input.password || input.password.length < 8) {
        return 'Le mot de passe doit contenir au moins 8 caractères.'
    }
    if (!input.companyName?.trim()) {
        return "Veuillez renseigner le nom de votre entreprise."
    }
    return null
}

/**
 * Étape 1 de la validation : génère un code à 6 chiffres et l'envoie par email via Resend.
 */
export async function requestSignupOtpAction(input: RegisterCompanyInput) {
    const validationErr = validateSignupInput(input)
    if (validationErr) {
        return { success: false, error: validationErr }
    }

    const firstName = input.firstName.trim()
    const lastName = input.lastName.trim()
    const email = input.email.trim().toLowerCase()
    const companyName = input.companyName.trim()
    const siret = input.siret?.trim() || ''
    const phone = input.phone?.trim() || ''

    const otpCode = String(crypto.randomInt(100000, 1000000))
    const payload: PendingSignupPayload = {
        firstName,
        lastName,
        email,
        password: input.password,
        companyName,
        siret,
        phone,
        otpHash: hashOtp(email, otpCode),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
    }

    const mailRes = await sendSignupOtpEmail({
        to: email,
        firstName,
        companyName,
        otpCode,
    })

    if (!mailRes.success) {
        if (mailRes.status === 'sandbox_restricted') {
            return {
                success: false,
                error: `Resend est en mode test (expéditeur onboarding@resend.dev) : il ne peut envoyer le code à 6 chiffres qu'à l'adresse propriétaire de ton compte Resend. Utilise cette adresse pour tester, ou configure un domaine vérifié dans RESEND_FROM_EMAIL.`,
            }
        }
        return {
            success: false,
            error:
                mailRes.error ||
                "Impossible d'envoyer le code de validation par email. Vérifiez RESEND_API_KEY.",
        }
    }

    const cookieStore = await cookies()
    cookieStore.set(SIGNUP_OTP_COOKIE, encodeSignedCookie(payload), {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: Math.floor(OTP_TTL_MS / 1000),
    })

    return {
        success: true,
        email,
        deliveryStatus: mailRes.status,
    }
}

/**
 * Génère et renvoie un nouveau code à 6 chiffres par email via Resend.
 */
export async function resendSignupOtpAction() {
    const cookieStore = await cookies()
    const pending = decodeSignedCookie(cookieStore.get(SIGNUP_OTP_COOKIE)?.value)
    if (!pending) {
        return {
            success: false,
            error: "Votre session d'inscription a expiré. Veuillez revenir à l'étape précédente.",
        }
    }

    const otpCode = String(crypto.randomInt(100000, 1000000))
    const updated: PendingSignupPayload = {
        ...pending,
        otpHash: hashOtp(pending.email, otpCode),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
    }

    const mailRes = await sendSignupOtpEmail({
        to: pending.email,
        firstName: pending.firstName,
        companyName: pending.companyName,
        otpCode,
    })

    if (!mailRes.success) {
        return {
            success: false,
            error: mailRes.error || "Impossible de renvoyer le code de validation.",
        }
    }

    cookieStore.set(SIGNUP_OTP_COOKIE, encodeSignedCookie(updated), {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: Math.floor(OTP_TTL_MS / 1000),
    })

    return { success: true }
}

/**
 * Étape 2 de la validation : vérifie le code à 6 chiffres puis crée le compte et l'espace entreprise.
 */
export async function verifySignupOtpAndCreateCompanyAction(rawCode: string) {
    const code = (rawCode || '').replace(/\s+/g, '').trim()
    if (!/^\d{6}$/.test(code)) {
        return { success: false, error: 'Veuillez saisir un code valide à 6 chiffres.' }
    }

    const cookieStore = await cookies()
    const pending = decodeSignedCookie(cookieStore.get(SIGNUP_OTP_COOKIE)?.value)
    if (!pending) {
        return {
            success: false,
            error: "Session de validation introuvable ou expirée. Demandez un nouveau code.",
        }
    }

    if (Date.now() > pending.expiresAt) {
        return {
            success: false,
            error: 'Ce code a expiré (15 min). Cliquez sur « Renvoyer un nouveau code ».',
        }
    }

    if (pending.attempts >= MAX_OTP_ATTEMPTS) {
        cookieStore.delete(SIGNUP_OTP_COOKIE)
        return {
            success: false,
            error: 'Trop de tentatives incorrectes. Veuillez redemander un nouveau code.',
        }
    }

    const submittedHash = hashOtp(pending.email, code)
    const a = Buffer.from(submittedHash)
    const b = Buffer.from(pending.otpHash)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        const nextAttempts = pending.attempts + 1
        cookieStore.set(
            SIGNUP_OTP_COOKIE,
            encodeSignedCookie({ ...pending, attempts: nextAttempts }),
            {
                httpOnly: true,
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production',
                path: '/',
                maxAge: Math.max(60, Math.floor((pending.expiresAt - Date.now()) / 1000)),
            }
        )
        const remaining = MAX_OTP_ATTEMPTS - nextAttempts
        return {
            success: false,
            error:
                remaining > 0
                    ? `Code incorrect (${remaining} essai${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}).`
                    : 'Code incorrect. Veuillez demander un nouveau code.',
        }
    }

    // Code à 6 chiffres validé ! Création du compte Supabase + espace entreprise
    const origin = await resolveOrigin()
    const callbackUrl = `${origin}/auth/callback`
    const supabase = await createClient()
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    const userMetadata = {
        first_name: pending.firstName,
        last_name: pending.lastName,
        full_name: `${pending.firstName} ${pending.lastName}`,
        company_name: pending.companyName,
        siret: pending.siret || null,
        phone: pending.phone || null,
        email_verified_via_otp: true,
    }

    let authedUser: any = null
    let hasActiveSession = false

    // A. Si SUPABASE_SERVICE_ROLE_KEY est présente : création déjà confirmée + connexion immédiate
    if (supabaseUrl && serviceRoleKey) {
        const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
            auth: { autoRefreshToken: false, persistSession: false },
        })

        const { data: created, error: createErr } = await admin.auth.admin.createUser({
            email: pending.email,
            password: pending.password,
            email_confirm: true,
            user_metadata: userMetadata,
        })

        if (createErr || !created?.user) {
            const lower = (createErr?.message || '').toLowerCase()
            return {
                success: false,
                error:
                    lower.includes('already') || lower.includes('registered')
                        ? 'Un compte existe déjà avec cette adresse email. Connectez-vous depuis la page d’accueil.'
                        : createErr?.message || 'Impossible de créer le compte.',
            }
        }

        const { data: signInData } = await supabase.auth.signInWithPassword({
            email: pending.email,
            password: pending.password,
        })
        authedUser = signInData.user || created.user
        hasActiveSession = Boolean(signInData.session)
    } else {
        // B. Création standard via Supabase Auth
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
            email: pending.email,
            password: pending.password,
            options: {
                emailRedirectTo: callbackUrl,
                data: userMetadata,
            },
        })

        if (signUpErr || !signUpData.user) {
            const msg = signUpErr?.message || ''
            const lower = msg.toLowerCase()
            return {
                success: false,
                error:
                    lower.includes('already') || lower.includes('registered')
                        ? 'Un compte existe déjà avec cette adresse email. Connectez-vous depuis la page d’accueil.'
                        : lower.includes('rate limit')
                        ? "Supabase bloque temporairement l'inscription (limite SMTP interne). Désactivez « Confirm email » dans Supabase → Authentication → Providers → Email (puisque KOTA vérifie déjà l'email par code à 6 chiffres)."
                        : msg || 'Impossible de créer le compte.',
            }
        }

        if (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
            return {
                success: false,
                error: 'Un compte existe déjà avec cette adresse email. Connectez-vous depuis la page d’accueil.',
            }
        }

        authedUser = signUpData.user
        hasActiveSession = Boolean(signUpData.session)
    }

    // Supprimer le cookie OTP maintenant que le compte est créé
    cookieStore.delete(SIGNUP_OTP_COOKIE)

    // Provisionner la société, profil, authorized_users & company_settings
    if (hasActiveSession && authedUser) {
        await ensureWorkspaceProvisionedForAuthenticatedUser(supabase, authedUser, {
            companyName: pending.companyName,
            firstName: pending.firstName,
            lastName: pending.lastName,
            siret: pending.siret || null,
            phone: pending.phone || null,
        })

        // Envoyer un email de bienvenue non bloquant
        sendOnboardingWelcomeEmail({
            to: pending.email,
            firstName: pending.firstName,
            companyName: pending.companyName,
            actionUrl: `${origin}/dashboard`,
            isConfirmationLink: false,
        }).catch(() => {})

        return {
            success: true,
            readyToEnter: true,
            supabaseConfirmRequired: false,
        }
    }

    // Si Supabase impose encore sa propre confirmation par lien (Confirm email activé dans Supabase)
    try {
        addStoredUser({
            email: pending.email,
            first_name: pending.firstName,
            last_name: pending.lastName,
            phone: pending.phone || null,
            role: 'admin',
            status: 'actif',
            created_by: authedUser?.id || null,
        })
    } catch {
        // ignore
    }

    return {
        success: true,
        readyToEnter: false,
        supabaseConfirmRequired: true,
        email: pending.email,
    }
}

/**
 * Action de compatibilité directe (renvoi de confirmation Supabase si Confirm email reste actif)
 */
export async function resendSignupConfirmationAction(rawEmail: string) {
    const email = rawEmail?.trim().toLowerCase()
    if (!email || !email.includes('@')) {
        return { success: false, error: 'Adresse email invalide.' }
    }

    const origin = await resolveOrigin()
    const supabase = await createClient()

    const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: {
            emailRedirectTo: `${origin}/auth/callback`,
        },
    })

    if (error) {
        return {
            success: false,
            error: error.message || "Impossible de renvoyer l'email.",
        }
    }
    return { success: true }
}

export async function registerNewCompanyAction(input: RegisterCompanyInput) {
    return requestSignupOtpAction(input)
}
