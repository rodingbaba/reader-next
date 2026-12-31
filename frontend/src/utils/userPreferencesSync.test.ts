import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const getUserPreferencesMock = vi.fn()
const saveUserPreferencesMock = vi.fn()

vi.mock('../api/userPreferences', () => ({
  getUserPreferences: (...args: any[]) => getUserPreferencesMock(...args),
  saveUserPreferences: (...args: any[]) => saveUserPreferencesMock(...args),
}))

import {
  PREF_STORAGE_KEYS,
  queueUserPreferencesPatch,
  resetUserPreferencesSyncState,
  subscribePreferencesSynced,
  syncUserPreferencesFromServer,
} from './userPreferencesSync'
import { profileScopedKey } from './deviceProfile'

describe('userPreferencesSync (desktop/mobile profile isolation)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    resetUserPreferencesSyncState()
    getUserPreferencesMock.mockReset()
    saveUserPreferencesMock.mockReset()
    saveUserPreferencesMock.mockResolvedValue(null)
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1280,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('hydrates desktop, mobile and shared preferences independently without cross-profile contamination', async () => {
    const syncedListener = vi.fn()
    const unsubscribe = subscribePreferencesSynced(syncedListener)

    getUserPreferencesMock.mockResolvedValue({
      version: 2,
      updatedAt: 1700000000000,
      shared: {
        source: { subscriptions: [{ name: 'SubA', url: 'https://sub.test/a.json' }] },
        shelf: {
          enabledUnreadBadgeBooks: ['book-a'],
          enabledAiPanelBooks: ['book-b'],
        },
        search: { scope: 'group', group: '玄幻', sourceUrl: '' },
        explore: { lastSelection: { sourceUrl: 's1', categoryUrl: 'c1' } },
        stats: { durationFilter: 'top10' },
      },
      profiles: {
        desktop: {
          theme: 'light',
          shelf: { layout: 'grid-4', sortBy: 'name' },
          explore: { viewMode: 'grid' },
          reader: { readConfig: { fontSize: 22, pageWidth: 920 }, themeIndex: 2, isNight: false },
        },
        mobile: {
          theme: 'dark',
          shelf: { layout: 'list', sortBy: 'updated' },
          explore: { viewMode: 'list' },
          reader: { readConfig: { fontSize: 17, readMethod: '左右翻页' }, themeIndex: 0, isNight: true },
        },
      },
    })

    await syncUserPreferencesFromServer()
    unsubscribe()

    expect(syncedListener).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(profileScopedKey(PREF_STORAGE_KEYS.shelfLayoutBase, 'desktop'))).toBe('grid-4')
    expect(localStorage.getItem(profileScopedKey(PREF_STORAGE_KEYS.shelfLayoutBase, 'mobile'))).toBe('list')
    expect(localStorage.getItem(profileScopedKey(PREF_STORAGE_KEYS.shelfSortBase, 'desktop'))).toBe('name')
    expect(localStorage.getItem(profileScopedKey(PREF_STORAGE_KEYS.shelfSortBase, 'mobile'))).toBe('updated')
    expect(
      JSON.parse(localStorage.getItem(profileScopedKey(PREF_STORAGE_KEYS.readConfigBase, 'desktop')) || '{}'),
    ).toMatchObject({ fontSize: 22, pageWidth: 920 })
    expect(
      JSON.parse(localStorage.getItem(profileScopedKey(PREF_STORAGE_KEYS.readConfigBase, 'mobile')) || '{}'),
    ).toMatchObject({ fontSize: 17, readMethod: '左右翻页' })
    expect(localStorage.getItem(PREF_STORAGE_KEYS.statsDurationFilter)).toBe('top10')
    expect(JSON.parse(localStorage.getItem(PREF_STORAGE_KEYS.enabledUnreadBadgeBooks) || '[]')).toEqual(['book-a'])
  })

  it('debounces and merges partial patches without clobbering sibling fields', () => {
    queueUserPreferencesPatch({
      profiles: {
        desktop: {
          shelf: { layout: 'grid-3' },
        },
      },
    })
    queueUserPreferencesPatch({
      profiles: {
        desktop: {
          shelf: { sortBy: 'updated' },
        },
      },
      shared: {
        stats: { durationFilter: 'top30' },
      },
    })

    expect(saveUserPreferencesMock).not.toHaveBeenCalled()
    vi.advanceTimersByTime(900)

    expect(saveUserPreferencesMock).toHaveBeenCalledTimes(1)
    expect(saveUserPreferencesMock).toHaveBeenCalledWith({
      profiles: {
        desktop: {
          shelf: { layout: 'grid-3', sortBy: 'updated' },
        },
      },
      shared: {
        stats: { durationFilter: 'top30' },
      },
    })
  })
})
