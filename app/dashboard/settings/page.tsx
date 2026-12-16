import { redirect } from 'next/navigation'
import { getCachedUser } from '@/utils/supabase/server'
import { getCurrentUserRoleAction } from '@/app/actions/users'
import { getRolePermissions } from '@/lib/permissions'
import { getCompanySettings } from '@/app/actions/settings'
import CompanySettingsClient from '@/components/settings/CompanySettingsClient'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
    const user = await getCachedUser()
    if (!user?.email) redirect('/')

    const roleInfo = await getCurrentUserRoleAction(user.email)
    const perms = getRolePermissions(roleInfo.role)
    if (!perms.canManageSettings) {
        redirect('/dashboard')
    }

    const settings = await getCompanySettings()

    return <CompanySettingsClient initialSettings={settings} />
}
