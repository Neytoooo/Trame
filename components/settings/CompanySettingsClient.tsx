'use client'

import React, { useState, useRef, useEffect } from 'react'
import {
    Building2,
    MapPin,
    Mail,
    Phone,
    Hash,
    FileText,
    UploadCloud,
    Check,
    Save,
    ShieldCheck,
    Eye,
    Sparkles,
    Trash2,
    RefreshCw,
    AlertCircle,
    Landmark,
    Shield,
} from 'lucide-react'
import PillButton from '@/components/ui/PillButton'
import { saveCompanySettings } from '@/app/actions/settings'

interface CompanySettings {
    id?: string
    name?: string | null
    address?: string | null
    siret?: string | null
    tva_number?: string | null
    iban?: string | null
    bic?: string | null
    assurance_decennale?: string | null
    zone_geographique_assurance?: string | null
    legal_form?: string | null
    email?: string | null
    phone?: string | null
    footer_text?: string | null
    logo_url?: string | null
    company_id?: string | null
    user_id?: string | null
}

interface CompanySettingsClientProps {
    initialSettings: CompanySettings | null
}

export default function CompanySettingsClient({
    initialSettings,
}: CompanySettingsClientProps) {
    const [name, setName] = useState(initialSettings?.name || '')
    const [siret, setSiret] = useState(initialSettings?.siret || '')
    const [tvaNumber, setTvaNumber] = useState(initialSettings?.tva_number || '')
    const [legalForm, setLegalForm] = useState(initialSettings?.legal_form || '')
    const [iban, setIban] = useState(initialSettings?.iban || '')
    const [bic, setBic] = useState(initialSettings?.bic || '')
    const [assuranceDecennale, setAssuranceDecennale] = useState(
        initialSettings?.assurance_decennale || ''
    )
    const [zoneAssurance, setZoneAssurance] = useState(
        initialSettings?.zone_geographique_assurance || ''
    )
    const [address, setAddress] = useState(initialSettings?.address || '')
    const [email, setEmail] = useState(initialSettings?.email || '')
    const [phone, setPhone] = useState(initialSettings?.phone || '')
    const [footerText, setFooterText] = useState(initialSettings?.footer_text || '')

    // Logo state
    const [currentLogoUrl, setCurrentLogoUrl] = useState<string | null>(
        initialSettings?.logo_url || null
    )
    const [logoFile, setLogoFile] = useState<File | null>(null)
    const [logoPreview, setLogoPreview] = useState<string | null>(
        initialSettings?.logo_url || null
    )
    const [removeLogo, setRemoveLogo] = useState(false)
    const [isDragging, setIsDragging] = useState(false)

    // Form feedback
    const [isSaving, setIsSaving] = useState(false)
    const [saveSuccess, setSaveSuccess] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [isDirty, setIsDirty] = useState(false)

    const fileInputRef = useRef<HTMLInputElement>(null)

    // Track unsaved changes
    useEffect(() => {
        const hasChanged =
            name !== (initialSettings?.name || '') ||
            siret !== (initialSettings?.siret || '') ||
            tvaNumber !== (initialSettings?.tva_number || '') ||
            legalForm !== (initialSettings?.legal_form || '') ||
            iban !== (initialSettings?.iban || '') ||
            bic !== (initialSettings?.bic || '') ||
            assuranceDecennale !== (initialSettings?.assurance_decennale || '') ||
            zoneAssurance !== (initialSettings?.zone_geographique_assurance || '') ||
            address !== (initialSettings?.address || '') ||
            email !== (initialSettings?.email || '') ||
            phone !== (initialSettings?.phone || '') ||
            footerText !== (initialSettings?.footer_text || '') ||
            logoFile !== null ||
            removeLogo

        setIsDirty(hasChanged)
    }, [
        name,
        siret,
        tvaNumber,
        legalForm,
        iban,
        bic,
        assuranceDecennale,
        zoneAssurance,
        address,
        email,
        phone,
        footerText,
        logoFile,
        removeLogo,
        initialSettings,
    ])

    // File selection
    const handleFileChange = (file: File | null) => {
        if (!file) return
        if (!file.type.startsWith('image/')) {
            setErrorMessage(
                'Veuillez sélectionner un fichier image valide (PNG, JPG, WebP).'
            )
            return
        }
        if (file.size > 5 * 1024 * 1024) {
            setErrorMessage("L'image ne doit pas dépasser 5 Mo.")
            return
        }

        setErrorMessage(null)
        setLogoFile(file)
        setRemoveLogo(false)

        const objectUrl = URL.createObjectURL(file)
        setLogoPreview(objectUrl)
    }

    const handleRemoveLogo = () => {
        setLogoFile(null)
        setLogoPreview(null)
        setRemoveLogo(true)
        if (fileInputRef.current) fileInputRef.current.value = ''
    }

    // Drag & drop handlers
    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault()
        setIsDragging(true)
    }

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault()
        setIsDragging(false)
    }

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault()
        setIsDragging(false)
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleFileChange(e.dataTransfer.files[0])
        }
    }

    // Append legal preset tags
    const handleAddPreset = (text: string) => {
        setFooterText((prev) => {
            if (!prev) return text
            if (prev.includes(text)) return prev
            return `${prev}\n${text}`
        })
    }

    // Save action
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setIsSaving(true)
        setErrorMessage(null)
        setSaveSuccess(false)

        try {
            const formData = new FormData()
            formData.append('name', name)
            formData.append('siret', siret)
            formData.append('tva_number', tvaNumber)
            formData.append('legal_form', legalForm)
            formData.append('iban', iban)
            formData.append('bic', bic)
            formData.append('assurance_decennale', assuranceDecennale)
            formData.append('zone_geographique_assurance', zoneAssurance)
            formData.append('address', address)
            formData.append('email', email)
            formData.append('phone', phone)
            formData.append('footer_text', footerText)
            formData.append('remove_logo', removeLogo ? 'true' : 'false')

            if (logoFile) {
                formData.append('logo', logoFile)
            }

            const res = await saveCompanySettings(formData)

            if (res?.error) {
                setErrorMessage(res.error)
            } else {
                setSaveSuccess(true)
                setIsDirty(false)
                if (removeLogo) {
                    setCurrentLogoUrl(null)
                }
                setTimeout(() => setSaveSuccess(false), 4000)
            }
        } catch (err: any) {
            setErrorMessage(
                err.message ||
                    "Une erreur inattendue est survenue lors de l'enregistrement."
            )
        } finally {
            setIsSaving(false)
        }
    }

    const inputClass =
        'w-full rounded-xl bg-slate-50 dark:bg-[#0D121B] border border-slate-200 dark:border-white/[0.08] px-3.5 py-2.5 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:border-indigo-500 focus:bg-white dark:focus:bg-[#111724] focus:ring-1 focus:ring-indigo-500 outline-none transition-all text-xs sm:text-sm font-medium'

    return (
        <div className="h-full flex flex-col overflow-hidden animate-in fade-in duration-300">
            {/* 1. TOP HEADER & QUICK SAVE ACTION BAR */}
            <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/[0.08] mb-5">
                <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                            Paramètres Entreprise
                        </h1>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                            <ShieldCheck size={12} />
                            Conformité BTP France
                        </span>
                        {isDirty && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                                Modifications non enregistrées
                            </span>
                        )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                        Logo, coordonnées bancaires, SIRET, TVA et assurance décennale imprimés automatiquement sur tous vos PDF.
                    </p>
                </div>

                <div className="flex items-center gap-2.5 self-start sm:self-auto">
                    {saveSuccess && (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                            <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                            Enregistré !
                        </div>
                    )}

                    <PillButton
                        type="button"
                        onClick={handleSubmit}
                        loading={isSaving}
                        variant="primary"
                        icon={<Save size={14} />}
                    >
                        {isSaving ? 'Enregistrement...' : 'Enregistrer les paramètres'}
                    </PillButton>
                </div>
            </div>

            {errorMessage && (
                <div className="shrink-0 mb-4 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <AlertCircle size={16} className="text-rose-600 dark:text-rose-400 shrink-0" />
                        <span>{errorMessage}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setErrorMessage(null)}
                        className="text-rose-600 hover:text-rose-800 dark:text-rose-400 text-xs font-bold cursor-pointer"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* 2. MAIN 2-COLUMN WORKSPACE */}
            <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto no-scrollbar pb-10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* --- LEFT FORM COLUMN (7 COLS) --- */}
                    <div className="lg:col-span-7 space-y-5">
                        {/* CARD 1: IDENTITÉ & LOGO */}
                        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/80 dark:bg-[#131B2A]/90 p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] backdrop-blur-xl space-y-5">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                    <div className="p-1.5 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                                        <Building2 size={16} />
                                    </div>
                                    Identité & Logo
                                </h2>
                                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                                    En-tête PDF
                                </span>
                            </div>

                            <div className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                        Nom commercial de l&apos;entreprise *
                                    </label>
                                    <input
                                        type="text"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        placeholder="Ex: Trame BTP Construction, Dupont Rénovation..."
                                        required
                                        className={inputClass}
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center justify-between">
                                            <span className="flex items-center gap-1.5">
                                                <Hash size={12} className="text-indigo-500" />
                                                SIRET
                                            </span>
                                            <span className="text-[10px] text-slate-400 normal-case font-normal">
                                                {siret.replace(/\s/g, '').length}/14
                                            </span>
                                        </label>
                                        <input
                                            type="text"
                                            value={siret}
                                            onChange={(e) => setSiret(e.target.value)}
                                            placeholder="123 456 789 00012"
                                            className={`${inputClass} font-mono`}
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                            N° TVA Intracommunautaire
                                        </label>
                                        <input
                                            type="text"
                                            value={tvaNumber}
                                            onChange={(e) => setTvaNumber(e.target.value)}
                                            placeholder="FR12 123456789"
                                            className={`${inputClass} font-mono`}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                        Forme juridique, capital & RCS / RM
                                    </label>
                                    <input
                                        type="text"
                                        value={legalForm}
                                        onChange={(e) => setLegalForm(e.target.value)}
                                        placeholder="Ex: SAS au capital de 10 000 € — RCS Versailles B 123 456 789"
                                        className={inputClass}
                                    />
                                </div>

                                {/* Logo Dropzone */}
                                <div className="space-y-1.5 pt-1">
                                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                        Logo de l&apos;entreprise (imprimé sur vos devis et factures PDF)
                                    </label>

                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/png, image/jpeg, image/webp"
                                        className="hidden"
                                        onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                                    />

                                    {logoPreview ? (
                                        <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0D121B]/80">
                                            <div className="relative w-24 h-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-white p-2 shadow-xs flex items-center justify-center overflow-hidden shrink-0">
                                                <img
                                                    src={logoPreview}
                                                    alt="Logo preview"
                                                    className="w-full h-full object-contain"
                                                />
                                            </div>

                                            <div className="flex-1 space-y-1.5 text-center sm:text-left">
                                                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                                    {logoFile
                                                        ? logoFile.name
                                                        : currentLogoUrl
                                                        ? 'Logo enregistré'
                                                        : 'Logo prêt'}
                                                </p>
                                                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                                    {logoFile
                                                        ? `${(logoFile.size / 1024).toFixed(1)} Ko • Prêt à être sauvegardé`
                                                        : "Affiché automatiquement en haut à gauche de tous vos exports PDF."}
                                                </p>

                                                <div className="flex items-center justify-center sm:justify-start gap-2 pt-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => fileInputRef.current?.click()}
                                                        className="px-3 py-1 text-xs font-semibold rounded-lg bg-white dark:bg-[#1A2438] hover:bg-slate-50 dark:hover:bg-[#23304a] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
                                                    >
                                                        <RefreshCw size={11} />
                                                        Remplacer
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={handleRemoveLogo}
                                                        className="px-3 py-1 text-xs font-semibold rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 transition-all flex items-center gap-1.5 cursor-pointer"
                                                    >
                                                        <Trash2 size={11} />
                                                        Supprimer
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div
                                            onDragOver={handleDragOver}
                                            onDragLeave={handleDragLeave}
                                            onDrop={handleDrop}
                                            onClick={() => fileInputRef.current?.click()}
                                            className={`flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed transition-all cursor-pointer ${
                                                isDragging
                                                    ? 'border-indigo-500 bg-indigo-500/10 scale-[1.01]'
                                                    : 'border-slate-300 dark:border-white/[0.12] bg-slate-50/50 dark:bg-[#0D121B]/40 hover:bg-slate-50 dark:hover:bg-[#0D121B]/80'
                                            }`}
                                        >
                                            <div className="p-3 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                                                <UploadCloud size={20} />
                                            </div>
                                            <div className="text-center">
                                                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                                    Cliquez pour importer votre logo ou glissez-déposez ici
                                                </p>
                                                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                                                    PNG ou JPG recommandé pour le rendu PDF (max. 5 Mo)
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* CARD 2: ASSURANCE DÉCENNALE & COORDONNÉES BANCAIRES */}
                        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/80 dark:bg-[#131B2A]/90 p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] backdrop-blur-xl space-y-5">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                    <div className="p-1.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                        <Landmark size={16} />
                                    </div>
                                    Banque & Assurance Décennale (BTP)
                                </h2>
                                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                                    Obligatoire BTP
                                </span>
                            </div>

                            <div className="space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div className="sm:col-span-2 space-y-1.5">
                                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                            IBAN (pour règlement virement)
                                        </label>
                                        <input
                                            type="text"
                                            value={iban}
                                            onChange={(e) => setIban(e.target.value)}
                                            placeholder="FR76 3000 4000 0312 3456 7890 143"
                                            className={`${inputClass} font-mono`}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                            BIC
                                        </label>
                                        <input
                                            type="text"
                                            value={bic}
                                            onChange={(e) => setBic(e.target.value)}
                                            placeholder="BNPAFRPP"
                                            className={`${inputClass} font-mono uppercase`}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                                    <div className="sm:col-span-2 space-y-1.5">
                                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                            <Shield size={12} className="text-amber-500" />
                                            Assurance Décennale & n° de police
                                        </label>
                                        <input
                                            type="text"
                                            value={assuranceDecennale}
                                            onChange={(e) => setAssuranceDecennale(e.target.value)}
                                            placeholder="Ex: SMABTP — Police n° 123456-DEC"
                                            className={inputClass}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                            Zone couverte
                                        </label>
                                        <input
                                            type="text"
                                            value={zoneAssurance}
                                            onChange={(e) => setZoneAssurance(e.target.value)}
                                            placeholder="France métropolitaine"
                                            className={inputClass}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* CARD 3: COORDONNÉES & CONTACT */}
                        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/80 dark:bg-[#131B2A]/90 p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] backdrop-blur-xl space-y-5">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                    <div className="p-1.5 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
                                        <MapPin size={16} />
                                    </div>
                                    Coordonnées & Contact Client
                                </h2>
                                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                                    Bloc émetteur
                                </span>
                            </div>

                            <div className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                        Adresse complète du siège ou de l&apos;atelier
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={address}
                                        onChange={(e) => setAddress(e.target.value)}
                                        placeholder="12 Allée Richelieu, 75000 Paris"
                                        className={`${inputClass} resize-none`}
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                            <Mail size={12} className="text-purple-500" />
                                            Email de contact
                                        </label>
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder="contact@entreprise-btp.fr"
                                            className={inputClass}
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                            <Phone size={12} className="text-purple-500" />
                                            Numéro de téléphone
                                        </label>
                                        <input
                                            type="text"
                                            value={phone}
                                            onChange={(e) => setPhone(e.target.value)}
                                            placeholder="06 12 34 56 78"
                                            className={inputClass}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* CARD 4: PIED DE PAGE & MENTIONS LÉGALES */}
                        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/80 dark:bg-[#131B2A]/90 p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] backdrop-blur-xl space-y-5">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                    <div className="p-1.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                        <FileText size={16} />
                                    </div>
                                    Pied de Page PDF & Conditions
                                </h2>
                                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                                    Bas de page PDF
                                </span>
                            </div>

                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                                        Conditions complémentaires de règlement / mentions libres
                                    </label>
                                    <textarea
                                        rows={3}
                                        value={footerText}
                                        onChange={(e) => setFooterText(e.target.value)}
                                        placeholder="Offre valable 30 jours. Pénalités de retard : 3 fois le taux d'intérêt légal + indemnité forfaitaire de 40 €."
                                        className={`${inputClass} resize-none leading-relaxed`}
                                    />
                                </div>

                                <div className="pt-1">
                                    <p className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 tracking-wider mb-2">
                                        Ajouts rapides en un clic :
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                handleAddPreset(
                                                    'TVA non applicable, art. 293 B du CGI.'
                                                )
                                            }
                                            className="px-2.5 py-1 text-[11px] rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#1A2438] dark:hover:bg-[#23304a] text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                                        >
                                            + Franchise TVA (293 B)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                handleAddPreset(
                                                    "En cas de retard de paiement, pénalités égales à 3 fois le taux d'intérêt légal + indemnité forfaitaire de recouvrement de 40 €."
                                                )
                                            }
                                            className="px-2.5 py-1 text-[11px] rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#1A2438] dark:hover:bg-[#23304a] text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                                        >
                                            + Pénalités de retard (40 €)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                handleAddPreset(
                                                    'Qualification RGE Qualibat — Travaux éligibles aux aides à la rénovation énergétique.'
                                                )
                                            }
                                            className="px-2.5 py-1 text-[11px] rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#1A2438] dark:hover:bg-[#23304a] text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                                        >
                                            + Mention RGE
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* --- RIGHT COLUMN: LIVE INTERACTIVE DOCUMENT PREVIEW (5 COLS) --- */}
                    <div className="lg:col-span-5 sticky top-2 space-y-4">
                        <div className="flex items-center justify-between px-1">
                            <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                <Eye size={13} className="text-indigo-500" />
                                Aperçu En-tête & Mentions PDF
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                                Synchronisé Devis & Factures
                            </span>
                        </div>

                        {/* Sheet Mockup */}
                        <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white text-slate-900 p-6 shadow-xl dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)] relative overflow-hidden select-none">
                            {/* Header Section */}
                            <div className="flex items-start justify-between border-b border-slate-100 pb-4 mb-4 gap-3">
                                <div className="flex items-start gap-3 max-w-[70%]">
                                    {logoPreview && (
                                        <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center p-1 overflow-hidden shrink-0">
                                            <img
                                                src={logoPreview}
                                                alt="Logo"
                                                className="w-full h-full object-contain"
                                            />
                                        </div>
                                    )}
                                    <div className="space-y-0.5 min-w-0">
                                        <p className="text-sm font-black tracking-tight text-slate-900 uppercase truncate">
                                            {name || 'NOM DE VOTRE ENTREPRISE'}
                                        </p>
                                        <p className="text-[10px] text-slate-600 whitespace-pre-line leading-tight">
                                            {address || "12 Rue de l'Exemple, 75000 Paris"}
                                        </p>
                                        <div className="pt-0.5 flex flex-wrap gap-x-2 text-[9.5px] text-slate-500 leading-tight">
                                            {phone && <span>Tél : {phone}</span>}
                                            {email && <span>{email}</span>}
                                        </div>
                                        {(siret || tvaNumber) && (
                                            <p className="text-[9px] font-mono text-slate-400 pt-0.5">
                                                {[
                                                    siret ? `SIRET : ${siret}` : null,
                                                    tvaNumber ? `TVA : ${tvaNumber}` : null,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="text-right shrink-0">
                                    <p className="text-xs font-black text-slate-900">DEVIS PRO BTP</p>
                                    <p className="text-[10px] font-mono text-slate-500">N° DEV-2026-0084</p>
                                </div>
                            </div>

                            {/* Dummy Content lines */}
                            <div className="space-y-2 py-3 border-b border-slate-100 mb-3 opacity-45">
                                <div className="h-2 w-3/4 bg-slate-200 rounded" />
                                <div className="h-2 w-1/2 bg-slate-200 rounded" />
                                <div className="h-2 w-2/3 bg-slate-200 rounded" />
                            </div>

                            {/* Bank block preview */}
                            {(iban || bic) && (
                                <div className="mb-3 rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-[9.5px] text-slate-600">
                                    <span className="font-bold text-slate-800 block uppercase text-[8.5px] mb-0.5">
                                        Règlement par virement
                                    </span>
                                    <span className="font-mono">
                                        {[iban ? `IBAN : ${iban}` : null, bic ? `BIC : ${bic}` : null]
                                            .filter(Boolean)
                                            .join('  |  ')}
                                    </span>
                                </div>
                            )}

                            {/* Footer Section */}
                            <div className="pt-2 space-y-1 text-center border-t border-slate-100">
                                {assuranceDecennale && (
                                    <p className="text-[9px] font-semibold text-slate-600">
                                        Assurance Décennale : {assuranceDecennale}
                                        {zoneAssurance ? ` (${zoneAssurance})` : ''}
                                    </p>
                                )}
                                {legalForm && (
                                    <p className="text-[8.5px] text-slate-500">{legalForm}</p>
                                )}
                                <p className="text-[8.5px] text-slate-400 italic leading-tight whitespace-pre-line">
                                    {footerText ||
                                        "Offre valable 30 jours. Acompte à la commande, solde à réception de facture."}
                                </p>
                            </div>
                        </div>

                        <div className="p-3.5 rounded-xl border border-indigo-500/20 bg-indigo-500/5 dark:bg-indigo-500/10 text-slate-600 dark:text-slate-300 text-xs flex items-start gap-2.5">
                            <Sparkles
                                size={16}
                                className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5"
                            />
                            <p className="text-[11px] leading-relaxed">
                                Votre logo, vos coordonnées bancaires et votre garantie décennale sont automatiquement injectés dans tous les devis et factures PDF.
                            </p>
                        </div>
                    </div>
                </div>
            </form>
        </div>
    )
}
