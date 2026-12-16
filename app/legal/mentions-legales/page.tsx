import Link from 'next/link'
import { ArrowLeft, Building2, Scale } from 'lucide-react'

export const metadata = {
    title: 'Mentions légales — KOTA / Trame BTP',
}

export default function MentionsLegalesPage() {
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
                        <Link href="/legal/cgu" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                            CGU
                        </Link>
                        <Link href="/legal/confidentialite" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                            Confidentialité
                        </Link>
                    </div>
                </div>

                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 sm:p-10 shadow-sm space-y-8">
                    <div className="flex items-center gap-3 pb-6 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                            <Scale size={22} />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Mentions légales</h1>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Conformément aux dispositions de la loi n° 2004-575 du 21 juin 2004 (LCEN)
                            </p>
                        </div>
                    </div>

                    <section className="space-y-2.5 text-sm leading-relaxed">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <Building2 size={16} className="text-indigo-500" />
                            1. Éditeur de la plateforme
                        </h2>
                        <p className="text-slate-600 dark:text-slate-300">
                            La plateforme SaaS <strong>KOTA / Trame</strong> (gestion commerciale, devis, facturation et
                            suivi de chantier pour les professionnels du bâtiment) est éditée par l’opérateur de la
                            solution. Les informations d’immatriculation définitives (raison sociale, SIRET, capital
                            social, siège social et directeur de publication) sont renseignées dans les paramètres
                            d’exploitation de l’instance déployée.
                        </p>
                    </section>

                    <section className="space-y-2.5 text-sm leading-relaxed">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Hébergement & Infrastructure</h2>
                        <p className="text-slate-600 dark:text-slate-300">
                            L’application web, les bases de données relationnelles et le stockage sécurisé des pièces
                            jointes sont hébergés sur une infrastructure cloud sécurisée reposant notamment sur{' '}
                            <strong>Supabase</strong> (base PostgreSQL, authentification et stockage objets) et l’hébergeur
                            applicatif configuré lors de la mise en production, avec chiffrement TLS en transit.
                        </p>
                    </section>

                    <section className="space-y-2.5 text-sm leading-relaxed">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Propriété intellectuelle</h2>
                        <p className="text-slate-600 dark:text-slate-300">
                            L’ensemble des éléments composant la plateforme (interfaces, marques, logos, textes, code
                            source, modèles de documents PDF) est protégé par le droit de la propriété intellectuelle.
                            Chaque entreprise cliente demeure pleinement propriétaire des données, devis, factures et
                            photographies qu’elle importe ou génère dans son espace.
                        </p>
                    </section>

                    <section className="space-y-2.5 text-sm leading-relaxed">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">4. Responsabilité</h2>
                        <p className="text-slate-600 dark:text-slate-300">
                            L’éditeur met en œuvre les moyens techniques adaptés pour assurer la disponibilité et
                            l’intégrité du service. L’utilisateur professionnel reste responsable de la véracité de ses
                            mentions légales d’entreprise (SIRET, TVA intracommunautaire, assurance décennale, taux de
                            TVA applicables) renseignées dans ses paramètres et sur ses documents commerciaux.
                        </p>
                    </section>
                </div>
            </div>
        </div>
    )
}
