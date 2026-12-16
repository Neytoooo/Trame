import React, { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
} from 'react-native'
import { colors, fonts } from '../theme/colors'
import { Intervention, InterventionStatus } from '../types/planning'
import InterventionCard from '../components/InterventionCard'
import {
  fetchPlanningInterventions,
  updateInterventionStatus,
  createIntervention,
} from '../services/planningService'
import { Plus, Calendar, Check, X, HardHat, Building2 } from 'lucide-react-native'

interface PlanningScreenProps {
  onSyncRefresh?: (isOffline: boolean) => void
}

export default function PlanningScreen({ onSyncRefresh }: PlanningScreenProps) {
  const [interventions, setInterventions] = useState<Intervention[]>([])
  const [chantiers, setChantiers] = useState<
    Array<{ id: string; name: string; address: string; clientName: string }>
  >([])
  const [refreshing, setRefreshing] = useState(false)
  const [selectedDayOffset, setSelectedDayOffset] = useState<number>(0)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const [newTitle, setNewTitle] = useState('')
  const [newDate, setNewDate] = useState('')
  const [newChantier, setNewChantier] = useState('')
  const [newClient, setNewClient] = useState('')
  const [newAddress, setNewAddress] = useState('')
  const [newStartTime, setNewStartTime] = useState('08:30')
  const [newEndTime, setNewEndTime] = useState('12:00')
  const [newNotes, setNewNotes] = useState('')

  const loadData = async (silent = false) => {
    if (!silent) setRefreshing(true)
    const { interventions: data, chantiers: chList, isOffline } =
      await fetchPlanningInterventions()
    setInterventions(data)
    if (chList && chList.length > 0) setChantiers(chList)
    if (!silent) setRefreshing(false)
    if (onSyncRefresh) onSyncRefresh(isOffline)
  }

  useEffect(() => {
    loadData(false)
    const interval = setInterval(() => loadData(true), 12000)
    return () => clearInterval(interval)
  }, [])

  const daysList = useMemo(() => {
    const list = []
    const today = new Date()
    for (let i = 0; i < 7; i++) {
      const d = new Date(today)
      d.setDate(today.getDate() + i)
      const dayName = d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')
      const dayNum = d.getDate()
      const dateKey = d.toISOString().split('T')[0]
      list.push({
        offset: i,
        name: i === 0 ? 'Auj.' : dayName.charAt(0).toUpperCase() + dayName.slice(1),
        dayNum,
        dateKey,
      })
    }
    return list
  }, [])

  const selectedDateKey = daysList[selectedDayOffset]?.dateKey

  const filteredInterventions = useMemo(
    () => interventions.filter((i) => i.date === selectedDateKey),
    [interventions, selectedDateKey]
  )

  const countByDate = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of interventions) {
      map.set(item.date, (map.get(item.date) || 0) + 1)
    }
    return map
  }, [interventions])

  const stats = useMemo(() => {
    const total = filteredInterventions.length
    const done = filteredInterventions.filter((i) => i.status === 'termine').length
    const inProgress = filteredInterventions.filter((i) => i.status === 'en_cours').length
    return { total, done, inProgress }
  }, [filteredInterventions])

  const handleStatusChange = async (id: string, newStatus: InterventionStatus) => {
    setInterventions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: newStatus } : item))
    )
    await updateInterventionStatus(id, newStatus)
  }

  const openCreateModal = () => {
    setNewDate(selectedDateKey || new Date().toISOString().split('T')[0])
    setIsModalOpen(true)
  }

  const selectExistingChantier = (ch: {
    name: string
    address: string
    clientName: string
  }) => {
    setNewChantier(ch.name)
    setNewAddress(ch.address)
    setNewClient(ch.clientName)
  }

  const handleCreate = async () => {
    if (!newTitle.trim()) {
      Alert.alert('Erreur', 'Veuillez saisir un intitulé de mission.')
      return
    }

    const targetDate =
      newDate.trim() || selectedDateKey || new Date().toISOString().split('T')[0]

    const created = await createIntervention({
      title: newTitle.trim(),
      chantierName: newChantier.trim() || 'Chantier KOTA',
      clientName: newClient.trim() || 'Client',
      address: newAddress.trim() || '',
      technicien: 'Moi (Mobile)',
      zone: 'Chantier',
      date: targetDate,
      startTime: newStartTime,
      endTime: newEndTime,
      color: 'indigo',
      status: 'planifie',
      notes: newNotes.trim() || '',
    })

    setInterventions((prev) => [created, ...prev])
    setIsModalOpen(false)
    setNewTitle('')
    setNewChantier('')
    setNewClient('')
    setNewAddress('')
    setNewNotes('')

    const matchingOffset = daysList.findIndex((d) => d.dateKey === targetDate)
    if (matchingOffset !== -1) setSelectedDayOffset(matchingOffset)
  }

  return (
    <View style={styles.container}>
      {/* Ruban horizontal des 7 prochains jours */}
      <View style={styles.daysWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.daysScroll}
        >
          {daysList.map((day) => {
            const isSelected = selectedDayOffset === day.offset
            const dayCount = countByDate.get(day.dateKey) || 0
            return (
              <TouchableOpacity
                key={day.offset}
                style={[styles.dayCard, isSelected && styles.dayCardSelected]}
                onPress={() => setSelectedDayOffset(day.offset)}
                activeOpacity={0.75}
              >
                <Text
                  style={[styles.dayCardName, isSelected && styles.dayCardNameSelected]}
                >
                  {day.name}
                </Text>
                <Text style={[styles.dayCardNum, isSelected && styles.dayCardNumSelected]}>
                  {day.dayNum}
                </Text>
                <View
                  style={[
                    styles.dayDot,
                    {
                      backgroundColor:
                        dayCount > 0
                          ? isSelected
                            ? colors.gold
                            : colors.primary
                          : 'transparent',
                    },
                  ]}
                />
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </View>

      {/* Résumé du jour + bouton Ajouter */}
      <View style={styles.statsRow}>
        <View style={styles.flexText}>
          <Text style={styles.statsCount}>
            {stats.total} intervention{stats.total > 1 ? 's' : ''}
          </Text>
          <Text style={styles.statsSub}>
            {stats.done} terminée(s) • {stats.inProgress} en cours
          </Text>
        </View>

        <TouchableOpacity
          style={styles.addButton}
          onPress={openCreateModal}
          activeOpacity={0.85}
        >
          <Plus size={15} color={colors.white} />
          <Text style={styles.addButtonText}>Ajouter</Text>
        </TouchableOpacity>
      </View>

      {/* Liste des missions */}
      <ScrollView
        style={styles.listContainer}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(false)}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {filteredInterventions.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Calendar size={26} color={colors.gold} />
            </View>
            <Text style={styles.emptyTitle}>Journée libre</Text>
            <Text style={styles.emptySub}>
              Aucune intervention prévue ce jour. Ajoutez une mission ou synchronisez depuis KOTA Web.
            </Text>
            <TouchableOpacity
              style={styles.emptyAddButton}
              onPress={openCreateModal}
              activeOpacity={0.85}
            >
              <Plus size={15} color={colors.white} />
              <Text style={styles.emptyAddText}>Programmer une mission</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filteredInterventions.map((item) => (
            <InterventionCard
              key={item.id}
              intervention={item}
              onStatusChange={handleStatusChange}
            />
          ))
        )}
      </ScrollView>

      {/* Modal création rapide */}
      <Modal
        visible={isModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setIsModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <HardHat size={18} color={colors.gold} />
                <Text style={styles.modalTitle}>Nouvelle mission</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsModalOpen(false)}
                style={styles.closeBtn}
              >
                <X size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              <Text style={styles.inputLabel}>Intitulé *</Text>
              <TextInput
                style={styles.input}
                placeholder="Ex : Visite technique, pose toiture…"
                placeholderTextColor={colors.textMuted}
                value={newTitle}
                onChangeText={setNewTitle}
              />

              <Text style={styles.inputLabel}>Date *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {daysList.map((d) => (
                  <TouchableOpacity
                    key={d.dateKey}
                    style={[
                      styles.dateChip,
                      newDate === d.dateKey && styles.dateChipSelected,
                    ]}
                    onPress={() => setNewDate(d.dateKey)}
                  >
                    <Text
                      style={[
                        styles.dateChipText,
                        newDate === d.dateKey && styles.dateChipTextSelected,
                      ]}
                    >
                      {d.name} {d.dayNum}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.dateInputRow}>
                <Calendar size={14} color={colors.textMuted} />
                <TextInput
                  style={styles.dateInputText}
                  value={newDate}
                  onChangeText={setNewDate}
                  placeholder="AAAA-MM-JJ"
                  placeholderTextColor={colors.textMuted}
                />
              </View>

              {chantiers.length > 0 && (
                <View style={{ marginBottom: 12 }}>
                  <Text style={styles.inputSubLabel}>Chantiers existants</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipsRow}
                  >
                    {chantiers.map((ch) => (
                      <TouchableOpacity
                        key={ch.id}
                        style={[
                          styles.chantierChip,
                          newChantier === ch.name && styles.chantierChipSelected,
                        ]}
                        onPress={() => selectExistingChantier(ch)}
                      >
                        <Building2
                          size={12}
                          color={newChantier === ch.name ? colors.white : colors.textMuted}
                        />
                        <Text
                          style={[
                            styles.chantierChipText,
                            newChantier === ch.name && styles.chantierChipTextSelected,
                          ]}
                          numberOfLines={1}
                        >
                          {ch.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              <Text style={styles.inputLabel}>Chantier</Text>
              <TextInput
                style={styles.input}
                placeholder="Nom du chantier"
                placeholderTextColor={colors.textMuted}
                value={newChantier}
                onChangeText={setNewChantier}
              />

              <Text style={styles.inputLabel}>Client</Text>
              <TextInput
                style={styles.input}
                placeholder="Nom du client"
                placeholderTextColor={colors.textMuted}
                value={newClient}
                onChangeText={setNewClient}
              />

              <Text style={styles.inputLabel}>Adresse</Text>
              <TextInput
                style={styles.input}
                placeholder="Adresse complète"
                placeholderTextColor={colors.textMuted}
                value={newAddress}
                onChangeText={setNewAddress}
              />

              <View style={styles.timeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Début</Text>
                  <TextInput
                    style={styles.input}
                    value={newStartTime}
                    onChangeText={setNewStartTime}
                    placeholder="08:30"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Fin</Text>
                  <TextInput
                    style={styles.input}
                    value={newEndTime}
                    onChangeText={setNewEndTime}
                    placeholder="12:00"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>Consignes (optionnel)</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Accès, matériel à prévoir…"
                placeholderTextColor={colors.textMuted}
                value={newNotes}
                onChangeText={setNewNotes}
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setIsModalOpen(false)}
              >
                <Text style={styles.cancelButtonText}>Annuler</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.submitButton} onPress={handleCreate}>
                <Check size={15} color={colors.white} />
                <Text style={styles.submitButtonText}>Enregistrer</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flexText: {
    flex: 1,
    minWidth: 0,
  },
  daysWrapper: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 12,
    backgroundColor: colors.background,
  },
  daysScroll: {
    paddingHorizontal: 18,
    gap: 8,
  },
  dayCard: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    minWidth: 56,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dayCardSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayCardName: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
    marginBottom: 4,
  },
  dayCardNameSelected: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  dayCardNum: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.white,
  },
  dayCardNumSelected: {
    color: colors.white,
  },
  dayDot: {
    width: 5,
    height: 5,
    borderRadius: 99,
    marginTop: 4,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  statsCount: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  statsSub: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    flexShrink: 0,
  },
  addButtonText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  listContainer: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 28,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 42,
    paddingHorizontal: 24,
    marginTop: 6,
  },
  emptyIconCircle: {
    width: 58,
    height: 58,
    borderRadius: 19,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 14,
  },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  emptyAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: colors.primary,
    borderRadius: 12,
  },
  emptyAddText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'flex-end',
  },
  modalBox: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: colors.borderLight,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  modalBody: {
    padding: 20,
  },
  inputLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputSubLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: colors.white,
    fontSize: 13,
    marginBottom: 14,
  },
  chipsRow: {
    gap: 8,
    paddingBottom: 10,
  },
  dateChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dateChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dateChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  dateChipTextSelected: {
    color: colors.white,
    fontWeight: '700',
  },
  dateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  dateInputText: {
    flex: 1,
    paddingVertical: 10,
    color: colors.white,
    fontFamily: fonts.mono,
    fontSize: 13,
  },
  chantierChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chantierChipSelected: {
    backgroundColor: colors.primaryGlow,
    borderColor: colors.primary,
  },
  chantierChipText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    maxWidth: 130,
  },
  chantierChipTextSelected: {
    color: colors.white,
    fontWeight: '700',
  },
  timeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  textArea: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  cancelButton: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  cancelButtonText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  submitButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
})
