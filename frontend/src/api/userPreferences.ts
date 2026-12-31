import http from './http'
import type { DeviceProfile } from '../utils/deviceProfile'

export interface SharedSourcePreferences {
  subscriptions?: unknown[]
}

export interface SharedShelfPreferences {
  enabledUnreadBadgeBooks?: string[]
  enabledAiPanelBooks?: string[]
}

export interface SharedSearchPreferences {
  scope?: 'all' | 'group' | 'source'
  group?: string
  sourceUrl?: string
}

export interface SharedExplorePreferences {
  lastSelection?: {
    sourceUrl: string
    categoryUrl: string
  }
}

export interface SharedStatsPreferences {
  durationFilter?: 'all' | 'top10' | 'top30'
}

export interface SharedPreferences {
  source?: SharedSourcePreferences
  shelf?: SharedShelfPreferences
  search?: SharedSearchPreferences
  explore?: SharedExplorePreferences
  stats?: SharedStatsPreferences
}

export interface ProfileShelfPreferences {
  layout?: 'list' | 'grid-3' | 'grid-4' | 'minimal'
  sortBy?: 'recent' | 'updated' | 'name'
}

export interface ProfileExplorePreferences {
  viewMode?: 'grid' | 'list'
}

export interface ProfileReaderPreferences {
  readConfig?: Record<string, unknown>
  themeIndex?: number
  isNight?: boolean
  customThemePanelExpanded?: boolean
}

export interface DeviceProfilePreferences {
  theme?: 'light' | 'dark'
  shelf?: ProfileShelfPreferences
  explore?: ProfileExplorePreferences
  reader?: ProfileReaderPreferences
}

export interface UserPreferencesPayload {
  version?: number
  updatedAt?: number
  shared?: SharedPreferences
  profiles?: Partial<Record<DeviceProfile, DeviceProfilePreferences>>
}

export type UserPreferencesPatch = Pick<UserPreferencesPayload, 'shared' | 'profiles'>

export function getUserPreferences(): Promise<UserPreferencesPayload | null> {
  return http.get('getUserPreferences').then((r: any) => r.data ?? null)
}

export function saveUserPreferences(patch: UserPreferencesPatch): Promise<UserPreferencesPayload | null> {
  return http.post('saveUserPreferences', patch).then((r: any) => r.data ?? null)
}
