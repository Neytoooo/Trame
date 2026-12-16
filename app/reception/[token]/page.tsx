import { notFound } from 'next/navigation'
import { getPublicPvByTokenAction } from '@/app/actions/pvReception'
import PublicPvSignatureClient from '@/components/chantiers/PublicPvSignatureClient'

export const dynamic = 'force-dynamic'

export default async function PublicPvReceptionPage({
    params,
}: {
    params: Promise<{ token: string }>
}) {
    const { token } = await params
    const { pv, chantier, company } = await getPublicPvByTokenAction(token)

    if (!pv || !chantier) {
        return notFound()
    }

    return (
        <PublicPvSignatureClient
            initialPv={pv}
            chantier={chantier}
            companySettings={company}
        />
    )
}
