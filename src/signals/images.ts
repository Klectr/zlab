import { signal } from "kiru"
import { Card, CardTypes } from "../types"
import { canvasDimentsion, focusedItem } from "."
import {
  backupCorruptStoredValue,
  canonicalImageContents,
  claimLoadedCardId,
  clampCardEntryToCanvas,
  isValidCardEntry,
  stripUnknownCardFields,
  persistHealedLoadedStore,
} from "../utils/localStorage"
import { createId } from "../utils/createId"

export type ImageCardType = Card<CardTypes.IMAGES>

const images = signal<Record<ImageCardType["id"], ImageCardType>>({})

function loadLocalStorage(): boolean {
  let raw: string | null = null
  try {
    raw = localStorage.getItem("images")
    const parsed = JSON.parse(raw ?? "{}")
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      images.value = {}
      if (raw === null) return false
      const backedUp = backupCorruptStoredValue("images", raw)
      persistHealedLoadedStore(CardTypes.IMAGES, images, raw)
      if (!backedUp) backupCorruptStoredValue("images", raw)
      return true
    }
    images.value = parsed
    let droppedAny = false
    let rekeyedAny = false
    for (const [key, entry] of Object.entries(images.value)) {
      if (!isValidCardEntry(entry, false, key, true, CardTypes.IMAGES)) {
        delete images.value[key]
        droppedAny = true
        continue
      }
      stripUnknownCardFields(entry as unknown as Record<string, unknown>, false)
      clampCardEntryToCanvas(entry, canvasDimentsion.value)
      entry.contents = canonicalImageContents(entry.contents)
      entry.type = CardTypes.IMAGES
      const claimedId = claimLoadedCardId(key)
      if (claimedId !== key) {
        rekeyedAny = true
        entry.id = claimedId
        images.value[claimedId] = entry
        delete images.value[key]
      }
    }
    if (droppedAny && raw !== null) {
      const backedUp = backupCorruptStoredValue("images", raw)
      persistHealedLoadedStore(CardTypes.IMAGES, images, raw)
      if (!backedUp) backupCorruptStoredValue("images", raw)
      return true
    }
    if (droppedAny || rekeyedAny) persistHealedLoadedStore(CardTypes.IMAGES, images, raw)
    return false
  } catch {
    images.value = {}
    if (raw === null) return false
    const backedUp = backupCorruptStoredValue("images", raw)
    persistHealedLoadedStore(CardTypes.IMAGES, images, raw)
    if (!backedUp) backupCorruptStoredValue("images", raw)
    return true
  }
}

function addImage(data: Omit<ImageCardType, "id">) {
  const newCard = {
    ...data,
    id: createId(),
  }
  images.value[newCard.id] = newCard
  images.notify()
  focusedItem.value = newCard.id
  return newCard.id
}

function restoreImage(card: ImageCardType) {
  images.value[card.id] = card
  images.notify()
  focusedItem.value = card.id
}
function removeImage(id: ImageCardType["id"]) {
  delete images.value[id]
  images.notify()
  if (focusedItem.value === id) focusedItem.value = null
}
function updateImageProperty<K extends keyof ImageCardType>(
  id: ImageCardType["id"],
  property: K,
  data: ImageCardType[K]
) {
  if (!(id in images.value)) return
  const newData = {
    ...images.value[id],
    [property]: data,
  }
  images.value[id] = newData
  images.notify()
}

export default {
  images,
  addImage,
  removeImage,
  restoreImage,
  updateImageProperty,
  loadLocalStorage,
}
