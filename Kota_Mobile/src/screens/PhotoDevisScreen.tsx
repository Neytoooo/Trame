import React, { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { colors, fonts } from '../theme/colors'
import { ExtractedDevisData, CreatedDevisSummary } from '../types/devis'
import { analyzePhotoAndCreateDevis } from '../services/aiDevisService'
import { getKotaApiUrl } from '../config/env'
import {
  Camera,
  Image as ImageIcon,
  Sparkles,
  CheckCircle,
  Trash2,
  RefreshCw,
  ExternalLink,
  FileSpreadsheet,
} from 'lucide-react-native'

interface PhotoDevisScreenProps {
  onDevisCreated?: (devis: CreatedDevisSummary) => void
}

export default function PhotoDevisScreen({ onDevisCreated }: PhotoDevisScreenProps) {
  const [selectedImage, setSelectedImage] = useState<{ uri: string; base64: string } | null>(null)
  const [additionalNotes, setAdditionalNotes] = useState('')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [extractedData, setExtractedData] = useState<ExtractedDevisData | null>(null)
  const [createdSummary, setCreatedSummary] = useState<CreatedDevisSummary | null>(null)

  const takePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert(
          'Permission requise',
          "L'accès à l'appareil photo est nécessaire pour photographier vos notes."
        )
        return
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
        base64: true,
      })

      if (!result.canceled && result.assets[0]?.base64) {
        setSelectedImage({
          uri: result.assets[0].uri,
          base64: result.assets[0].base64,
        })
        setExtractedData(null)
        setCreatedSummary(null)
      }
    } catch (err: any) {
      Alert.alert('Erreur appareil photo', err.message)
    }
  }

  const pickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Permission requise', "L'accès à la galerie photos est requis.")
        return
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
        base64: true,
      })

      if (!result.canceled && result.assets[0]?.base64) {
        setSelectedImage({
          uri: result.assets[0].uri,
          base64: result.assets[0].base64,
        })
        setExtractedData(null)
        setCreatedSummary(null)
      }
    } catch (err: any) {
      Alert.alert('Erreur galerie', err.message)
    }
  }

  const handleAnalyze = async () => {
    if (!selectedImage && !additionalNotes.trim()) {
      Alert.alert(
        'Contenu requis',
        'Prenez en photo vos notes de chantier ou saisissez une description.'
      )
      return
    }

    setIsAnalyzing(true)
    try {
      const res = await analyzePhotoAndCreateDevis(
        selectedImage?.base64 || '',
        'image/jpeg',
        additionalNotes
      )

      if (res.success && res.devis) {
        setCreatedSummary(res.devis)
        if (res.extracted) setExtractedData(res.extracted)
        if (onDevisCreated) onDevisCreated(res.devis)
      } else {
        Alert.alert(
          "Erreur d'analyse",
          res.error || "Impossible d'extraire les informations du devis."
        )
      }
    } catch (e: any) {
      Alert.alert('Erreur', e.message || 'Une erreur est survenue.')
    } finally {
      setIsAnalyzing(false)
    }
  }

  const openOnWeb = async () => {
    if (!createdSummary?.webEditUrl) return
    const kotaApiUrl = await getKotaApiUrl()
    Linking.openURL(`${kotaApiUrl}${createdSummary.webEditUrl}`)
  }

  const resetForm = () => {
    setSelectedImage(null)
    setExtractedData(null)
    setCreatedSummary(null)
    setAdditionalNotes('')
  }

  const computedTotalHT = React.useMemo(() => {
    if (!extractedData?.items) return createdSummary?.totalHT || 0
    return extractedData.items.reduce(
      (acc, item) => acc + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0),
      0
    )
  }, [extractedData, createdSummary])

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Résultat créé & synchronisé */}
      {createdSummary && (
        <View style={styles.successCard}>
          <View style={styles.cardHeader}>
            <View style={styles.successIcon}>
              <CheckCircle size={20} color={colors.success} />
            </View>
            <View style={styles.flexText}>
              <Text style={styles.successTitle}>Devis créé & synchronisé</Text>
              <Text style={styles.successSub} numberOfLines={2}>
                Réf. {createdSummary.reference} • Disponible sur KOTA Web
              </Text>
            </View>
          </View>

          <View style={styles.kpiStrip}>
            <View style={styles.kpiCell}>
              <Text style={styles.kpiLabel}>Client</Text>
              <Text style={styles.kpiVal} numberOfLines={1}>
                {createdSummary.clientName}
              </Text>
            </View>
            <View style={styles.kpiCell}>
              <Text style={styles.kpiLabel}>Total HT</Text>
              <Text style={[styles.kpiVal, { color: colors.success }]}>
                {createdSummary.totalHT.toLocaleString('fr-FR')} €
              </Text>
            </View>
            <View style={styles.kpiCell}>
              <Text style={styles.kpiLabel}>Postes</Text>
              <Text style={styles.kpiVal}>{createdSummary.itemsCount}</Text>
            </View>
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.webButton} onPress={openOnWeb} activeOpacity={0.85}>
              <ExternalLink size={15} color={colors.white} />
              <Text style={styles.webButtonText}>Ouvrir sur Web</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.resetButton} onPress={resetForm} activeOpacity={0.75}>
              <RefreshCw size={14} color={colors.textSecondary} />
              <Text style={styles.resetButtonText}>Nouveau</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Carte principale capture + notes */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.iconCircle}>
            <Camera size={18} color={colors.gold} />
          </View>
          <View style={styles.flexText}>
            <Text style={styles.cardTitle}>Notes & métrés terrain</Text>
            <Text style={styles.cardSub}>
              Photographiez votre calepin ou décrivez les travaux à chiffrer
            </Text>
          </View>
        </View>

        {selectedImage ? (
          <View style={styles.imageWrapper}>
            <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} resizeMode="cover" />
            <TouchableOpacity
              style={styles.retakeBtn}
              onPress={() => setSelectedImage(null)}
              activeOpacity={0.8}
            >
              <Trash2 size={13} color={colors.white} />
              <Text style={styles.retakeBtnText}>Changer</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.captureRow}>
            <TouchableOpacity
              style={styles.captureMainBtn}
              onPress={takePhoto}
              activeOpacity={0.85}
            >
              <Camera size={22} color={colors.white} />
              <Text style={styles.captureMainText}>Prendre une photo</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.captureSecBtn}
              onPress={pickImage}
              activeOpacity={0.85}
            >
              <ImageIcon size={20} color={colors.text} />
              <Text style={styles.captureSecText}>Galerie</Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={styles.inputLabel}>Précisions ou description (optionnel)</Text>
        <TextInput
          style={styles.textInput}
          placeholder="Ex : M. Martin, 14 rue Victor Hugo — Peinture salon 45 m² et pose parquet chêne…"
          placeholderTextColor={colors.textMuted}
          value={additionalNotes}
          onChangeText={setAdditionalNotes}
          multiline
          numberOfLines={4}
        />

        <TouchableOpacity
          style={[
            styles.generateBtn,
            (isAnalyzing || (!selectedImage && !additionalNotes.trim())) && styles.btnDisabled,
          ]}
          onPress={handleAnalyze}
          disabled={isAnalyzing || (!selectedImage && !additionalNotes.trim())}
          activeOpacity={0.85}
        >
          {isAnalyzing ? (
            <>
              <ActivityIndicator color={colors.white} size="small" />
              <Text style={styles.generateBtnText}>Génération du devis…</Text>
            </>
          ) : (
            <>
              <Sparkles size={17} color={colors.white} />
              <Text style={styles.generateBtnText}>Générer le devis IA</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Détail des lignes extraites */}
      {extractedData && (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.successIcon}>
              <FileSpreadsheet size={18} color={colors.success} />
            </View>
            <View style={styles.flexText}>
              <Text style={styles.cardTitle}>Postes chiffrés</Text>
              <Text style={styles.cardSub}>
                {extractedData.project_name} • {extractedData.client_name}
              </Text>
            </View>
          </View>

          <View style={styles.itemsList}>
            {extractedData.items.map((item, idx) => (
              <View key={idx} style={styles.itemRow}>
                <View style={styles.flexText}>
                  <Text style={styles.itemDesc}>{item.description}</Text>
                  <Text style={styles.itemDetails}>
                    {item.quantity} {item.unit} × {item.unit_price} € HT (TVA {item.tva}%)
                  </Text>
                </View>
                <Text style={styles.itemTotal}>
                  {((item.quantity || 0) * (item.unit_price || 0)).toLocaleString('fr-FR')} €
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total HT estimé</Text>
            <Text style={styles.totalValue}>
              {computedTotalHT.toLocaleString('fr-FR')} € HT
            </Text>
          </View>
        </View>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: 18,
    paddingBottom: 36,
    gap: 16,
  },
  flexText: {
    flex: 1,
    minWidth: 0,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  successCard: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.28)',
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  successIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardTitle: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  cardSub: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  successTitle: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  successSub: {
    color: colors.success,
    fontSize: 12,
    marginTop: 2,
    fontWeight: '600',
  },
  kpiStrip: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  kpiCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  kpiLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 3,
  },
  kpiVal: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  webButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  webButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.surface,
  },
  resetButtonText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  imageWrapper: {
    position: 'relative',
    borderRadius: 15,
    overflow: 'hidden',
    height: 195,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  retakeBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(7, 11, 18, 0.82)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  retakeBtnText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '600',
  },
  captureRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  captureMainBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 15,
  },
  captureMainText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  captureSecBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 14,
    paddingVertical: 15,
  },
  captureSecText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  inputLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 7,
  },
  textInput: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    padding: 12,
    color: colors.white,
    fontSize: 13,
    textAlignVertical: 'top',
    minHeight: 84,
    marginBottom: 14,
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 15,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  generateBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  itemsList: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 6,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemDesc: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  itemDetails: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  itemTotal: {
    color: colors.gold,
    fontFamily: fonts.mono,
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 0,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  totalLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  totalValue: {
    color: colors.success,
    fontSize: 17,
    fontWeight: '900',
  },
})
