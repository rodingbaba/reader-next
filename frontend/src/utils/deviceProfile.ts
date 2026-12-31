import { isNativeApp } from './nativeBridge'

export type DeviceProfile = 'desktop' | 'mobile'

export const MOBILE_PROFILE_BREAKPOINT = 768

export function getDeviceProfile(): DeviceProfile {
  if (isNativeApp()) return 'mobile'
  if (typeof window !== 'undefined' && window.innerWidth <= MOBILE_PROFILE_BREAKPOINT) {
    return 'mobile'
  }
  return 'desktop'
}

export function profileScopedKey(baseKey: string, profile: DeviceProfile = getDeviceProfile()): string {
  return `${baseKey}_${profile}`
}

export function readProfileStorage(
  baseKey: string,
  profile: DeviceProfile = getDeviceProfile(),
  legacyKey?: string,
): string | null {
  try {
    const scoped = localStorage.getItem(profileScopedKey(baseKey, profile))
    if (scoped !== null) return scoped
    if (legacyKey) {
      const legacy = localStorage.getItem(legacyKey)
      if (legacy !== null) return legacy
    }
  } catch {
    // ignore storage errors
  }
  return null
}

export function writeProfileStorage(
  baseKey: string,
  value: string,
  profile: DeviceProfile = getDeviceProfile(),
  mirrorLegacyKey?: string,
): void {
  try {
    localStorage.setItem(profileScopedKey(baseKey, profile), value)
    if (mirrorLegacyKey && profile === getDeviceProfile()) {
      localStorage.setItem(mirrorLegacyKey, value)
    }
  } catch {
    // ignore storage errors
  }
}
