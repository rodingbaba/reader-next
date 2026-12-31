import {
  getUserPreferences,
  saveUserPreferences,
  type DeviceProfilePreferences,
  type SharedPreferences,
  type UserPreferencesPatch,
  type UserPreferencesPayload,
} from '../api/userPreferences'
import {
  getDeviceProfile,
  profileScopedKey,
  readProfileStorage,
  writeProfileStorage,
  type DeviceProfile,
} from './deviceProfile'

export const PREFERENCES_SYNCED_EVENT = 'reader:user-preferences-synced'

export const PREF_STORAGE_KEYS = {
  // Shared keys
  sourceSubscriptions: 'reader-source-subscriptions',
  enabledUnreadBadgeBooks: 'enabledUnreadBadgeBooks',
  enabledAiPanelBooks: 'enabledAiPanelBooks',
  searchPreferences: 'reader-search-preferences',
  exploreLastSelection: 'reader_explore_last_selection_v1',
  statsDurationFilter: 'reader_stats_duration_filter',

  // Profile-scoped base keys
  themeBase: 'theme',
  shelfLayoutBase: 'reader_shelf_layout',
  shelfSortBase: 'reader_shelf_sort_by',
  exploreViewModeBase: 'reader_explore_view_mode',
  readConfigBase: 'readConfig',
  readerThemeIndexBase: 'reader-themeIndex',
  readerIsNightBase: 'reader-isNight',
  customThemePanelBase: 'reader_custom_theme_panel_expanded',
} as const

export const ALL_SYNCED_LOCAL_STORAGE_KEYS: string[] = [
  // Shared
  PREF_STORAGE_KEYS.sourceSubscriptions,
  PREF_STORAGE_KEYS.enabledUnreadBadgeBooks,
  PREF_STORAGE_KEYS.enabledAiPanelBooks,
  PREF_STORAGE_KEYS.searchPreferences,
  PREF_STORAGE_KEYS.exploreLastSelection,
  PREF_STORAGE_KEYS.statsDurationFilter,
  // Legacy keys kept for backwards compatibility
  'theme',
  'readConfig',
  'reader-themeIndex',
  'reader-isNight',
  'reader_custom_theme_panel_expanded',
  'reader_shelf_sort_by',
  'reader_explore_view_mode',
  // Desktop & Mobile scoped keys
  ...(['desktop', 'mobile'] as DeviceProfile[]).flatMap((profile) => [
    profileScopedKey(PREF_STORAGE_KEYS.themeBase, profile),
    profileScopedKey(PREF_STORAGE_KEYS.shelfLayoutBase, profile),
    profileScopedKey(PREF_STORAGE_KEYS.shelfSortBase, profile),
    profileScopedKey(PREF_STORAGE_KEYS.exploreViewModeBase, profile),
    profileScopedKey(PREF_STORAGE_KEYS.readConfigBase, profile),
    profileScopedKey(PREF_STORAGE_KEYS.readerThemeIndexBase, profile),
    profileScopedKey(PREF_STORAGE_KEYS.readerIsNightBase, profile),
    profileScopedKey(PREF_STORAGE_KEYS.customThemePanelBase, profile),
  ]),
]

const SYNC_DEBOUNCE_MS = 800

let hasSyncedFromServer = false
let syncInFlight: Promise<UserPreferencesPayload | null> | null = null
let pendingPatch: UserPreferencesPatch = {}
let flushTimer: ReturnType<typeof setTimeout> | null = null

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function mergeModuleRecord<T extends Record<string, any>>(base: T, patch: T): T {
  const next: Record<string, any> = { ...base }
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue
    if (
      v !== null &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      next[k] !== null &&
      typeof next[k] === 'object' &&
      !Array.isArray(next[k])
    ) {
      next[k] = { ...next[k], ...v }
    } else {
      next[k] = v
    }
  }
  return next as T
}

function mergePatch(base: UserPreferencesPatch, incoming: UserPreferencesPatch): UserPreferencesPatch {
  const next: UserPreferencesPatch = { ...base }
  if (incoming.shared) {
    next.shared = mergeModuleRecord(next.shared || {}, incoming.shared)
  }
  if (incoming.profiles) {
    const profiles: Partial<Record<DeviceProfile, DeviceProfilePreferences>> = { ...(next.profiles || {}) }
    for (const profile of ['desktop', 'mobile'] as DeviceProfile[]) {
      const incomingProfile = incoming.profiles[profile]
      if (incomingProfile) {
        profiles[profile] = mergeModuleRecord(profiles[profile] || {}, incomingProfile)
      }
    }
    next.profiles = profiles
  }
  return next
}

