import { createClient } from '@/utils/supabase/server'
import { ShieldAlert } from 'lucide-react'
import PublicSignatureClient, {
    type PublicSignaturePayload,
} from '@/components/signature/PublicSignatureClient'

export const dynamic = 'force-dynamic'

export default async function PublicDevisSignaturePage({
    params,
}: {
    params: Promise<{ token: string }>
}) {
    const { token } = await params
    const supabase = await createClient()

    const { data, error } = await supabase.rpc('get_public_devis_for_signature', {
        p_token: token,
    })

    if (error) {
        console.error('[SIGNATURE PAGE RPC ERROR]', error)
    }

    if (error || !data) {
        return (
            <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
                <div className="max-w-md w-full rounded-3xl bg-slate-900 border border-white/10 p-8 text-center space-y-4 shadow-2xl">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
                        <ShieldAlert size={28} />
                    </div>
                    <h1 className="text-xl font-bold">Lien de signature introuvable</h1>
                    <p className="text-sm text-slate-400 leading-relaxed">
                        Ce lien de signature électronique est invalide, a été remplacé ou a expiré.
                        Contactez votre artisan pour obtenir un nouveau lien.
                    </p>
                </div>
            </div>
        )
    }

    return <PublicSignatureClient payload={data as PublicSignaturePayload} />
}
