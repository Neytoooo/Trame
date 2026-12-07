'use client'

import { useEffect, useMemo, useRef } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useRouter } from 'next/navigation'
import { checkWorkflowIntegrity } from '@/app/actions/workflowEngine'

export default function ArticleStockListener({ chantierId }: { chantierId: string }) {
    const router = useRouter()
    const supabase = useMemo(() => createClient(), [])
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        if (!chantierId) return

        const channel = supabase
            .channel(`realtime-stock-listener-${chantierId}`)
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'articles' },
                (payload) => {
                    const oldStock = (payload.old as any)?.stock
                    const newStock = (payload.new as any)?.stock
                    // Skip unrelated edits (e.g. price/name change) when stock info is present
                    if (oldStock !== undefined && newStock !== undefined && oldStock === newStock) {
                        return
                    }

                    if (debounceRef.current) clearTimeout(debounceRef.current)
                    debounceRef.current = setTimeout(async () => {
                        await checkWorkflowIntegrity(chantierId)
                        router.refresh()
                    }, 500)
                }
            )
            .subscribe()

        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current)
            supabase.removeChannel(channel)
        }
    }, [chantierId, router, supabase])

    return null
}