function hasAnyPatchContent(patch: UserPreferencesPatch): boolean {
  const hasShared = !!patch.shared && Object.keys(patch.shared).length > 0
  const hasProfiles =
    !!patch.profiles &&
    (['desktop', 'mobile'] as DeviceProfile[]).some(
      (p) => !!patch.profiles?.[p] && Object.keys(patch.profiles[p] || {}).length > 0,
    )
  return hasShared || hasProfiles
}

function applySharedToLocalStorage(shared?: SharedPreferences) {
  if (!shared) return
  try {
    if (shared.source && Array.isArray(shared.source.subscriptions)) {
      localStorage.setItem(
        PREF_STORAGE_KEYS.sourceSubscriptions,
        JSON.stringify(shared.source.subscriptions),
      )
    }
    if (shared.shelf) {
      if (Array.isArray(shared.shelf.enabledUnreadBadgeBooks)) {
        localStorage.setItem(
          PREF_STORAGE_KEYS.enabledUnreadBadgeBooks,
          JSON.stringify(shared.shelf.enabledUnreadBadgeBooks),
        )
      }
      if (Array.isArray(shared.shelf.enabledAiPanelBooks)) {
        localStorage.setItem(
          PREF_STORAGE_KEYS.enabledAiPanelBooks,
          JSON.stringify(shared.shelf.enabledAiPanelBooks),
        )
      }
    }
    if (shared.search && typeof shared.search === 'object') {
      localStorage.setItem(PREF_STORAGE_KEYS.searchPreferences, JSON.stringify(shared.search))
    }
    if (shared.explore?.lastSelection?.sourceUrl) {
      localStorage.setItem(
        PREF_STORAGE_KEYS.exploreLastSelection,
        JSON.stringify(shared.explore.lastSelection),
      )
    }
    if (
      shared.stats?.durationFilter === 'all' ||
      shared.stats?.durationFilter === 'top10' ||
      shared.stats?.durationFilter === 'top30'
    ) {
      localStorage.setItem(PREF_STORAGE_KEYS.statsDurationFilter, shared.stats.durationFilter)
    }
  } catch {
    // ignore storage errors
  }
}

