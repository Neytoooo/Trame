import React, { useState, useEffect } from 'react'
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
} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { colors, fonts } from '../theme/colors'
import { DepotPhoto, DepotPhotoCategory } from '../types/depot'
import {
  uploadPhotoToDepot,
  getRecentDevisReferences,
  getLocalDepotPhotos,
} from '../services/depotService'
import {
  Camera,
  Image as ImageIcon,
  CheckCircle,
  Trash2,
  Tag,
  FolderArchive,
} from 'lucide-react-native'

const CATEGORIES: Array<{ key: DepotPhotoCategory; label: string; color: string }> = [
  { key: 'constat', label: 'Constat / État', color: colors.primary },
  { key: 'avant_travaux', label: 'Avant travaux', color: colors.warning },
  { key: 'en_cours', label: 'En cours', color: colors.cyan },
  { key: 'apres_travaux', label: 'Réception', color: colors.success },
  { key: 'releve_technique', label: 'Relevé technique', color: '#818CF8' },
  { key: 'autre', label: 'Autre', color: colors.textSecondary },
]

export default function DepotScreen() {
  const [selectedImage, setSelectedImage] = useState<{ uri: string; base64: string } | null>(null)
  const [devisRef, setDevisRef] = useState('')
  const [category, setCategory] = useState<DepotPhotoCategory>('constat')
  const [notes, setNotes] = useState('')
  const [isUploading, setIsUploading] = useState(false)
  const [recentDevisList, setRecentDevisList] = useState<Array<{ reference: string; label: string }>>([])
  const [uploadedPhotos, setUploadedPhotos] = useState<DepotPhoto[]>([])
  const [lastUploaded, setLastUploaded] = useState<DepotPhoto | null>(null)

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    const [refs, photos] = await Promise.all([
      getRecentDevisReferences(),
      getLocalDepotPhotos(),
    ])
    setRecentDevisList(refs)
    setUploadedPhotos(photos)
  }

  const takePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert(
          'Permission requise',
          "L'accès à l'appareil photo est nécessaire pour prendre des photos de chantier."
        )
        return
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.65,
        base64: true,
      })

      if (!result.canceled && result.assets[0]?.base64) {
        setSelectedImage({
          uri: result.assets[0].uri,
          base64: result.assets[0].base64,
        })
        setLastUploaded(null)
      }
    } catch (err: any) {
      Alert.alert('Erreur appareil photo', err.message)
    }
  }

  const pickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Permission requise', "L'accès à la galerie est requis.")
        return
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.65,
        base64: true,
      })

      if (!result.canceled && result.assets[0]?.base64) {
        setSelectedImage({
          uri: result.assets[0].uri,
          base64: result.assets[0].base64,
        })
        setLastUploaded(null)
      }
    } catch (err: any) {
      Alert.alert('Erreur galerie', err.message)
    }
  }

  const handleUpload = async () => {
    if (!selectedImage) {
      Alert.alert('Photo requise', 'Prenez une photo ou sélectionnez-en une dans la galerie.')
      return
    }

    setIsUploading(true)
    try {
      const res = await uploadPhotoToDepot({
        imageBase64: selectedImage.base64,
        devisReference: devisRef.trim() || undefined,
        category,
        title: devisRef ? `Photo Devis ${devisRef.toUpperCase()}` : 'Photo de chantier',
        notes: notes.trim() || undefined,
      })

      if (res.success && res.photo) {
        setLastUploaded(res.photo)
        setSelectedImage(null)
        setNotes('')
        loadData()
      } else {
        Alert.alert('Erreur', res.error || "Impossible d'envoyer la photo.")
      }
    } catch (e: any) {
      Alert.alert('Erreur', e.message || 'Une erreur est survenue.')
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Confirmation dernière photo */}
      {lastUploaded && (
        <View style={styles.successBanner}>
          <CheckCircle size={18} color={colors.success} style={{ flexShrink: 0 }} />
          <View style={styles.flexText}>
            <Text style={styles.successTitle}>Photo envoyée au Dépôt KOTA</Text>
            <Text style={styles.successSub}>
              {lastUploaded.devis_reference
                ? `Rattachée au devis ${lastUploaded.devis_reference}`
                : 'Disponible immédiatement sur votre espace Web'}
            </Text>
          </View>
        </View>
      )}

      {/* ÉTAPE 1 : CAPTURE PHOTO */}
      <View style={styles.card}>
        <View style={styles.stepHeader}>
          <View style={styles.stepBadge}>
            <Text style={styles.stepBadgeText}>1</Text>
          </View>
          <View style={styles.flexText}>
            <Text style={styles.cardTitle}>Capturer le cliché</Text>
            <Text style={styles.cardSub}>
              Synchronisé en direct dans votre Dépôt KOTA Web
            </Text>
          </View>
        </View>

        {selectedImage ? (
          <View style={styles.previewContainer}>
            <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} />
            <TouchableOpacity
              style={styles.removeBtn}
              onPress={() => setSelectedImage(null)}
              activeOpacity={0.8}
            >
              <Trash2 size={14} color={colors.white} />
              <Text style={styles.removeBtnText}>Changer</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.buttonsRow}>
            <TouchableOpacity
              style={styles.photoButtonPrimary}
              onPress={takePhoto}
              activeOpacity={0.85}
            >
              <Camera size={22} color={colors.white} />
              <Text style={styles.buttonTextPrimary}>Appareil photo</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.photoButtonSecondary}
              onPress={pickImage}
              activeOpacity={0.85}
            >
              <ImageIcon size={20} color={colors.text} />
              <Text style={styles.buttonTextSecondary}>Galerie</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* ÉTAPE 2 : CLASSEMENT & ENVOI */}
      <View style={styles.card}>
        <View style={styles.stepHeader}>
          <View style={styles.stepBadge}>
            <Text style={styles.stepBadgeText}>2</Text>
          </View>
          <View style={styles.flexText}>
            <Text style={styles.cardTitle}>Relier & classer</Text>
            <Text style={styles.cardSub}>
              Associez la photo à un devis pour la retrouver en un clic
            </Text>
          </View>
        </View>

        <Text style={styles.label}>Référence du devis (optionnel)</Text>
        <View style={styles.inputRow}>
          <Tag size={15} color={colors.textMuted} style={{ flexShrink: 0 }} />
          <TextInput
            style={styles.inputField}
            value={devisRef}
            onChangeText={setDevisRef}
            placeholder="Ex : DEV-2026-0001"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
          />
        </View>

        {recentDevisList.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {recentDevisList.slice(0, 6).map((d) => {
              const isSelected = devisRef === d.reference
              return (
                <TouchableOpacity
                  key={d.reference}
                  style={[styles.chip, isSelected && styles.chipSelected]}
                  onPress={() => setDevisRef(isSelected ? '' : d.reference)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>
                    {d.reference}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </ScrollView>
        )}

        <Text style={[styles.label, { marginTop: 14 }]}>Type de cliché</Text>
        <View style={styles.catGrid}>
          {CATEGORIES.map((cat) => {
            const isSelected = category === cat.key
            return (
              <TouchableOpacity
                key={cat.key}
                style={[
                  styles.catButton,
                  isSelected && {
                    borderColor: cat.color,
                    backgroundColor: `${cat.color}1F`,
                  },
                ]}
                onPress={() => setCategory(cat.key)}
                activeOpacity={0.75}
              >
                <View style={[styles.catDot, { backgroundColor: cat.color }]} />
                <Text
                  style={[
                    styles.catButtonText,
                    isSelected && { color: colors.white, fontWeight: '700' },
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>

        <Text style={[styles.label, { marginTop: 14 }]}>Observations (optionnel)</Text>
        <TextInput
          style={styles.textArea}
          value={notes}
          onChangeText={setNotes}
          placeholder="Détails du relevé, zone, cotes ou anomalie…"
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={3}
        />

        <TouchableOpacity
          style={[
            styles.submitButton,
            (!selectedImage || isUploading) && styles.submitButtonDisabled,
          ]}
          onPress={handleUpload}
          disabled={!selectedImage || isUploading}
          activeOpacity={0.85}
        >
          {isUploading ? (
            <ActivityIndicator size="small" color={colors.white} />
          ) : (
            <>
              <FolderArchive size={17} color={colors.white} />
              <Text style={styles.submitButtonText} numberOfLines={1}>
                {devisRef
                  ? `Envoyer vers ${devisRef.toUpperCase()}`
                  : 'Envoyer au Dépôt KOTA'}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* DERNIÈRES PHOTOS */}
      {uploadedPhotos.length > 0 && (
        <View style={styles.card}>
          <View style={styles.stepHeader}>
            <View style={styles.iconBox}>
              <FolderArchive size={16} color={colors.gold} />
            </View>
            <View style={styles.flexText}>
              <Text style={styles.cardTitle}>Récemment envoyées</Text>
              <Text style={styles.cardSub}>
                {uploadedPhotos.length} photo{uploadedPhotos.length > 1 ? 's' : ''} synchronisée
                {uploadedPhotos.length > 1 ? 's' : ''}
              </Text>
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {uploadedPhotos.slice(0, 8).map((photo) => (
              <View key={photo.id} style={styles.galleryItem}>
                <Image source={{ uri: photo.image_url }} style={styles.galleryThumb} />
                {photo.devis_reference ? (
                  <View style={styles.galleryBadge}>
                    <Text style={styles.galleryBadgeText} numberOfLines={1}>
                      {photo.devis_reference}
                    </Text>
                  </View>
                ) : null}
              </View>
            ))}
          </ScrollView>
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
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(16, 185, 129, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.28)',
  },
  successTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.success,
  },
  successSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  stepBadge: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: colors.primaryGlow,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepBadgeText: {
    color: colors.white,
    fontFamily: fonts.mono,
    fontSize: 13,
    fontWeight: '800',
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
  },
  cardSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  buttonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  photoButtonPrimary: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 15,
    borderRadius: 14,
  },
  buttonTextPrimary: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 13,
  },
  photoButtonSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.surfaceElevated,
    paddingVertical: 15,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  buttonTextSecondary: {
    color: colors.text,
    fontWeight: '600',
    fontSize: 13,
  },
  previewContainer: {
    position: 'relative',
    height: 195,
    borderRadius: 15,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  previewImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  removeBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(7, 11, 18, 0.82)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  removeBtnText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 7,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  inputField: {
    flex: 1,
    paddingVertical: 11,
    color: colors.white,
    fontFamily: fonts.mono,
    fontSize: 13,
    fontWeight: '600',
  },
  chipsRow: {
    paddingTop: 10,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: {
    backgroundColor: colors.primaryGlow,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: fonts.mono,
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextSelected: {
    color: colors.white,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catDot: {
    width: 7,
    height: 7,
    borderRadius: 99,
  },
  catButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  textArea: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    color: colors.white,
    fontSize: 13,
    minHeight: 74,
    textAlignVertical: 'top',
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    marginTop: 16,
  },
  submitButtonDisabled: {
    opacity: 0.45,
  },
  submitButtonText: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 13,
    flexShrink: 1,
  },
  galleryItem: {
    position: 'relative',
    width: 92,
    height: 92,
    borderRadius: 13,
    overflow: 'hidden',
    marginRight: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  galleryThumb: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  galleryBadge: {
    position: 'absolute',
    bottom: 5,
    left: 5,
    right: 5,
    backgroundColor: 'rgba(7, 11, 18, 0.82)',
    borderRadius: 5,
    paddingVertical: 2,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  galleryBadgeText: {
    fontFamily: fonts.mono,
    fontSize: 8,
    fontWeight: '700',
    color: colors.gold,
  },
})
