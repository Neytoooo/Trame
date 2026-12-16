import { Intervention, InterventionStatus } from '../types/planning'
import { getKotaApiUrl } from '../config/env'
import { getAuthHeaders } from './authService'
import AsyncStorage from '@react-native-async-storage/async-storage'

const CACHE_KEY = '@kota_planning_cache'
const CHANTIERS_CACHE_KEY = '@kota_chantiers_cache'

export interface PlanningMetadata {
  chantiers: Array<{ id: string; name: string; address: string; clientName: string }>
  teamMembers: Array<{ id: string; name: string; role: string; email: string }>
}

/**
 * Récupère les interventions de l'entreprise connectée en direct depuis KOTA Web
 */
export async function fetchPlanningInterventions(): Promise<{
  interventions: Intervention[]
  chantiers: Array<{ id: string; name: string; address: string; clientName: string }>
  teamMembers: Array<{ id: string; name: string; role: string; email: string }>
  isOffline: boolean
}> {
  const [kotaApiUrl, headers] = await Promise.all([
    getKotaApiUrl(),
    getAuthHeaders(),
  ])

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)

    const response = await fetch(`${kotaApiUrl}/api/mobile/planning`, {
      signal: controller.signal,
      headers,
    })
    clearTimeout(timeout)

    if (response.ok) {
      const data = await response.json()
      if (data.success && Array.isArray(data.interventions)) {
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(data.interventions))
        if (Array.isArray(data.chantiers)) {
          await AsyncStorage.setItem(CHANTIERS_CACHE_KEY, JSON.stringify(data.chantiers))
        }
        return {
          interventions: data.interventions,
          chantiers: data.chantiers || [],
          teamMembers: data.teamMembers || [],
          isOffline: false,
        }
      }
    }
  } catch (e: any) {
    // Tentative de récupération d'un nouveau tunnel cloud et retry 1 fois
    try {
      const freshUrl = await getKotaApiUrl(true)
      if (freshUrl && freshUrl !== kotaApiUrl) {
        const retryRes = await fetch(`${freshUrl}/api/mobile/planning`, { headers })
        if (retryRes.ok) {
          const data = await retryRes.json()
          if (data.success && Array.isArray(data.interventions)) {
            await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(data.interventions))
            if (Array.isArray(data.chantiers)) {
              await AsyncStorage.setItem(
                CHANTIERS_CACHE_KEY,
                JSON.stringify(data.chantiers)
              )
            }
            return {
              interventions: data.interventions,
              chantiers: data.chantiers || [],
              teamMembers: data.teamMembers || [],
              isOffline: false,
            }
          }
        }
      }
    } catch {}
    console.log('Serveur KOTA inaccessible, lecture du cache local:', e.message)
  }

  // Lecture du cache local de cette entreprise si disponible
  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY)
    const cachedChantiers = await AsyncStorage.getItem(CHANTIERS_CACHE_KEY)
    return {
      interventions: cached ? JSON.parse(cached) : [],
      chantiers: cachedChantiers ? JSON.parse(cachedChantiers) : [],
      teamMembers: [],
      isOffline: true,
    }
  } catch {}

  return {
    interventions: [],
    chantiers: [],
    teamMembers: [],
    isOffline: true,
  }
}

/**
 * Met à jour le statut d'une intervention sur KOTA Web (entreprise connectée) et en local
 */
export async function updateInterventionStatus(
  id: string,
  newStatus: InterventionStatus
): Promise<boolean> {
  const [kotaApiUrl, headers] = await Promise.all([
    getKotaApiUrl(),
    getAuthHeaders({ 'Content-Type': 'application/json' }),
  ])

  try {
    const res = await fetch(`${kotaApiUrl}/api/mobile/planning`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ id, status: newStatus }),
    })
    if (res.ok) {
      const d = await res.json()
      if (d.success) {
        console.log('Statut intervention synchronisé avec KOTA Web:', id, newStatus)
      }
    }
  } catch (err: any) {
    console.log('Serveur KOTA non joignable (sauvegardé en local):', err.message)
  }

  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY)
    const list: Intervention[] = cached ? JSON.parse(cached) : []
    const found = list.find((i) => i.id === id)
    if (found) {
      found.status = newStatus
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list))
    }
  } catch {}

  return true
}

/**
 * Crée une intervention et la synchronise dans l'entreprise connectée sur KOTA Web
 */
export async function createIntervention(
  intervention: Omit<Intervention, 'id'>
): Promise<Intervention> {
  const [kotaApiUrl, headers] = await Promise.all([
    getKotaApiUrl(),
    getAuthHeaders({ 'Content-Type': 'application/json' }),
  ])

  try {
    const res = await fetch(`${kotaApiUrl}/api/mobile/planning`, {
      method: 'POST',
      headers,
      body: JSON.stringify(intervention),
    })
    if (res.ok) {
      const d = await res.json()
      if (d.success && d.intervention) {
        console.log('Intervention créée et transmise à KOTA Web:', d.intervention.id)
        return d.intervention
      }
    }
  } catch (err: any) {
    console.log('Erreur POST création KOTA Web (sauvegardé en local):', err.message)
  }

  const newItem: Intervention = {
    ...intervention,
    id: `mob-${Date.now()}`,
  }

  try {
    const cached = await AsyncStorage.getItem(CACHE_KEY)
    const list: Intervention[] = cached ? JSON.parse(cached) : []
    list.unshift(newItem)
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list))
  } catch {}

  return newItem
}
