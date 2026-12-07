import { createClient, getCachedUser } from '@/utils/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { ArrowLeft, Workflow } from 'lucide-react'
import Link from 'next/link'
import SuiviGraph from '@/components/chantiers/SuiviGraph'

export default async function ChantierSuiviPage({
    params,
}: {
    params: Promise<{ id: string }>
}) {
    const { id } = await params
    const user = await getCachedUser()
    if (!user) redirect('/')

    const supabase = await createClient()
    const { data: chantier } = await supabase
        .from('chantiers')
        .select('id, name, status, clients(name)')
        .eq('id', id)
        .single()

    if (!chantier) notFound()

    const clientName = Array.isArray(chantier.clients)
        ? (chantier.clients[0] as any)?.name
        : (chantier.clients as any)?.name

    return (
        <div className="h-full flex flex-col space-y-3 overflow-hidden">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <Link
                        href={`/dashboard/chantiers/${id}`}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 dark:bg-[#131B2A] border border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                    >
                        <ArrowLeft size={14} />
                        Retour au détail
                    </Link>
                    <div className="flex items-center gap-2">
                        <Workflow size={18} className="text-indigo-500" />
                        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                            {chantier.name}
                        </h1>
                        {clientName && (
                            <span className="hidden sm:inline-block text-xs text-slate-500 dark:text-slate-400">
                                · {clientName}
                            </span>
                        )}
                    </div>
                </div>
                <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/60 dark:border-indigo-800/60">
                    Suivi Interactif V2
                </span>
            </div>

            {/* Interactive React Flow Canvas */}
            <div className="flex-1 min-h-0">
                <SuiviGraph chantierId={id} user={user} />
            </div>
        </div>
    )
}