function applyProfileToLocalStorage(profile: DeviceProfile, prefs?: DeviceProfilePreferences) {
  if (!prefs) return
  const currentProfile = getDeviceProfile()
  try {
    if (prefs.theme === 'light' || prefs.theme === 'dark') {
      writeProfileStorage(
        PREF_STORAGE_KEYS.themeBase,
        prefs.theme,
        profile,
        profile === currentProfile ? 'theme' : undefined,
      )
    }
    if (prefs.shelf) {
      if (prefs.shelf.layout) {
        writeProfileStorage(PREF_STORAGE_KEYS.shelfLayoutBase, prefs.shelf.layout, profile)
      }
      if (prefs.shelf.sortBy) {
        writeProfileStorage(
          PREF_STORAGE_KEYS.shelfSortBase,
          prefs.shelf.sortBy,
          profile,
          profile === currentProfile ? PREF_STORAGE_KEYS.shelfSortBase : undefined,
        )
      }
    }
    if (prefs.explore?.viewMode === 'grid' || prefs.explore?.viewMode === 'list') {
      writeProfileStorage(
        PREF_STORAGE_KEYS.exploreViewModeBase,
        prefs.explore.viewMode,
        profile,
        profile === currentProfile ? PREF_STORAGE_KEYS.exploreViewModeBase : undefined,
      )
    }
    if (prefs.reader) {
      if (prefs.reader.readConfig && typeof prefs.reader.readConfig === 'object') {
        writeProfileStorage(
          PREF_STORAGE_KEYS.readConfigBase,
          JSON.stringify(prefs.reader.readConfig),
          profile,
          profile === currentProfile ? PREF_STORAGE_KEYS.readConfigBase : undefined,
        )
      }
      if (typeof prefs.reader.themeIndex === 'number' && !Number.isNaN(prefs.reader.themeIndex)) {
        writeProfileStorage(
          PREF_STORAGE_KEYS.readerThemeIndexBase,
          String(prefs.reader.themeIndex),
          profile,
          profile === currentProfile ? PREF_STORAGE_KEYS.readerThemeIndexBase : undefined,
        )
      }
      if (typeof prefs.reader.isNight === 'boolean') {
        writeProfileStorage(
          PREF_STORAGE_KEYS.readerIsNightBase,
          String(prefs.reader.isNight),
          profile,
          profile === currentProfile ? PREF_STORAGE_KEYS.readerIsNightBase : undefined,
        )
      }
      if (typeof prefs.reader.customThemePanelExpanded === 'boolean') {
        writeProfileStorage(
          PREF_STORAGE_KEYS.customThemePanelBase,
          String(prefs.reader.customThemePanelExpanded),
          profile,
          profile === currentProfile ? PREF_STORAGE_KEYS.customThemePanelBase : undefined,
        )
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function collectLocalPreferencesSnapshot(options: { includeBothProfiles?: boolean } = {}): UserPreferencesPatch {
  const shared: SharedPreferences = {}
  const subscriptions = safeParseJson<unknown[]>(localStorage.getItem(PREF_STORAGE_KEYS.sourceSubscriptions))
  if (Array.isArray(subscriptions) && subscriptions.length > 0) {
    shared.source = { subscriptions }
  }

  const unreadBooks = safeParseJson<string[]>(localStorage.getItem(PREF_STORAGE_KEYS.enabledUnreadBadgeBooks))
  const aiBooks = safeParseJson<string[]>(localStorage.getItem(PREF_STORAGE_KEYS.enabledAiPanelBooks))
  if ((Array.isArray(unreadBooks) && unreadBooks.length > 0) || (Array.isArray(aiBooks) && aiBooks.length > 0)) {
    shared.shelf = {
      ...(Array.isArray(unreadBooks) ? { enabledUnreadBadgeBooks: unreadBooks } : {}),
      ...(Array.isArray(aiBooks) ? { enabledAiPanelBooks: aiBooks } : {}),
    }
  }

  const searchPref = safeParseJson<SharedPreferences['search']>(
    localStorage.getItem(PREF_STORAGE_KEYS.searchPreferences),
  )
  if (searchPref && typeof searchPref === 'object') {
    shared.search = searchPref
  }

  const lastSelection = safeParseJson<{ sourceUrl?: string; categoryUrl?: string }>(
    localStorage.getItem(PREF_STORAGE_KEYS.exploreLastSelection),
  )
  if (lastSelection?.sourceUrl) {
    shared.explore = {
      lastSelection: {
        sourceUrl: lastSelection.sourceUrl,
        categoryUrl: lastSelection.categoryUrl || '',
      },
    }
  }

  const statsFilter = localStorage.getItem(PREF_STORAGE_KEYS.statsDurationFilter)
  if (statsFilter === 'all' || statsFilter === 'top10' || statsFilter === 'top30') {
    shared.stats = { durationFilter: statsFilter }
  }

  const currentProfile = getDeviceProfile()
  const targetProfiles: DeviceProfile[] = options.includeBothProfiles
    ? ['desktop', 'mobile']
    : [currentProfile]

  const profiles: Partial<Record<DeviceProfile, DeviceProfilePreferences>> = {}
  for (const profile of targetProfiles) {
    const allowLegacyFallback = profile === currentProfile
    const prof: DeviceProfilePreferences = {}

    const theme = readProfileStorage(
      PREF_STORAGE_KEYS.themeBase,
      profile,
      allowLegacyFallback ? PREF_STORAGE_KEYS.themeBase : undefined,
    )
    if (theme === 'light' || theme === 'dark') {
      prof.theme = theme
    }

    const layout = readProfileStorage(PREF_STORAGE_KEYS.shelfLayoutBase, profile)
    const sortBy = readProfileStorage(
      PREF_STORAGE_KEYS.shelfSortBase,
      profile,
      allowLegacyFallback ? PREF_STORAGE_KEYS.shelfSortBase : undefined,
    )
    if (layout || sortBy) {
      prof.shelf = {
        ...(layout ? { layout: layout as any } : {}),
        ...(sortBy ? { sortBy: sortBy as any } : {}),
      }
    }

    const viewMode = readProfileStorage(
      PREF_STORAGE_KEYS.exploreViewModeBase,
      profile,
      allowLegacyFallback ? PREF_STORAGE_KEYS.exploreViewModeBase : undefined,
    )
    if (viewMode === 'grid' || viewMode === 'list') {
      prof.explore = { viewMode }
    }

    const readConfig = safeParseJson<Record<string, unknown>>(
      readProfileStorage(
        PREF_STORAGE_KEYS.readConfigBase,
        profile,
        allowLegacyFallback ? PREF_STORAGE_KEYS.readConfigBase : undefined,
      ),
    )
    const themeIndexRaw = readProfileStorage(
      PREF_STORAGE_KEYS.readerThemeIndexBase,
      profile,
      allowLegacyFallback ? PREF_STORAGE_KEYS.readerThemeIndexBase : undefined,
    )
    const isNightRaw = readProfileStorage(
      PREF_STORAGE_KEYS.readerIsNightBase,
      profile,
      allowLegacyFallback ? PREF_STORAGE_KEYS.readerIsNightBase : undefined,
    )
    const customPanelRaw = readProfileStorage(
      PREF_STORAGE_KEYS.customThemePanelBase,
      profile,
      allowLegacyFallback ? PREF_STORAGE_KEYS.customThemePanelBase : undefined,
    )

    if (readConfig || themeIndexRaw !== null || isNightRaw !== null || customPanelRaw !== null) {
      const reader: DeviceProfilePreferences['reader'] = {}
      if (readConfig) reader.readConfig = readConfig
      if (themeIndexRaw !== null && !Number.isNaN(parseInt(themeIndexRaw, 10))) {
        reader.themeIndex = parseInt(themeIndexRaw, 10)
      }
      if (isNightRaw !== null) reader.isNight = isNightRaw === 'true'
      if (customPanelRaw !== null) reader.customThemePanelExpanded = customPanelRaw === 'true'
      prof.reader = reader
    }

    if (Object.keys(prof).length > 0) {
      profiles[profile] = prof
    }
  }

  const patch: UserPreferencesPatch = {}
  if (Object.keys(shared).length > 0) patch.shared = shared
  if (Object.keys(profiles).length > 0) patch.profiles = profiles
  return patch
}

function broadcastPreferencesSynced(payload: UserPreferencesPayload | null) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(PREFERENCES_SYNCED_EVENT, { detail: payload }))
}

export function subscribePreferencesSynced(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  const handler = () => listener()
  window.addEventListener(PREFERENCES_SYNCED_EVENT, handler)
  return () => window.removeEventListener(PREFERENCES_SYNCED_EVENT, handler)
}

export function isUserPreferencesSynced(): boolean {
  return hasSyncedFromServer
}

export function resetUserPreferencesSyncState(): void {
  hasSyncedFromServer = false
  syncInFlight = null
  pendingPatch = {}
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
}

export function queueUserPreferencesPatch(patch: UserPreferencesPatch): void {
  if (!hasAnyPatchContent(patch)) return
  pendingPatch = mergePatch(pendingPatch, patch)
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(() => {
    flushTimer = null
    const payload = pendingPatch
    pendingPatch = {}
    if (!hasAnyPatchContent(payload)) return
    saveUserPreferences(payload).catch((e) => {
      console.warn('Sync user preferences failed:', e)
    })
  }, SYNC_DEBOUNCE_MS)
}

export async function syncUserPreferencesFromServer(): Promise<UserPreferencesPayload | null> {
  if (syncInFlight) return syncInFlight
  syncInFlight = (async () => {
    try {
      const serverData = await getUserPreferences()
      hasSyncedFromServer = true
      if (serverData && (serverData.shared || serverData.profiles)) {
        applySharedToLocalStorage(serverData.shared)
        applyProfileToLocalStorage('desktop', serverData.profiles?.desktop)
        applyProfileToLocalStorage('mobile', serverData.profiles?.mobile)
        broadcastPreferencesSynced(serverData)
        return serverData
      }

      // Server has no preferences yet: bootstrap from non-empty local preferences
      const localPatch = collectLocalPreferencesSnapshot({ includeBothProfiles: true })
      if (hasAnyPatchContent(localPatch)) {
        const saved = await saveUserPreferences(localPatch).catch(() => null)
        return saved
      }
      return null
    } catch (e) {
      console.warn('Init user preferences failed:', e)
      return null
    } finally {
      syncInFlight = null
    }
  })()
  return syncInFlight
}

export async function pushAllLocalPreferencesToServer(): Promise<void> {
  const snapshot = collectLocalPreferencesSnapshot({ includeBothProfiles: true })
  if (!hasAnyPatchContent(snapshot)) return
  await saveUserPreferences(snapshot)
}
