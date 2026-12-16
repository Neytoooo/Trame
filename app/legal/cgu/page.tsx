import Link from 'next/link'
import { ArrowLeft, FileText } from 'lucide-react'

export const metadata = {
    title: 'Conditions Générales d’Utilisation — KOTA / Trame BTP',
}

export default function CguPage() {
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
                        <Link href="/legal/confidentialite" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                            Confidentialité
                        </Link>
                    </div>
                </div>

                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 sm:p-10 shadow-sm space-y-7">
                    <div className="flex items-center gap-3 pb-6 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                            <FileText size={22} />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                                Conditions Générales d’Utilisation (CGU)
                            </h1>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Applicables aux entreprises clientes et à leurs collaborateurs autorisés
                            </p>
                        </div>
                    </div>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Objet du service</h2>
                        <p>
                            KOTA / Trame fournit une solution logicielle en mode SaaS dédiée aux artisans et entreprises
                            du BTP permettant l’édition de devis, la signature électronique client, la facturation
                            (acomptes, situations, soldes, avoirs), l’export comptable (CSV/FEC) et le suivi opérationnel
                            de chantiers.
                        </p>
                    </section>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            2. Inscription, comptes et rôles (RBAC)
                        </h2>
                        <p>
                            La création d’un espace entreprise confère au créateur le rôle d’Administrateur. Il peut
                            inviter ses collaborateurs et leur attribuer des rôles dédiés (Chargé d’affaires, Métreur,
                            Conducteur de travaux, Chef de chantier, Comptabilité). Chaque utilisateur est responsable de
                            la confidentialité de ses identifiants.
                        </p>
                    </section>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            3. Essai gratuit et abonnements payants
                        </h2>
                        <p>
                            Tout nouvel espace bénéficie d’une période d’essai gratuite de 14 jours sans engagement. À
                            l’issue de la période d’essai, l’administrateur peut souscrire à l’une des offres mensuelles
                            proposées (Artisan Solo, PME BTP ou Entreprise) via le prestataire de paiement sécurisé{' '}
                            <strong>Stripe</strong>. Les abonnements sont résiliables à tout moment avant la prochaine
                            échéance mensuelle.
                        </p>
                    </section>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            4. Intégrité comptable & Signature électronique
                        </h2>
                        <p>
                            Afin d’accompagner la conformité comptable, les factures émises sont verrouillées en lecture
                            seule et ne peuvent être supprimées : toute annulation ou correction doit faire l’objet d’un
                            avoir légal. Le module de signature électronique génère un dossier de preuve horodaté avec
                            empreinte SHA-256 et vérification par code OTP.
                        </p>
                    </section>

                    <section className="space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            5. Export des données et résiliation
                        </h2>
                        <p>
                            À tout moment, l’entreprise peut exporter ses documents PDF ainsi que ses journaux comptables
                            aux formats CSV et FEC. En cas de clôture de compte, les données peuvent être exportées avant
                            suppression définitive sous réserve des obligations légales de conservation.
                        </p>
                    </section>
                </div>
            </div>
        </div>
    )
}
