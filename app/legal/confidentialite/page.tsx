import Link from 'next/link'
import { ArrowLeft, ShieldCheck } from 'lucide-react'

export const metadata = {
    title: 'Politique de confidentialité (RGPD) — KOTA / Trame BTP',
}

export default function ConfidentialitePage() {
    return (
        <div className="min-h-screen bg-slate-50 dark:bg-[#060A10] text-slate-800 dark:text-slate-200 py-12 px-4 sm:px-6">
            <div className="max-w-3xl mx-auto">
                <div className="mb-8 flex items-center justify-between gap-4">
                    <Link
                        href="/"
                        className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                        <ArrowLeft size={14} />
                        Retour à la connexion
                    </Link>
                    <div className="flex items-center gap-4 text-xs text-slate-500">
                        <Link href="/legal/mentions-legales" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                            Mentions légales
                        </Link>
                        <Link href="/legal/cgu" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                            CGU
                        </Link>
                    </div>
                </div>

                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 sm:p-10 shadow-sm space-y-7">
                    <div className="flex items-center gap-3 pb-6 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
                            <ShieldCheck size={22} />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                                Politique de confidentialité (RGPD)
                            </h1>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Protection des données personnelles conformément au Règlement (UE) 2016/679
                            </p>
                        </div>
                    </div>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            1. Données collectées et finalités
                        </h2>
                        <p>
                            Nous collectons strictement les données nécessaires au fonctionnement de votre espace BTP :
                            identité et coordonnées des collaborateurs, paramètres légaux et bancaires de l’entreprise,
                            fiches clients, devis, factures, preuves de signature électronique (horodatage, IP, hash
                            SHA-256) et photographies de chantier.
                        </p>
                    </section>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            2. Sous-traitants techniques
                        </h2>
                        <ul className="list-disc pl-5 space-y-1">
                            <li>
                                <strong>Supabase</strong> : authentification, base de données PostgreSQL isolée et
                                stockage cloud des médias (logos, photos devis et chantier).
                            </li>
                            <li>
                                <strong>Resend</strong> : acheminement sécurisé des emails transactionnels (liens de
                                signature OTP, envois de factures et relances d’impayés).
                            </li>
                            <li>
                                <strong>Stripe</strong> : traitement certifié PCI-DSS des paiements par carte bancaire et
                                gestion des abonnements SaaS (aucun numéro de carte n’est stocké sur nos serveurs).
                            </li>
                        </ul>
                    </section>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            3. Durée de conservation
                        </h2>
                        <p>
                            Les données de compte sont conservées pendant la durée de l’abonnement actif. Conformément à
                            l’article L123-22 du Code de commerce français, les pièces comptables (factures, avoirs et
                            journaux associés) peuvent être conservées et archivées pendant <strong>10 ans</strong> afin
                            de respecter vos obligations légales.
                        </p>
                    </section>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">4. Vos droits RGPD</h2>
                        <p>
                            Vous disposez d’un droit d’accès, de rectification, de portabilité, d’opposition et
                            d’effacement de vos données personnelles. Vous pouvez exercer ces droits depuis votre espace
                            administrateur ou en contactant le support de la plateforme. En cas de désaccord persistant,
                            vous pouvez saisir la CNIL (www.cnil.fr).
                        </p>
                    </section>
                </div>
            </div>
        </div>
    )
}
