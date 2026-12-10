// Native-shell glue (Capacitor). Every export is safe to call on the web too.
import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { Preferences } from '@capacitor/preferences'

export const APP_VERSION: string = __APP_VERSION__

// same key as SAVE_KEY in game/state.ts (not imported: state.ts imports this file)
const KEY = 'nookhatch.save'
const BACKUP_KEYS = [KEY, KEY + '.prev']

export const isNative = (): boolean => Capacitor.isNativePlatform()

/** The OS can wipe WebView localStorage under storage pressure; restore the save from native Preferences before the game loads it. */
export async function hydrateSave(): Promise<void> {
  if (!isNative()) return
  try {
    if (localStorage.getItem(KEY)) return
    for (const k of BACKUP_KEYS) {
      const { value } = await Preferences.get({ key: k })
      if (value) localStorage.setItem(k, value)
    }
  } catch {
    // no backup or storage blocked: start from whatever localStorage has
  }
}

/** Mirror a just-written save (and its .prev) into native Preferences. Fire-and-forget. */
export function backupSave(json: string): void {
  if (!isNative()) return
  Preferences.set({ key: KEY, value: json }).catch(() => {})
  const prev = localStorage.getItem(KEY + '.prev')
  if (prev) Preferences.set({ key: KEY + '.prev', value: prev }).catch(() => {})
}

/** Drop the native backup (Settings > reset), or hydrateSave would bring the old save back. */
export async function clearSaveBackup(): Promise<void> {
  if (!isNative()) return
  await Promise.all(BACKUP_KEYS.map((k) => Preferences.remove({ key: k }).catch(() => {})))
}

const STYLE = { light: ImpactStyle.Light, medium: ImpactStyle.Medium, heavy: ImpactStyle.Heavy }
const BUZZ_MS = { light: 10, medium: 25, heavy: 50 }

/** One haptic tap. Callers check the player's haptics setting. */
export function haptic(kind: 'light' | 'medium' | 'heavy'): void {
  if (isNative()) Haptics.impact({ style: STYLE[kind] }).catch(() => {})
  else navigator.vibrate?.(BUZZ_MS[kind])
}
