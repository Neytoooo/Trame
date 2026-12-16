import React from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Platform,
} from 'react-native'
import { colors, fonts } from '../theme/colors'
import { Intervention, InterventionStatus } from '../types/planning'
import {
  Clock,
  MapPin,
  Building,
  User,
  Navigation,
  CheckCircle2,
  PlayCircle,
} from 'lucide-react-native'

interface InterventionCardProps {
  intervention: Intervention
  onStatusChange: (id: string, newStatus: InterventionStatus) => void
}

export default function InterventionCard({
  intervention,
  onStatusChange,
}: InterventionCardProps) {
  const openGPS = () => {
    if (!intervention.address) return
    const encoded = encodeURIComponent(intervention.address)
    const url = Platform.select({
      ios: `maps:0,0?q=${encoded}`,
      android: `geo:0,0?q=${encoded}`,
      default: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
    })
    Linking.openURL(url || `https://www.google.com/maps/search/?api=1&query=${encoded}`)
  }

  const cycleStatus = () => {
    if (intervention.status === 'planifie') {
      onStatusChange(intervention.id, 'en_cours')
    } else if (intervention.status === 'en_cours') {
      onStatusChange(intervention.id, 'termine')
    } else {
      onStatusChange(intervention.id, 'planifie')
    }
  }

  const getStatusMeta = (status: InterventionStatus) => {
    switch (status) {
      case 'planifie':
        return {
          label: 'Planifié',
          color: colors.statusPlanifie,
          bg: 'rgba(56, 189, 248, 0.12)',
          border: 'rgba(56, 189, 248, 0.28)',
          icon: Clock,
        }
      case 'en_cours':
        return {
          label: 'En cours',
          color: colors.statusEnCours,
          bg: 'rgba(245, 158, 11, 0.12)',
          border: 'rgba(245, 158, 11, 0.28)',
          icon: PlayCircle,
        }
      case 'termine':
        return {
          label: 'Terminé',
          color: colors.statusTermine,
          bg: 'rgba(16, 185, 129, 0.12)',
          border: 'rgba(16, 185, 129, 0.28)',
          icon: CheckCircle2,
        }
    }
  }

  const statusMeta = getStatusMeta(intervention.status)
  const StatusIcon = statusMeta.icon

  return (
    <View style={[styles.card, { borderLeftColor: statusMeta.color }]}>
      {/* En-tête : Créneau horaire & Statut cliquable */}
      <View style={styles.headerRow}>
        <View style={styles.timeBadge}>
          <Clock size={12} color={colors.gold} />
          <Text style={styles.timeText}>
            {intervention.startTime} – {intervention.endTime}
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.statusPill,
            { backgroundColor: statusMeta.bg, borderColor: statusMeta.border },
          ]}
          onPress={cycleStatus}
          activeOpacity={0.75}
        >
          <StatusIcon size={12} color={statusMeta.color} />
          <Text style={[styles.statusText, { color: statusMeta.color }]}>
            {statusMeta.label}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Titre de la mission */}
      <Text style={styles.title}>{intervention.title}</Text>

      {/* Chantier & Client */}
      <View style={styles.metaRow}>
        <Building size={13} color={colors.textMuted} />
        <Text style={styles.chantierName} numberOfLines={1}>
          {intervention.chantierName}
        </Text>
        {intervention.clientName ? (
          <>
            <Text style={styles.bullet}>•</Text>
            <Text style={styles.clientName} numberOfLines={1}>
              {intervention.clientName}
            </Text>
          </>
        ) : null}
      </View>

      {/* Adresse & GPS */}
      {intervention.address ? (
        <View style={styles.addressContainer}>
          <View style={styles.addressLeft}>
            <MapPin size={13} color={colors.textMuted} style={{ marginTop: 2 }} />
            <Text style={styles.addressText} numberOfLines={2}>
              {intervention.address}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.gpsButton}
            onPress={openGPS}
            activeOpacity={0.75}
          >
            <Navigation size={12} color={colors.cyan} />
            <Text style={styles.gpsButtonText}>GPS</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Consignes / Notes */}
      {intervention.notes ? (
        <View style={styles.notesBox}>
          <Text style={styles.notesText}>{intervention.notes}</Text>
        </View>
      ) : null}

      {/* Pied de carte */}
      <View style={styles.footerRow}>
        <View style={styles.techWrapper}>
          <User size={12} color={colors.textMuted} />
          <Text style={styles.techText} numberOfLines={1}>
            {intervention.technicien}
          </Text>
        </View>
        <TouchableOpacity onPress={cycleStatus} activeOpacity={0.7}>
          <Text style={styles.toggleHintText}>Changer statut ↻</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3.5,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceElevated,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  timeText: {
    color: colors.text,
    fontFamily: fonts.mono,
    fontSize: 11,
    fontWeight: '700',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 21,
    marginBottom: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  chantierName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  bullet: {
    color: colors.textMuted,
  },
  clientName: {
    color: colors.textSecondary,
    fontSize: 12,
    flexShrink: 1,
  },
  addressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  addressLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  addressText: {
    flex: 1,
    flexShrink: 1,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    flexShrink: 0,
  },
  gpsButtonText: {
    color: colors.cyan,
    fontSize: 11,
    fontWeight: '700',
  },
  notesBox: {
    backgroundColor: colors.surfaceHighlight,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  notesText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  techWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  techText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  toggleHintText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
})
