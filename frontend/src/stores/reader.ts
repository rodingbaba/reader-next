import { invokeTTS, isNetworkOnline, isNativeApp } from '../utils/nativeBridge'
import { defineStore } from 'pinia'
import http from '../api/http'
import { ref, computed, reactive, watch } from 'vue'
import { useAppStore } from './app'
import { useBookshelfStore } from './bookshelf'
import { useAiBookStore } from './aiBook'
import {
  getChapterList,
  getBookContent,
  getShelfBook,
  saveBookProgress,
  setBookSource as apiSetBookSource,
  getCoverUrl,
} from '../api/bookshelf'
import {
  getBookmarks,
  saveBookmark,
  deleteBookmark as apiDeleteBookmark,
  deleteBookmarks as apiDeleteBookmarks,
} from '../api/bookmark'
import { getReplaceRules } from '../api/replaceRule'
import { getSpeechConfig, saveSpeechConfig as apiSaveSpeechConfig } from '../api/speechConfig'
import type { Book, BookChapter, Bookmark, ReplaceRule, SearchBook } from '../types'
import {
  getBrowserCachedChapter,
  setBrowserCachedChapter,
  setBrowserCachedChapterList,
  getBrowserCachedChapterList,
  restoreChapterListFromCacheRecords,
  cleanupOrphanChapters,
  getCoverMemoryCache,
} from '../utils/browserCache'
import { appLog } from '../utils/appLogger'
import { saveRecentReadBook, loadRecentReadBooks } from '../utils/recentBooks'
import {
  DEFAULT_OPENAI_BASE_URL,
  requestOpenAISpeechAudio,
} from '../utils/openaiSpeech'
import { requestHttpTtsAudio } from '../utils/httpTts'
import {
  getDeviceProfile,
  readProfileStorage,
  writeProfileStorage,
  type DeviceProfile,
} from '../utils/deviceProfile'
import {
  PREF_STORAGE_KEYS,
  queueUserPreferencesPatch,
  subscribePreferencesSynced,
} from '../utils/userPreferencesSync'

const READER_SESSION_KEY = 'reader-last-session'
const READER_READ_HISTORY_PREFIX = 'reader-read-history:'
const SERVER_PROGRESS_SCALE = 10000

interface PersistedReaderSession {
  book: Book
  chapters: BookChapter[]
  currentIndex: number
  chapterScrollProgress: number
  updatedAt: number
}

/* ─── Reading config type ─── */
export interface CustomColorTheme {
  body: string
  fontColor: string
}

export const CUSTOM_THEME_INDEX = 99

export interface ReadConfig {
  fontSize: number
  fontWeight: number
  fontFamily: string
  lineHeight: number
  paragraphSpacing: number
  firstLineIndent: boolean
  fontColor: string
  customTheme: CustomColorTheme
  pageWidth: number
  pageMode: 'auto' | 'mobile'
  readMethod: '上下滑动' | '左右翻页' | '上下滚动' | '上下滚动2'
  animateDuration: number
  autoPageMode: 'pixel' | 'paragraph'
  scrollPixel: number
  pageSpeed: number
  clickAction: 'next' | 'auto' | 'fullscreen_next' | 'none'
  selectAction: 'popup' | 'ignore'
  chineseMode: 'simplified' | 'traditional'
  specialMode: 'normal' | 'simple'
  enablePreload: boolean
  showAiPanel: boolean
  enableChapterSummaryAuto: boolean
  aiPanelLayout: 'auto' | 'side'
  aiPanelSiderWidth: number
  aiPanelFontSize: number
  chapterSummaryKeyPointStyle: 'card' | 'list'
  aiPanelActiveTab: 'summary' | 'relationships' | 'map' | 'settings'
  marginTop: number
  marginBottom: number
  marginLeft: number
  marginRight: number
}

const defaultConfig: ReadConfig = {
  fontSize: 18,
  fontWeight: 400,
  fontFamily: 'system',
  lineHeight: 1.8,
  paragraphSpacing: 0.2,
  firstLineIndent: true,
  fontColor: '',
  customTheme: {
    body: '#dbcfb6',
    fontColor: '#2c2219',
  },
  pageWidth: 800,
  pageMode: 'auto',
  readMethod: '上下滑动',
  animateDuration: 300,
  autoPageMode: 'pixel',
  scrollPixel: 1,
  pageSpeed: 1000,
  clickAction: 'auto',
  selectAction: 'ignore',
  chineseMode: 'simplified',
  specialMode: 'normal',
  enablePreload: false,
  showAiPanel: true,
  enableChapterSummaryAuto: true,
  aiPanelLayout: 'auto',
  aiPanelSiderWidth: 360,
  aiPanelFontSize: 16,
  chapterSummaryKeyPointStyle: 'card',
  aiPanelActiveTab: 'summary',
  marginTop: 24,
  marginBottom: 24,
  marginLeft: 24,
  marginRight: 24,
}

function loadConfig(profile: DeviceProfile = getDeviceProfile()): ReadConfig {
  try {
    const saved = readProfileStorage(PREF_STORAGE_KEYS.readConfigBase, profile, 'readConfig')
    if (saved) return migrateLegacyReadConfig(JSON.parse(saved))
  } catch { /* ignore */ }
  return { ...defaultConfig }
}

function loadReaderThemeIndex(profile: DeviceProfile = getDeviceProfile()): number {
  const raw = readProfileStorage(PREF_STORAGE_KEYS.readerThemeIndexBase, profile, 'reader-themeIndex')
  const parsed = parseInt(raw || '0', 10)
  return Number.isNaN(parsed) ? 0 : parsed
}

function hasCustomSpeechConfig(cfg: SpeechConfig): boolean {
  return (
    cfg.httpTtsEngines.length > 0 ||
    cfg.provider !== defaultSpeechConfig.provider ||
    !!cfg.openaiApiKey.trim() ||
    (cfg.openaiBaseUrl.trim() !== '' && cfg.openaiBaseUrl.trim() !== defaultSpeechConfig.openaiBaseUrl) ||
    cfg.openaiModel !== defaultSpeechConfig.openaiModel ||
    cfg.openaiVoice !== defaultSpeechConfig.openaiVoice ||
    cfg.speechRate !== defaultSpeechConfig.speechRate ||
    cfg.speechPitch !== defaultSpeechConfig.speechPitch
  )
}

function migrateLegacyReadConfig(saved: Partial<ReadConfig> & Record<string, unknown>): ReadConfig {
  const normalized = { ...saved } as Record<string, unknown>
  if (normalized.showAiPanel === undefined && normalized.showChapterSummary !== undefined) {
    normalized.showAiPanel = normalized.showChapterSummary
  }
  if (normalized.aiPanelLayout === undefined && normalized.chapterSummaryLayout !== undefined) {
    normalized.aiPanelLayout = normalized.chapterSummaryLayout
  }
  if (normalized.aiPanelSiderWidth === undefined && normalized.chapterSummarySiderWidth !== undefined) {
    normalized.aiPanelSiderWidth = normalized.chapterSummarySiderWidth
  }
  if (normalized.aiPanelFontSize === undefined && normalized.chapterSummaryFontSize !== undefined) {
    normalized.aiPanelFontSize = normalized.chapterSummaryFontSize
  }
  if (normalized.aiPanelActiveTab === undefined && normalized.chapterSummaryActiveTab !== undefined) {
    normalized.aiPanelActiveTab = normalized.chapterSummaryActiveTab === 'content'
      ? 'summary'
      : normalized.chapterSummaryActiveTab
  }
  if (normalized.aiPanelActiveTab === 'content') {
    normalized.aiPanelActiveTab = 'summary'
  }
  if (!['summary', 'relationships', 'map', 'settings'].includes(String(normalized.aiPanelActiveTab || ''))) {
    normalized.aiPanelActiveTab = 'summary'
  }
  const merged = { ...defaultConfig, ...normalized } as ReadConfig
  merged.fontSize = normalizeNumber(merged.fontSize, defaultConfig.fontSize, 1)
  merged.fontWeight = normalizeNumber(merged.fontWeight, defaultConfig.fontWeight, 1)
  merged.lineHeight = normalizeNumber(merged.lineHeight, defaultConfig.lineHeight, 0.1)
  merged.paragraphSpacing = normalizeNumber(merged.paragraphSpacing, defaultConfig.paragraphSpacing, 0)
  merged.pageWidth = normalizeNumber(merged.pageWidth, defaultConfig.pageWidth, 1)
  merged.animateDuration = normalizeNumber(merged.animateDuration, defaultConfig.animateDuration, 0)
  merged.scrollPixel = normalizeNumber(merged.scrollPixel, defaultConfig.scrollPixel, 1)
  merged.pageSpeed = normalizeNumber(merged.pageSpeed, defaultConfig.pageSpeed, 1)
  merged.aiPanelSiderWidth = normalizeNumber(merged.aiPanelSiderWidth, defaultConfig.aiPanelSiderWidth, 1)
  merged.aiPanelFontSize = normalizeNumber(merged.aiPanelFontSize, defaultConfig.aiPanelFontSize, 1)
  merged.marginTop = normalizeNumber(merged.marginTop, defaultConfig.marginTop, 0)
  merged.marginBottom = normalizeNumber(merged.marginBottom, defaultConfig.marginBottom, 0)
  merged.marginLeft = normalizeNumber(merged.marginLeft, defaultConfig.marginLeft, 0)
  merged.marginRight = normalizeNumber(merged.marginRight, defaultConfig.marginRight, 0)
  if (!merged.customTheme || typeof merged.customTheme !== 'object') {
    merged.customTheme = { ...defaultConfig.customTheme }
  } else {
    merged.customTheme = {
      body: typeof merged.customTheme.body === 'string' && merged.customTheme.body ? merged.customTheme.body : defaultConfig.customTheme.body,
      fontColor: typeof merged.customTheme.fontColor === 'string' && merged.customTheme.fontColor ? merged.customTheme.fontColor : defaultConfig.customTheme.fontColor,
    }
  }
  return merged
}

function normalizeNumber(value: unknown, fallback: number, min = Number.NEGATIVE_INFINITY) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min ? value : fallback
}

/* ─── Theme presets ─── */
export interface ThemePreset {
  name: string
  body: string
  content: string
  fontColor: string
  popup: string
}

export const themePresets: ThemePreset[] = [
  { name: '默认', body: '#f5ede4', content: '#fff9f0', fontColor: '#333', popup: '#fff' },
  { name: '羊皮纸', body: '#dbcfb6', content: '#e2d6be', fontColor: '#2c2219', popup: '#fff' },
  { name: '纯白', body: '#ffffff', content: '#ffffff', fontColor: '#333', popup: '#fff' },
  { name: '琥珀', body: '#f5e6ce', content: '#faf0e4', fontColor: '#5b4636', popup: '#faf0e4' },
  { name: '薄荷', body: '#e0f0e8', content: '#eaf5ef', fontColor: '#2d4a3e', popup: '#eaf5ef' },
  { name: '天蓝', body: '#dce8f0', content: '#e8f0f6', fontColor: '#2c3e50', popup: '#e8f0f6' },
  { name: '粉白', body: '#f5e4e8', content: '#faf0f3', fontColor: '#4a2d36', popup: '#faf0f3' },
  { name: '浅灰', body: '#eaeaea', content: '#f5f5f5', fontColor: '#333', popup: '#f5f5f5' },
  { name: '暗灰', body: '#808080', content: '#999', fontColor: '#eee', popup: '#888' },
  { name: '暗夜', body: '#141414', content: '#16213e', fontColor: '#c8c8c8', popup: '#141414' },
]

/* ─── Font presets ─── */
export const fontPresets = [
  { label: '系统', value: 'system', family: '' },
  { label: '黑体', value: 'heiti', family: '"SimHei", "STHeiti", "Heiti SC", sans-serif' },
  { label: '楷体', value: 'kaiti', family: '"KaiTi", "STKaiti", "BiauKai", serif' },
  { label: '宋体', value: 'songti', family: '"SimSun", "STSong", "Songti SC", serif' },
  { label: '仿宋', value: 'fangsong', family: '"FangSong", "STFangsong", serif' },
]

interface TTSOptions {
  onStart?: () => void
  onEnd?: () => void
  onError?: (event?: SpeechSynthesisErrorEvent | Error) => void
}

interface PreloadedOpenAIAudio {
  key: string
  blob: Blob
  generation: number
}

const OPENAI_AUDIO_PRELOAD_LIMIT = 8

export type SpeechProvider = 'system' | 'openai' | 'http'
export type OpenAISpeechSource = 'browser' | 'server'
export type OpenAISpeechFormat = 'mp3' | 'wav' | 'opus' | 'flac' | 'pcm'
export type OpenAISpeechRequestMode = 'chunked' | 'merged'

export interface HttpTtsEngine {
  id: string
  name: string
  url: string
}

interface SpeechConfig {
  provider: SpeechProvider
  voiceName: string
  speechRate: number
  speechPitch: number
  stopAfterMinutes: number
  openaiSource: OpenAISpeechSource
  openaiBaseUrl: string
  openaiApiKey: string
  openaiModel: string
  openaiVoice: string
  openaiFormat: OpenAISpeechFormat
  openaiRequestMode: OpenAISpeechRequestMode
  httpTtsEngines: HttpTtsEngine[]
  httpTtsActiveId: string
  speakerConfigs?: Record<string, { preloadCount: number, gapReduction: number, speechRate: number }>
}

const defaultSpeechConfig: SpeechConfig = {
  provider: 'system',
  voiceName: '',
  speechRate: 1,
  speechPitch: 1,
  stopAfterMinutes: 0,
  openaiSource: 'browser',
  openaiBaseUrl: DEFAULT_OPENAI_BASE_URL,
  openaiApiKey: '',
  openaiModel: 'qwen-tts',
  openaiVoice: 'vivian',
  openaiFormat: 'mp3',
  openaiRequestMode: 'chunked',
  httpTtsEngines: [],
  httpTtsActiveId: '',
  speakerConfigs: {},
}

function loadSpeechConfig(): SpeechConfig {
  try {
    const saved = localStorage.getItem('reader-speechConfig')
    if (saved) return migrateSpeechConfig(JSON.parse(saved) as Partial<SpeechConfig>)
  } catch { /* ignore */ }
  return { ...defaultSpeechConfig }
}

function migrateSpeechConfig(saved: Partial<SpeechConfig>): SpeechConfig {
  const merged = { ...defaultSpeechConfig, ...saved }
  if (merged.provider !== 'system' && merged.provider !== 'openai' && merged.provider !== 'http') {
    merged.provider = defaultSpeechConfig.provider
  }
  if (merged.openaiSource !== 'browser' && merged.openaiSource !== 'server') {
    merged.openaiSource = defaultSpeechConfig.openaiSource
  }
  if (!['mp3', 'wav', 'opus', 'flac', 'pcm'].includes(merged.openaiFormat)) {
    merged.openaiFormat = defaultSpeechConfig.openaiFormat
  }
  if (merged.openaiRequestMode !== 'chunked' && merged.openaiRequestMode !== 'merged') {
    merged.openaiRequestMode = defaultSpeechConfig.openaiRequestMode
  }
  merged.speechRate = normalizeNumber(merged.speechRate, defaultSpeechConfig.speechRate, 0.5)
  merged.speechPitch = normalizeNumber(merged.speechPitch, defaultSpeechConfig.speechPitch, 0.5)
  merged.stopAfterMinutes = normalizeNumber(merged.stopAfterMinutes, defaultSpeechConfig.stopAfterMinutes, 0)
  if (!Array.isArray(merged.httpTtsEngines)) {
    merged.httpTtsEngines = defaultSpeechConfig.httpTtsEngines
  }
  if (typeof merged.httpTtsActiveId !== 'string') {
    merged.httpTtsActiveId = defaultSpeechConfig.httpTtsActiveId
  }
  return merged
}

function isSafariSpeechFallbackMode() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const vendor = navigator.vendor || ''
  const isAppleEngine = /Apple/i.test(vendor) || /iPhone|iPad|iPod/i.test(ua)
  return isAppleEngine && /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|EdgiOS|Firefox|FxiOS|OPR|OPT|SamsungBrowser|Android/i.test(ua)
}

export const useReaderStore = defineStore('reader', () => {
  type ReaderPanel = 'catalog' | 'settings' | 'bookshelf' | 'source' | 'bookmark' | 'rule' | 'cache' | null
  const appStore = useAppStore()
  const shelfStore = useBookshelfStore()
  const aiBookStore = useAiBookStore()

  const book = ref<Book | null>(null)
  const chapters = ref<BookChapter[]>([])
  const currentIndex = ref(0)
  const content = ref('')
  const loading = ref(false)
  const chaptersLoading = ref(false)
  const bookmarks = ref<Bookmark[]>([])
  const replaceRules = ref<ReplaceRule[]>([])
  const preloadedContent = ref<Map<number, string>>(new Map()) // index -> content
  const isAutoScrolling = ref(false)
  const chapterScrollProgress = ref(0)
  const readChapterKeys = ref<Set<string>>(new Set())
  const progressDirty = ref(false)
  const lastServerProgressKey = ref('')

  // ─── 跨源候选池缓存（按书名+作者维度缓存可用源，换源不丢失） ───
  const availableSourcesPool = ref<Map<string, SearchBook[]>>(new Map())

  function getBookSourcePoolKey(name?: string, author?: string): string {
    const n = (name || '').trim().toLowerCase()
    const a = (author || '').trim().toLowerCase().replace(/^(作者|原著|文)[:：]?/, '').replace(/(著|编著|写)$/, '')
    return `${n}::${a}`
  }

  function getCachedAvailableSources(name?: string, author?: string): SearchBook[] | null {
    const key = getBookSourcePoolKey(name || book.value?.name, author || book.value?.author)
    if (!key || key === '::') return null
    return availableSourcesPool.value.get(key) || null
  }

  function setCachedAvailableSources(candidates: SearchBook[], name?: string, author?: string) {
    const key = getBookSourcePoolKey(name || book.value?.name, author || book.value?.author)
    if (!key || key === '::') return
    availableSourcesPool.value.set(key, [...candidates])
  }

  function clearCachedAvailableSources(name?: string, author?: string) {
    const key = getBookSourcePoolKey(name || book.value?.name, author || book.value?.author)
    if (key && key !== '::') {
      availableSourcesPool.value.delete(key)
    }
  }

  // ─── 离线进度 Outbox 队列与调度器 ───
  // 断网时未发送成功的 saveBookProgress 存入本地队列，网络恢复后智能退避补推
  const OUTBOX_KEY = 'reader_progress_outbox'
  const OUTBOX_MAX = 200
  const OUTBOX_MAX_RETRY = 5
  let outboxFlushing = false
  let outboxTimer: ReturnType<typeof setTimeout> | null = null
  let outboxConsecutiveFailures = 0
  let lastOutboxAttemptTime = 0
  const OUTBOX_MIN_THROTTLE_MS = 10_000 // 10秒防抖冷却

  interface ProgressOutboxEntry {
    bookUrl: string
    index: number
    position: number
    ts: number
    retryCount: number
  }

  function loadOutbox(): ProgressOutboxEntry[] {
    try {
      const raw = localStorage.getItem(OUTBOX_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as ProgressOutboxEntry[]) : []
    } catch {
      return []
    }
  }

  function saveOutbox(entries: ProgressOutboxEntry[]) {
    try {
      const trimmed = entries.length > OUTBOX_MAX
        ? entries.slice(entries.length - OUTBOX_MAX)
        : entries
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(trimmed))
    } catch (e) {
      console.warn('saveOutbox 失败', e)
    }
  }

  function getBackoffDelay(failures: number): number {
    // 0次失败: 15s, 1次: 30s, 2次: 60s, 3次及以上: 封顶在 120s (2分钟)
    if (failures <= 0) return 15_000
    if (failures === 1) return 30_000
    if (failures === 2) return 60_000
    return 120_000
  }

  function clearOutboxTimer() {
    if (outboxTimer) {
      clearTimeout(outboxTimer)
      outboxTimer = null
    }
  }

  function scheduleOutboxFlush(forceDelay?: number) {
    clearOutboxTimer()
    // 门禁保护：真断网/飞行模式下完全不设置心跳定时器，绝无空转与电量消耗
    if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return
    }
    const entries = loadOutbox()
    if (entries.length === 0) return

    const delay = forceDelay ?? getBackoffDelay(outboxConsecutiveFailures)
    outboxTimer = setTimeout(() => {
      void flushProgressOutbox()
    }, delay)
  }

  /**
   * 机会主义同步（Opportunistic Sync）
   * 在看书翻页、跨章、切前台、离开阅读器时被调用。
   * 只要离线队列非空、网络在线且距离上次尝试超过 10 秒，顺带立即尝试一次！
   */
  function triggerOpportunisticOutboxSync() {
    if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) return
    const now = Date.now()
    if (now - lastOutboxAttemptTime < OUTBOX_MIN_THROTTLE_MS) return
    const entries = loadOutbox()
    if (entries.length === 0) return
    void flushProgressOutbox()
  }

  /**
   * 入队：按 bookUrl 单书覆盖去重，即使长时离线看书几小时，单书永远只占最新 1 条记录
   */
  function queueProgressToOutbox(payload: { bookUrl: string; index: number; position: number; ts?: number }) {
    const entries = loadOutbox()
    const now = payload.ts || Date.now()
    const existingIndex = entries.findIndex((e) => e.bookUrl === payload.bookUrl)
    const newEntry: ProgressOutboxEntry = {
      bookUrl: payload.bookUrl,
      index: payload.index,
      position: payload.position,
      ts: now,
      retryCount: 0,
    }
    if (existingIndex >= 0) {
      const existing = entries[existingIndex]
      const isNewDeeper = (payload.index > existing.index)
        || (payload.index === existing.index && payload.position >= existing.position)
        || (now >= existing.ts)
      if (isNewDeeper) {
        entries[existingIndex] = newEntry
      }
    } else {
      entries.push(newEntry)
    }
    saveOutbox(entries)
    scheduleOutboxFlush()
  }

  /**
   * 批量推送 Outbox 队列到服务端。
   * 串行推送（每条间隔 200ms），单批最多 20 条。
   */
  async function flushProgressOutbox(): Promise<void> {
    clearOutboxTimer()
    if (outboxFlushing) return
    if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) return

    const entries = loadOutbox()
    if (entries.length === 0) {
      outboxConsecutiveFailures = 0
      return
    }

    outboxFlushing = true
    lastOutboxAttemptTime = Date.now()
    let hasFailure = false

    try {
      const batch = entries.slice(0, 20)
      const remaining = entries.slice(20)
      const nextEntries = [...remaining]

      for (const entry of batch) {
        if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          nextEntries.push(entry)
          hasFailure = true
          break
        }
        try {
          await saveBookProgress({
            bookUrl: entry.bookUrl,
            index: entry.index,
            position: entry.position,
            ts: entry.ts,
          })
        } catch (error) {
          const isClientError = error && typeof error === 'object'
            && ('response' in error)
            && (error as { response?: { status?: number } }).response?.status
            && ((error as { response: { status: number } }).response.status >= 400
              && (error as { response: { status: number } }).response.status < 500)
          if (isClientError) {
            console.warn('Outbox 条目不可恢复，已跳过', entry, error)
          } else {
            hasFailure = true
            if (entry.retryCount < OUTBOX_MAX_RETRY) {
              nextEntries.push({ ...entry, retryCount: entry.retryCount + 1 })
            } else {
              console.warn('Outbox 条目重试上限，已丢弃', entry)
            }
          }
        }
        await new Promise((r) => setTimeout(r, 200))
      }
      saveOutbox(nextEntries)

      if (hasFailure) {
        outboxConsecutiveFailures++
      } else {
        outboxConsecutiveFailures = 0
      }

      if (nextEntries.length > 0) {
        scheduleOutboxFlush()
      }
    } finally {
      outboxFlushing = false
    }
  }

  // 多源事件监听驱动
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      outboxConsecutiveFailures = 0
      void flushProgressOutbox()
    })
    window.addEventListener('reader-flush-outbox', () => {
      outboxConsecutiveFailures = 0
      void flushProgressOutbox()
    })
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          triggerOpportunisticOutboxSync()
        }
      })
    }
  }

  const currentChapter = computed(() => chapters.value[currentIndex.value] || null)
  const currentChapterDisplayTitle = computed(() => {
    const ch = currentChapter.value
    if (!ch) return ''
    if (ch.volume) {
      const vol = ch.volume.trim()
      const title = ch.title.trim()
      if (vol && title && !title.includes(vol) && !vol.includes(title)) {
        return `${vol} · ${title}`
      }
    }
    return ch.title
  })
  const hasNext = computed(() => currentIndex.value < chapters.value.length - 1)
  const hasPrev = computed(() => currentIndex.value > 0)

  const readingProgress = computed(() => {
    if (chapters.value.length === 0) return '0%'
    const progress = ((currentIndex.value + chapterScrollProgress.value) / chapters.value.length) * 100
    const normalized = Math.max(0, Math.min(100, progress))
    return `${normalized < 10 ? normalized.toFixed(1) : Math.round(normalized)}%`
  })

  /* ─── Reading config ─── */
  let activeDeviceProfile: DeviceProfile = getDeviceProfile()
  const config = reactive<ReadConfig>(loadConfig(activeDeviceProfile))

  function saveConfig() {
    const profile = getDeviceProfile()
    activeDeviceProfile = profile
    writeProfileStorage(PREF_STORAGE_KEYS.readConfigBase, JSON.stringify(config), profile, 'readConfig')
    queueUserPreferencesPatch({
      profiles: {
        [profile]: {
          reader: {
            readConfig: { ...config },
          },
        },
      },
    })
  }

  function updateConfig<K extends keyof ReadConfig>(key: K, value: ReadConfig[K]) {
    config[key] = value
    if (key === 'enablePreload' && !value) {
      preloadedContent.value.clear()
    }
    saveConfig()
  }

  function resetConfig() {
    Object.assign(config, defaultConfig)
    saveConfig()
  }

  const chineseConverter = ref<((text: string) => string) | null>(null)
  let chineseLoading: Promise<void> | null = null

  async function ensureChineseConverterLoaded() {
    if (chineseConverter.value || chineseLoading) return chineseLoading || Promise.resolve()
    chineseLoading = import('../utils/chinese.js')
      .then((module) => {
        chineseConverter.value = module.traditionalized
      })
      .catch(() => {
        chineseConverter.value = null
      })
      .finally(() => {
        chineseLoading = null
      })
    return chineseLoading
  }

  /* ─── Theme ─── */
  const themeIndex = ref(loadReaderThemeIndex(activeDeviceProfile))
  const isNight = computed({
    get: () => appStore.theme === 'dark',
    set: (value: boolean) => {
      const profile = getDeviceProfile()
      activeDeviceProfile = profile
      appStore.setTheme(value ? 'dark' : 'light')
      writeProfileStorage(PREF_STORAGE_KEYS.readerIsNightBase, String(value), profile, 'reader-isNight')
      queueUserPreferencesPatch({
        profiles: {
          [profile]: {
            reader: {
              isNight: value,
            },
          },
        },
      })
    },
  })

  const currentTheme = computed<ThemePreset>(() => {
    if (isNight.value) return themePresets[themePresets.length - 1]
    if (themeIndex.value === CUSTOM_THEME_INDEX) {
      const custom = config.customTheme || defaultConfig.customTheme
      return {
        name: '自定义',
        body: custom.body || '#f5ede4',
        content: custom.body || '#f5ede4',
        fontColor: custom.fontColor || '#333333',
        popup: '#ffffff',
      }
    }
    return themePresets[themeIndex.value] || themePresets[0]
  })

  function updateCustomTheme(partial: Partial<CustomColorTheme>) {
    config.customTheme = {
      ...config.customTheme,
      ...partial,
    }
    saveConfig()
  }

  function setThemeIndex(idx: number) {
    const profile = getDeviceProfile()
    activeDeviceProfile = profile
    themeIndex.value = idx
    isNight.value = false
    writeProfileStorage(PREF_STORAGE_KEYS.readerThemeIndexBase, String(idx), profile, 'reader-themeIndex')
    writeProfileStorage(PREF_STORAGE_KEYS.readerIsNightBase, 'false', profile, 'reader-isNight')
    queueUserPreferencesPatch({
      profiles: {
        [profile]: {
          reader: {
            themeIndex: idx,
            isNight: false,
          },
        },
      },
    })
  }

  function reloadReaderPreferencesFromStorage(profile: DeviceProfile = getDeviceProfile()) {
    activeDeviceProfile = profile
    Object.assign(config, loadConfig(profile))
    themeIndex.value = loadReaderThemeIndex(profile)
  }

  subscribePreferencesSynced(() => {
    reloadReaderPreferencesFromStorage(getDeviceProfile())
  })

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => {
      const nextProfile = getDeviceProfile()
      if (nextProfile !== activeDeviceProfile) {
        reloadReaderPreferencesFromStorage(nextProfile)
      }
    })
  }

  function toggleNight() {
    isNight.value = !isNight.value
  }

  /* ─── Chinese Conversion (OpenCC) ─── */
  /* ─── Content Filtering (Replace Rules) ─── */
  function applyReplaceRules(text: string) {
    if (!text) return ''
    let result = text
    const currentBook = book.value

    function matchRuleScope(rule: ReplaceRule) {
      const scope = (rule.scope || '').trim()
      if (!scope || scope === '*') return true
      if (!currentBook) return false

      if (scope.startsWith('source:')) {
        return scope.slice('source:'.length) === currentBook.origin
      }

      if (scope.startsWith('book:')) {
        return scope.slice('book:'.length) === currentBook.bookUrl
      }

      const scopeParts = scope.split(';')
      if (scopeParts[0] !== '*' && scopeParts[0] !== currentBook.name) {
        return false
      }
      return scopeParts.length === 1 || scopeParts[1] === currentBook.bookUrl
    }

    // Sort by order and apply enabled rules
    const enabledRules = [...replaceRules.value]
      .filter(r => r.isEnabled && matchRuleScope(r))
      .sort((a, b) => a.order - b.order)

    for (const rule of enabledRules) {
      try {
        if (rule.isRegex) {
          const re = new RegExp(rule.pattern, 'gm')
          result = result.replace(re, rule.replacement)
        } else {
          result = result.replaceAll(rule.pattern, rule.replacement)
        }
      } catch (e) {
        console.error(`Failed to apply rule: ${rule.name}`, e)
      }
    }
    return result
  }

  function convertContent(text: string) {
    if (!text || config.chineseMode !== 'traditional' || !chineseConverter.value) return text
    return chineseConverter.value(text)
  }

  function processContentForDisplay(text: string) {
    return convertContent(applyReplaceRules(text))
  }

  const displayContent = computed(() => {
    return processContentForDisplay(content.value)
  })

  watch(
    () => config.chineseMode,
    (mode) => {
      if (mode === 'traditional') {
        void ensureChineseConverterLoaded()
      }
    },
    { immediate: true },
  )

  function saveReaderSession() {
    if (!book.value || !chapters.value.length) return
    const payload: PersistedReaderSession = {
      book: book.value,
      chapters: chapters.value,
      currentIndex: currentIndex.value,
      chapterScrollProgress: chapterScrollProgress.value,
      updatedAt: Date.now(),
    }
    localStorage.setItem(READER_SESSION_KEY, JSON.stringify(payload))
  }

  function encodeServerProgress(progress = chapterScrollProgress.value) {
    return Math.max(
      0,
      Math.min(SERVER_PROGRESS_SCALE, Math.round(Math.max(0, Math.min(1, progress)) * SERVER_PROGRESS_SCALE)),
    )
  }

  function decodeServerProgress(position?: number | null) {
    if (typeof position !== 'number' || Number.isNaN(position)) return 0
    const normalized = position > 1 ? position / SERVER_PROGRESS_SCALE : position
    return Math.max(0, Math.min(1, normalized))
  }

  function normalizeProgressTimestamp(value?: number | null) {
    if (typeof value !== 'number' || Number.isNaN(value) || value <= 0) return 0
    return value < 1_000_000_000_000 ? value * 1000 : value
  }

  function getDeeperBookProgress(target: Book, candidate?: Book | null): Book {
    if (!candidate) return target
    const targetIdx = target.durChapterIndex ?? 0
    const candIdx = candidate.durChapterIndex ?? 0
    const targetPos = target.durChapterPos ?? 0
    const candPos = candidate.durChapterPos ?? 0
    const targetTime = normalizeProgressTimestamp(target.durChapterTime)
    const candTime = normalizeProgressTimestamp(candidate.durChapterTime)

    // 候选者（通常是本地更活跃的记录）是否更深
    const isCandidateDeeper = candIdx > targetIdx
      || (candIdx === targetIdx && candPos > targetPos)
      || (candIdx === targetIdx && candPos === targetPos && candTime > targetTime)

    if (isCandidateDeeper) {
      return {
        ...target,
        durChapterIndex: candidate.durChapterIndex ?? target.durChapterIndex,
        durChapterTitle: candidate.durChapterTitle ?? target.durChapterTitle,
        durChapterPos: candidate.durChapterPos ?? target.durChapterPos,
        durChapterTime: candidate.durChapterTime ?? target.durChapterTime,
      }
    }
    return target
  }

  async function resolveLatestShelfBook(localBook: Book) {
    if (!localBook.bookUrl) return localBook
    // 先与本地 shelfStore.books 以及 recentBooks 进行本地深度防回退融合
    let mergedLocal = localBook
    const shelfBook = shelfStore.books.find((item) => item.bookUrl === localBook.bookUrl)
    mergedLocal = getDeeperBookProgress(mergedLocal, shelfBook)
    const recent = loadRecentReadBooks().find((item) => item.bookUrl === localBook.bookUrl)
    mergedLocal = getDeeperBookProgress(mergedLocal, recent)

    // 若当前离线，直接返回仲裁后的本地书籍对象，杜绝无谓网络等待
    if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return mergedLocal
    }
    // 在线时：做极短竞态（最多 150ms），若服务器未能迅速响应，直接采用本地权威进度秒开，绝不卡顿 1000ms
    const latest = await Promise.race([
      getShelfBook(localBook.bookUrl),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 150)),
    ]).catch(() => null)
    if (!latest) return mergedLocal

    // 服务端返回后，进行防回退仲裁：若本地更深，保留本地最新进度（本地胜出原则）
    const finalBook = getDeeperBookProgress(latest, mergedLocal)
    if (shelfBook) {
      Object.assign(shelfBook, finalBook)
    }
    return finalBook
  }

  function currentServerProgressPayload(index = currentIndex.value, progress = chapterScrollProgress.value) {
    if (!book.value) return null
    return {
      bookUrl: book.value.bookUrl,
      index,
      position: encodeServerProgress(progress),
      ts: book.value.durChapterTime || Date.now(),
    }
  }

  function markProgressDirty() {
    progressDirty.value = true
  }

  function syncLocalBookProgress(progress = chapterScrollProgress.value) {
    if (!book.value) return
    const encodedProgress = encodeServerProgress(progress)
    book.value.durChapterPos = encodedProgress
    shelfStore.updateBookProgress({
      bookUrl: book.value.bookUrl,
      durChapterPos: encodedProgress,
    })
  }

  function getPersistedReaderSession(): PersistedReaderSession | null {
    try {
      const raw = localStorage.getItem(READER_SESSION_KEY)
      if (!raw) return null
      return JSON.parse(raw) as PersistedReaderSession
    } catch {
      return null
    }
  }

  async function restorePersistedSession() {
    const session = getPersistedReaderSession()
    if (!session?.book || !session.chapters?.length) return false

    loading.value = true
    let restoredBook = session.book
    let restoredChapters = session.chapters

    // 优先尝试读取本地 IndexedDB 权威离线目录，保证本地离线章节秒开
    const cachedRecord = await getBrowserCachedChapterList(session.book.bookUrl).catch(() => null)
    if (cachedRecord && cachedRecord.chapters?.length) {
      restoredChapters = cachedRecord.chapters
    }

    let nextIndex = Math.max(0, Math.min(session.currentIndex || 0, restoredChapters.length - 1))
    let nextProgress = session.chapterScrollProgress || 0

    const latestBook = await resolveLatestShelfBook(session.book)
    const isServerProgressNewer = latestBook !== session.book
      && normalizeProgressTimestamp(latestBook.durChapterTime) > normalizeProgressTimestamp(session.updatedAt)

    if (isServerProgressNewer) {
      restoredBook = latestBook
      nextIndex = Math.max(0, Math.min(restoredChapters.length - 1, latestBook.durChapterIndex || 0))
      nextProgress = decodeServerProgress(latestBook.durChapterPos)
    }

    book.value = restoredBook
    currentIndex.value = nextIndex
    chapters.value = restoredChapters
    loadReadChapterHistory(restoredBook)

    let restoreSuccess = false
    try {
      const chapterContent = await fetchChapterContent(nextIndex)
      if (chapterContent != null) {
        setActiveChapterState(nextIndex, chapterContent, nextProgress)
        markChapterAsRead(nextIndex)
        restoreSuccess = true
      }
    } catch {
      restoreSuccess = false
    } finally {
      loading.value = false
    }

    // 首屏展示完成后，若处于在线状态且存在服务端最新书架标记，启动后台静默 SWR 检测目录变动（2.5s 短熔断，绝不阻塞前台）
    if (restoreSuccess && isServerProgressNewer && isNetworkOnline() && (typeof navigator === 'undefined' || navigator.onLine)) {
      void (async () => {
        try {
          const serverChapters = await getChapterList({
            bookUrl: restoredBook.bookUrl,
            bookSourceUrl: restoredBook.origin,
          }, { timeout: 2500 })
          if (book.value?.bookUrl !== restoredBook.bookUrl) return
          const isStale = serverChapters.length !== chapters.value.length ||
            (serverChapters.length > 0 && (
              serverChapters[0].url !== chapters.value[0]?.url ||
              serverChapters[serverChapters.length - 1].url !== chapters.value[chapters.value.length - 1]?.url
            ))
          if (isStale) {
            chapters.value = serverChapters
            void setBrowserCachedChapterList(restoredBook.bookUrl, serverChapters, serverChapters.length)
              .then(() => cleanupOrphanChapters(restoredBook.bookUrl, new Set(serverChapters.map((c) => c.url).filter(Boolean))))
              .catch(() => undefined)
          }
        } catch {
          // 静默忽略网络超时或失败
        }
      })()
    }

    return restoreSuccess
  }

  function getReadHistoryStorageKey(currentBook?: Book | null) {
    if (!currentBook?.bookUrl) return ''
    return `${READER_READ_HISTORY_PREFIX}${currentBook.bookUrl}`
  }

  function buildReadChapterKey(index: number, chapter?: BookChapter | null, currentBook?: Book | null) {
    if (!currentBook?.bookUrl) return ''
    const sourceKey = currentBook.origin || 'default'
    if (chapter?.url) {
      return `${currentBook.bookUrl}::${sourceKey}::${chapter.url}`
    }
    return `${currentBook.bookUrl}::${sourceKey}::index:${index}`
  }

  function loadReadChapterHistory(currentBook?: Book | null) {
    const storageKey = getReadHistoryStorageKey(currentBook)
    if (!storageKey) {
      readChapterKeys.value = new Set()
      return
    }
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) {
        readChapterKeys.value = new Set()
        return
      }
      const parsed = JSON.parse(raw)
      readChapterKeys.value = new Set(Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [])
    } catch {
      readChapterKeys.value = new Set()
    }
  }

  function persistReadChapterHistory(currentBook?: Book | null) {
    const storageKey = getReadHistoryStorageKey(currentBook)
    if (!storageKey) return
    localStorage.setItem(storageKey, JSON.stringify(Array.from(readChapterKeys.value)))
  }

  function markChapterAsRead(index: number) {
    const key = buildReadChapterKey(index, chapters.value[index], book.value)
    if (!key || readChapterKeys.value.has(key)) return
    const next = new Set(readChapterKeys.value)
    next.add(key)
    readChapterKeys.value = next
    persistReadChapterHistory(book.value)
  }

  function isChapterRead(index: number) {
    return readChapterKeys.value.has(buildReadChapterKey(index, chapters.value[index], book.value))
  }

  /* ─── Auto reading ─── */
  const autoReading = ref(false)
  const autoReadingTimer = ref<number | null>(null)

  function toggleAutoReading() {
    isAutoScrolling.value = !isAutoScrolling.value
    autoReading.value = isAutoScrolling.value
  }

  function stopAutoReading() {
    isAutoScrolling.value = false
    autoReading.value = false
    if (autoReadingTimer.value) {
      clearInterval(autoReadingTimer.value)
      autoReadingTimer.value = null
    }
  }

  /* ─── TTS (Text To Speech) ─── */
  const isSpeaking = ref(false)
  const isSpeechLoading = ref(false)
  const isSpeechTransitioning = ref(false)
  const isPaused = ref(false)
  const systemTtsNativeEventsReliable = ref(false)
  const voiceList = ref<SpeechSynthesisVoice[]>([])
  const speechConfig = reactive<SpeechConfig>(loadSpeechConfig())
  const openAISpeechConfigured = computed(() => {
    if (speechConfig.provider === 'http') return !!speechConfig.httpTtsActiveId && speechConfig.httpTtsEngines.length > 0
    if (speechConfig.openaiSource === 'server') return true
    return !!speechConfig.openaiBaseUrl.trim()
  })
  const speechProviderLabel = computed(() => {
    if (speechConfig.provider === 'http') {
      const active = speechConfig.httpTtsEngines.find(e => e.id === speechConfig.httpTtsActiveId)
      return active ? active.name : 'HTTP TTS'
    }
    return speechConfig.provider === 'openai' ? 'OpenAI Speech' : '系统语音'
  })
  const speechStopAt = ref(0)
  let speechStopTimer: number | null = null
  let synth: SpeechSynthesis | null = typeof window !== 'undefined' ? window.speechSynthesis : null
  let currentUtterance: SpeechSynthesisUtterance | null = null
  // HTMLAudioElement for reliable iOS background TTS playback
  const ttsAudio = typeof window !== 'undefined' ? new window.Audio() : null
  let currentObjectURL: string | null = null
  let currentOpenAIAbortController: AbortController | null = null
  const preloadedOpenAIAudio = ref<PreloadedOpenAIAudio[]>([])
  let preloadGeneration = 0
  const inFlightPreloadKeys = new Set<string>()
  const inFlightOpenAIAudioRequests = new Map<string, Promise<Blob>>()
  let currentTTSSessionId = 0

  function logTTS(message: string, payload?: unknown) {
    void message
    void payload
  }

  function captureTTSCaller() {
    try {
      const stack = new Error().stack || ''
      return stack
        .split('\n')
        .slice(2, 5)
        .map((line) => line.trim())
        .join(' | ')
    } catch {
      return ''
    }
  }


  function getEffectiveBookCoverUrl() {
    return book.value?.customCoverUrl || book.value?.coverUrl || ''
  }

  function resolveAbsoluteCoverUrl(cover?: string) {
    if (!cover) return ''
    const path = getCoverUrl(cover)
    if (!path) return ''
    if (path.startsWith('http://') || path.startsWith('https://')) return path
    if (typeof window !== 'undefined') {
      try {
        if (isNativeApp()) {
          const serverBase = (localStorage.getItem('server_base_url') || '').replace(/\/+$/, '')
          if (serverBase) {
            return `${serverBase}${path}`
          }
        }
        return new URL(path, window.location.origin).href
      } catch {
        return path
      }
    }
    return path
  }

  function resolveCoverForTTS(): string {
    const effective = getEffectiveBookCoverUrl()
    const offlineCover = book.value?.bookUrl ? getCoverMemoryCache(book.value.bookUrl, effective) : null
    return (offlineCover && offlineCover.startsWith('data:'))
      ? offlineCover
      : (resolveAbsoluteCoverUrl(effective) || effective || '')
  }

  function setupMediaSession(text: string) {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      const cover = resolveCoverForTTS()
      navigator.mediaSession.metadata = new MediaMetadata({
        title: text.slice(0, 30) + (text.length > 30 ? '...' : ''),
        artist: book.value?.name || 'Antigravity Reader',
        album: currentChapterDisplayTitle.value || '阅读',
        artwork: cover ? [
          { src: cover, sizes: '512x512', type: cover.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' },
          { src: cover, sizes: '256x256', type: cover.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' },
          { src: cover, sizes: '128x128', type: cover.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' },
        ] : []
      })
      navigator.mediaSession.setActionHandler('play', () => { pauseTTS() })
      navigator.mediaSession.setActionHandler('pause', () => { pauseTTS() })
      navigator.mediaSession.setActionHandler('previoustrack', null) // Handle in component if needed
      navigator.mediaSession.setActionHandler('nexttrack', null)
    }
  }

  function beginTTSSession() {
    currentTTSSessionId += 1
    logTTS('begin session', { sessionId: currentTTSSessionId })
    return currentTTSSessionId
  }

  function isCurrentTTSSession(sessionId: number) {
    return sessionId === currentTTSSessionId
  }

  let saveSpeechConfigTimeout: ReturnType<typeof setTimeout> | null = null
  const speechConfigSynced = ref(false)
  let initSpeechConfigInFlight: Promise<void> | null = null

  function saveSpeechConfig(options: { syncToServer?: boolean } = {}) {
    const { syncToServer = true } = options
    localStorage.setItem('reader-speechConfig', JSON.stringify(speechConfig))
    if (!syncToServer) return
    if (saveSpeechConfigTimeout) clearTimeout(saveSpeechConfigTimeout)
    saveSpeechConfigTimeout = setTimeout(() => {
      apiSaveSpeechConfig(speechConfig).catch(e => console.warn('Sync speech config failed:', e))
    }, 1000)
  }

  async function initSpeechConfig() {
    if (initSpeechConfigInFlight) return initSpeechConfigInFlight
    initSpeechConfigInFlight = (async () => {
      try {
        const serverConfig = await getSpeechConfig()
        speechConfigSynced.value = true
        if (serverConfig && typeof serverConfig === 'object' && Object.keys(serverConfig).length > 0) {
          const migrated = migrateSpeechConfig(serverConfig)
          const shouldPreserveLocalEngines =
            migrated.httpTtsEngines.length === 0 && speechConfig.httpTtsEngines.length > 0
          if (shouldPreserveLocalEngines) {
            migrated.httpTtsEngines = [...speechConfig.httpTtsEngines]
            migrated.httpTtsActiveId = speechConfig.httpTtsActiveId || migrated.httpTtsEngines[0]?.id || ''
          }
          Object.assign(speechConfig, migrated)
          localStorage.setItem('reader-speechConfig', JSON.stringify(speechConfig))
          if (shouldPreserveLocalEngines) {
            apiSaveSpeechConfig(speechConfig).catch(e => console.warn('Merge local HTTP TTS up failed:', e))
          }
        } else if (hasCustomSpeechConfig(speechConfig)) {
          // Only bootstrap server when local actually has customized speech config
          apiSaveSpeechConfig(speechConfig).catch(e => console.warn('Sync up speech config failed:', e))
        }
      } catch (e) {
        console.warn('Init speech config failed:', e)
      } finally {
        initSpeechConfigInFlight = null
      }
    })()
    return initSpeechConfigInFlight
  }

  // Auto init only when already authenticated
  if (localStorage.getItem('accessToken')) {
    void initSpeechConfig()
  }

  function fetchVoices() {
    if (!synth) return
    voiceList.value = synth.getVoices().slice().sort((a, b) => {
      const aZh = a.lang.startsWith('zh-')
      const bZh = b.lang.startsWith('zh-')
      if (aZh && !bZh) return -1
      if (!aZh && bZh) return 1
      return a.lang.localeCompare(b.lang)
    })
    if (!speechConfig.voiceName && voiceList.value.length > 0) {
      const zhVoice = voiceList.value.find((v) => v.lang.startsWith('zh-'))
      speechConfig.voiceName = (zhVoice || voiceList.value[0]).name
      // Auto-selected default system voice must never overwrite server speechConfig
      saveSpeechConfig({ syncToServer: false })
    }
  }

  function setVoiceName(name: string) {
    speechConfig.voiceName = name
    saveSpeechConfig()
  }

  function setSpeechProvider(provider: SpeechProvider) {
    speechConfig.provider = provider
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function addHttpTtsEngine(engine: HttpTtsEngine) {
    const existsIndex = speechConfig.httpTtsEngines.findIndex(e => e.id === engine.id)
    if (existsIndex >= 0) {
      speechConfig.httpTtsEngines[existsIndex] = engine
    } else {
      speechConfig.httpTtsEngines.push(engine)
    }
    speechConfig.httpTtsActiveId = engine.id
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function removeHttpTtsEngine(id: string) {
    speechConfig.httpTtsEngines = speechConfig.httpTtsEngines.filter(e => e.id !== id)
    if (speechConfig.httpTtsActiveId === id) {
      speechConfig.httpTtsActiveId = speechConfig.httpTtsEngines[0]?.id || ''
    }
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setActiveHttpTtsEngine(id: string) {
    speechConfig.httpTtsActiveId = id
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setOpenAISpeechBaseUrl(url: string) {
    speechConfig.openaiBaseUrl = url.trim()
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setOpenAISpeechSource(source: OpenAISpeechSource) {
    speechConfig.openaiSource = source
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setOpenAISpeechApiKey(apiKey: string) {
    speechConfig.openaiApiKey = apiKey.trim()
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setOpenAISpeechModel(model: string) {
    speechConfig.openaiModel = model
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setOpenAISpeechVoice(voice: string) {
    speechConfig.openaiVoice = voice
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setOpenAISpeechFormat(format: OpenAISpeechFormat) {
    speechConfig.openaiFormat = format
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setOpenAISpeechRequestMode(mode: OpenAISpeechRequestMode) {
    speechConfig.openaiRequestMode = mode
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
  }

  function setSpeechRate(rate: number) {
    speechConfig.speechRate = rate
    const speakerId = speechConfig.provider === 'http' ? speechConfig.httpTtsActiveId : speechConfig.openaiVoice
    if (speakerId) {
      if (!speechConfig.speakerConfigs) speechConfig.speakerConfigs = {}
      if (!speechConfig.speakerConfigs[speakerId]) {
        speechConfig.speakerConfigs[speakerId] = { preloadCount: 3, gapReduction: 0, speechRate: rate }
      }
      speechConfig.speakerConfigs[speakerId].speechRate = rate
    }
    clearPreloadedOpenAIAudio()
    saveSpeechConfig()
    syncTTSConfigToNative()
  }

  function syncTTSConfigToNative() {
    const speakerId = speechConfig.provider === 'http' ? speechConfig.httpTtsActiveId : speechConfig.openaiVoice
    if (speakerId) {
      const cfg = (speechConfig.speakerConfigs || {})[speakerId] || { preloadCount: 3, gapReduction: 0, speechRate: speechConfig.speechRate }
      invokeTTS('setConfig', {
        speakerId,
        ...cfg,
        serverURL: localStorage.getItem('server_base_url') || '',
        accessToken: localStorage.getItem('accessToken') || ''
      })
    }
  }

  function setPreloadCount(count: number) {
    const speakerId = speechConfig.provider === 'http' ? speechConfig.httpTtsActiveId : speechConfig.openaiVoice
    if (speakerId) {
      if (!speechConfig.speakerConfigs) speechConfig.speakerConfigs = {}
      if (!speechConfig.speakerConfigs[speakerId]) {
        speechConfig.speakerConfigs[speakerId] = { preloadCount: count, gapReduction: 0, speechRate: speechConfig.speechRate }
      }
      speechConfig.speakerConfigs[speakerId].preloadCount = count
      saveSpeechConfig()
      syncTTSConfigToNative()
    }
  }

  function setGapReduction(gap: number) {
    const speakerId = speechConfig.provider === 'http' ? speechConfig.httpTtsActiveId : speechConfig.openaiVoice
    if (speakerId) {
      if (!speechConfig.speakerConfigs) speechConfig.speakerConfigs = {}
      if (!speechConfig.speakerConfigs[speakerId]) {
        speechConfig.speakerConfigs[speakerId] = { preloadCount: 3, gapReduction: gap, speechRate: speechConfig.speechRate }
      }
      speechConfig.speakerConfigs[speakerId].gapReduction = gap
      saveSpeechConfig()
      syncTTSConfigToNative()
    }
  }

  function setSpeechPitch(pitch: number) {
    speechConfig.speechPitch = pitch
    saveSpeechConfig()
  }

  function buildOpenAIAudioCacheKey(rawText: string) {
    if (speechConfig.provider === 'http') {
      const active = speechConfig.httpTtsEngines.find(e => e.id === speechConfig.httpTtsActiveId)
      return [
        'http',
        active?.url?.trim() || '',
        speechConfig.speechRate.toFixed(1),
        rawText,
      ].join('::')
    }
    return [
      speechConfig.openaiSource,
      speechConfig.openaiBaseUrl.trim(),
      speechConfig.openaiApiKey.trim(),
      speechConfig.openaiModel,
      speechConfig.openaiVoice,
      speechConfig.openaiFormat,
      speechConfig.speechRate.toFixed(1),
      rawText,
    ].join('::')
  }

  async function fetchOpenAIAudioBlob(rawText: string, signal?: AbortSignal) {
    if (speechConfig.provider === 'http') {
      const active = speechConfig.httpTtsEngines.find(e => e.id === speechConfig.httpTtsActiveId)
      return requestHttpTtsAudio(
        active?.url || '',
        rawText,
        speechConfig.speechRate,
        signal
      )
    }
    return requestOpenAISpeechAudio({
      source: speechConfig.openaiSource,
      baseUrl: speechConfig.openaiBaseUrl,
      apiKey: speechConfig.openaiApiKey || undefined,
      input: rawText.slice(0, 4096),
      model: speechConfig.openaiModel,
      voice: speechConfig.openaiVoice,
      format: speechConfig.openaiFormat,
      speed: speechConfig.speechRate,
      signal,
    })
  }

  function getOrStartOpenAIAudioRequest(rawText: string, signal?: AbortSignal) {
    const key = buildOpenAIAudioCacheKey(rawText)
    const existing = inFlightOpenAIAudioRequests.get(key)
    if (existing) {
      return { key, promise: existing }
    }

    const promise = fetchOpenAIAudioBlob(rawText, signal).finally(() => {
      if (inFlightOpenAIAudioRequests.get(key) === promise) {
        inFlightOpenAIAudioRequests.delete(key)
      }
    })
    inFlightOpenAIAudioRequests.set(key, promise)
    return { key, promise }
  }

  function clearPreloadedOpenAIAudio() {
    preloadGeneration += 1
    inFlightPreloadKeys.clear()
    inFlightOpenAIAudioRequests.clear()
    preloadedOpenAIAudio.value = []
  }

  async function preloadOpenAITTS(rawText?: string | string[] | null) {
    if ((speechConfig.provider !== 'openai' && speechConfig.provider !== 'http') || !openAISpeechConfigured.value) return
    const texts = Array.isArray(rawText) ? rawText : [rawText || '']
    const normalizedTexts = texts.map((item) => item.trim()).filter(Boolean)
    if (!normalizedTexts.length) return
    const pendingTexts = normalizedTexts.filter((item) => {
      const key = buildOpenAIAudioCacheKey(item)
      return !preloadedOpenAIAudio.value.some((entry) => entry.key === key) && !inFlightPreloadKeys.has(key)
    })
    if (!pendingTexts.length) return

    const generation = preloadGeneration
    for (const text of pendingTexts.slice(0, OPENAI_AUDIO_PRELOAD_LIMIT)) {
      const key = buildOpenAIAudioCacheKey(text)
      inFlightPreloadKeys.add(key)
      const { promise } = getOrStartOpenAIAudioRequest(text)
      void promise
        .then((blob) => {
          if (generation !== preloadGeneration) return

          const nextQueue = preloadedOpenAIAudio.value.filter((entry) => entry.key !== key)
          nextQueue.push({ key, blob, generation })
          preloadedOpenAIAudio.value = nextQueue
        })
        .catch(() => undefined)
        .finally(() => {
          inFlightPreloadKeys.delete(key)
        })
    }
  }

  function stopOpenAIAudioPlayback() {
    if (currentOpenAIAbortController) {
      currentOpenAIAbortController.abort()
      currentOpenAIAbortController = null
    }
    if (ttsAudio) {
      ttsAudio.pause()
      if (currentObjectURL) {
        URL.revokeObjectURL(currentObjectURL)
        currentObjectURL = null
      }
      ttsAudio.src = ''
    }
  }

  function clearSpeechStopTimer(resetConfig = true) {
    if (speechStopTimer) {
      clearTimeout(speechStopTimer)
      speechStopTimer = null
    }
    speechStopAt.value = 0
    if (resetConfig) {
      speechConfig.stopAfterMinutes = 0
      saveSpeechConfig()
    }
  }

  function setSpeechStopTimer(minutes: number) {
    clearSpeechStopTimer(false)
    const normalized = Math.max(0, Math.min(180, Math.round(minutes)))
    speechConfig.stopAfterMinutes = normalized
    saveSpeechConfig()
    if (!normalized) {
      speechStopAt.value = 0
      return
    }
    speechStopAt.value = Date.now() + normalized * 60 * 1000
    speechStopTimer = window.setTimeout(() => {
      stopTTS()
      clearSpeechStopTimer(false)
      speechConfig.stopAfterMinutes = 0
      saveSpeechConfig()
      appStore.showToast('朗读已按定时设置停止', 'success')
    }, normalized * 60 * 1000)
  }

  function startSystemTTS(rawText: string, options: TTSOptions, sessionId: number) {
    if (!synth) return
    isSpeechLoading.value = false
    if (!voiceList.value.length) {
      fetchVoices()
    }

    const utterance = new SpeechSynthesisUtterance(rawText)
    currentUtterance = utterance
    const safariSpeechFallback = isSafariSpeechFallbackMode() && !systemTtsNativeEventsReliable.value

    const selectedVoice = voiceList.value.find((voice) => voice.name === speechConfig.voiceName)
    utterance.lang = selectedVoice?.lang || 'zh-CN'
    utterance.voice = selectedVoice || null
    utterance.rate = speechConfig.speechRate
    utterance.pitch = speechConfig.speechPitch
    logTTS('system speak queued', {
      sessionId,
      voice: utterance.voice?.name || utterance.lang,
      rate: utterance.rate,
      pitch: utterance.pitch,
      text: rawText.slice(0, 80),
    })

    let completed = false
    let finishWatchdog: number | null = null
    const startedAt = Date.now()
    let lastProgressAt = startedAt
    let sawStart = false
    let sawBoundary = false
    let pausedStartedAt: number | null = null
    let pausedAccumulatedMs = 0

    const clearFinishWatchdog = () => {
      if (finishWatchdog) {
        clearTimeout(finishWatchdog)
        finishWatchdog = null
      }
    }

    const effectiveElapsed = () => {
      const now = Date.now()
      const currentPaused = pausedStartedAt ? now - pausedStartedAt : 0
      return now - startedAt - pausedAccumulatedMs - currentPaused
    }

    const finalizePlayback = (kind: 'end' | 'error' | 'interrupted', event?: SpeechSynthesisErrorEvent) => {
      if (completed) return
      completed = true
      clearFinishWatchdog()
      if (currentUtterance === utterance) {
        currentUtterance = null
      }
      if (!isCurrentTTSSession(sessionId)) return
      isSpeaking.value = false
      isSpeechTransitioning.value = false
      isPaused.value = false
      logTTS('system finalize', {
        sessionId,
        kind,
        error: event?.error,
        speaking: synth?.speaking,
        pending: synth?.pending,
      })
      if (kind === 'end') {
        options.onEnd?.()
        return
      }
      if (kind === 'error') {
        options.onError?.(event)
      }
    }

    const forceFinalizeEnd = (reason: string) => {
      logTTS('system watchdog force end', {
        sessionId,
        reason,
        speaking: synth?.speaking,
        pending: synth?.pending,
        elapsed: effectiveElapsed(),
        text: rawText.slice(0, 40),
      })
      finalizePlayback('end')
      window.setTimeout(() => {
        if (!isCurrentTTSSession(sessionId)) return
        try {
          synth?.cancel()
        } catch {
          // ignore platform-specific cancel errors
        }
      }, 0)
    }

    const scheduleFinishWatchdog = () => {
      clearFinishWatchdog()
      const estimatedMs = safariSpeechFallback
        ? Math.max(2400, Math.ceil((rawText.length / Math.max(0.6, speechConfig.speechRate)) * 235))
        : Math.max(2800, Math.ceil((rawText.length / Math.max(0.6, speechConfig.speechRate)) * 280))
      const noStartTimeoutMs = safariSpeechFallback
        ? estimatedMs + Math.max(400, Math.ceil(rawText.length * 22))
        : 0
      const hardTimeoutMs = safariSpeechFallback
        ? estimatedMs + Math.max(1800, Math.ceil(rawText.length * 80))
        : Math.min(120000, estimatedMs + Math.max(4000, Math.ceil(rawText.length * 120)))
      logTTS('system watchdog scheduled', {
        sessionId,
        estimatedMs,
        noStartTimeoutMs,
        hardTimeoutMs,
        safariSpeechFallback,
        text: rawText.slice(0, 40),
      })
      const checkFinish = () => {
        if (completed || !isCurrentTTSSession(sessionId) || currentUtterance !== utterance) return
        if (synth?.paused || isPaused.value) {
          if (pausedStartedAt == null) {
            pausedStartedAt = Date.now()
          }
          lastProgressAt = Date.now()
          finishWatchdog = window.setTimeout(checkFinish, 600)
          return
        }
        if (pausedStartedAt != null) {
          pausedAccumulatedMs += Date.now() - pausedStartedAt
          pausedStartedAt = null
        }
        const elapsed = effectiveElapsed()
        const idleMs = Date.now() - lastProgressAt
        if (!synth?.speaking && !synth?.pending) {
          logTTS('system watchdog finalize end', { sessionId })
          finalizePlayback('end')
          return
        }
        if (sawBoundary && idleMs > 1800 && elapsed > Math.max(2200, estimatedMs * 0.75)) {
          forceFinalizeEnd('boundary-idle')
          return
        }
        if (safariSpeechFallback && !sawStart && elapsed > noStartTimeoutMs) {
          forceFinalizeEnd('no-start-timeout')
          return
        }
        if (elapsed > hardTimeoutMs) {
          forceFinalizeEnd('hard-timeout')
          return
        }
        finishWatchdog = window.setTimeout(checkFinish, 600)
      }
      finishWatchdog = window.setTimeout(checkFinish, safariSpeechFallback ? Math.min(estimatedMs, 1200) : estimatedMs)
    }

    utterance.onstart = () => {
      if (!isCurrentTTSSession(sessionId) || currentUtterance !== utterance) return
      isSpeaking.value = true
      isSpeechTransitioning.value = false
      isPaused.value = false
      sawStart = true
      systemTtsNativeEventsReliable.value = true
      lastProgressAt = Date.now()
      logTTS('system onstart', { sessionId, text: rawText.slice(0, 40) })
      options.onStart?.()
    }
    utterance.onboundary = () => {
      if (!isCurrentTTSSession(sessionId) || currentUtterance !== utterance) return
      sawBoundary = true
      lastProgressAt = Date.now()
    }
    utterance.onend = () => {
      logTTS('system onend', { sessionId, text: rawText.slice(0, 40) })
      finalizePlayback('end')
    }
    utterance.onerror = (event) => {
      const interrupted = event.error === 'interrupted' || event.error === 'canceled'
      logTTS('system onerror', { sessionId, error: event.error, interrupted, text: rawText.slice(0, 40) })
      finalizePlayback(interrupted ? 'interrupted' : 'error', event)
    }

    synth.speak(utterance)
    logTTS('system speak invoked', {
      sessionId,
      speaking: synth.speaking,
      pending: synth.pending,
      text: rawText.slice(0, 40),
    })
    scheduleFinishWatchdog()
  }

  async function startOpenAITTS(rawText: string, options: TTSOptions, sessionId: number) {
    if (!openAISpeechConfigured.value) {
      const error = new Error(`请先配置 ${speechConfig.provider === 'http' ? 'HTTP TTS' : 'OpenAI Speech'}`)
      appStore.showToast(error.message, 'warning')
      options.onError?.(error)
      return
    }
    if (speechConfig.provider === 'openai' && speechConfig.openaiSource === 'server') {
      const serverConfig = await aiBookStore.loadServerModelConfig()
      if (!serverConfig?.canUseServerModel) {
        const error = new Error('当前账号没有使用后端模型配置的权限')
        appStore.showToast(error.message, 'warning')
        options.onError?.(error)
        return
      }
      if (!serverConfig.config.speech.enabled) {
        const error = new Error('后端 OpenAI Speech 未启用')
        appStore.showToast(error.message, 'warning')
        options.onError?.(error)
        return
      }
      if (!isCurrentTTSSession(sessionId)) return
    }

    isSpeechLoading.value = true
    logTTS('openai speak queued', {
      sessionId,
      model: speechConfig.openaiModel,
      voice: speechConfig.openaiVoice,
      text: rawText.slice(0, 80),
    })
    const playAudioBuffer = async (blob: Blob, controller: AbortController) => {
      if (controller.signal.aborted) return
      if (!isCurrentTTSSession(sessionId)) return
      if (!ttsAudio) return

      isSpeechLoading.value = false

      if (currentObjectURL) {
        URL.revokeObjectURL(currentObjectURL)
      }
      currentObjectURL = URL.createObjectURL(blob)
      ttsAudio.src = currentObjectURL

      // 对于 http 和 openai 提供商，语速已经通过参数传递给服务端处理，这里本地播放器需要保持 1.0，防止双重加速
      ttsAudio.playbackRate = 1.0

      ttsAudio.onended = () => {
        if (!isCurrentTTSSession(sessionId)) return
        isSpeaking.value = false
        isSpeechTransitioning.value = false
        isPaused.value = false
        logTTS('openai onended', { sessionId, text: rawText.slice(0, 40) })
        options.onEnd?.()
      }

      try {
        await ttsAudio.play()

        isSpeaking.value = true
        isSpeechTransitioning.value = false
        isPaused.value = false
        logTTS('openai onplay', { sessionId, text: rawText.slice(0, 40) })
        options.onStart?.()
      } catch (error: any) {
        if (!isCurrentTTSSession(sessionId)) return
        isSpeechLoading.value = false
        isSpeaking.value = false
        isSpeechTransitioning.value = false
        isPaused.value = false

        logTTS('openai play catch', { sessionId, message: error.message })
        options.onError?.(error)
      }
    }

    const controller = new AbortController()
    currentOpenAIAbortController = controller

    const key = buildOpenAIAudioCacheKey(rawText)
    const cached = preloadedOpenAIAudio.value.find((entry) => entry.key === key)
    if (cached) {
      // Synchronous execution is critical for mobile background audio continuation
      void playAudioBuffer(cached.blob, controller)
      return
    }

    const inFlight = inFlightOpenAIAudioRequests.get(key)
    if (inFlight) {
      void inFlight.then((blob) => {
        return playAudioBuffer(blob, controller)
      }).catch((error: Error) => {
        if (controller.signal.aborted || !isCurrentTTSSession(sessionId)) return
        isSpeechLoading.value = false
        isSpeaking.value = false
        isSpeechTransitioning.value = false
        isPaused.value = false
        currentOpenAIAbortController = null
        logTTS('openai inflight catch', { sessionId, message: error.message, text: rawText.slice(0, 40) })
        options.onError?.(error)
      })
      return
    }

    const started = getOrStartOpenAIAudioRequest(rawText, controller.signal)
    void started.promise.then((blob) => {
      return playAudioBuffer(blob, controller)
    }).catch((error: Error) => {
      if (controller.signal.aborted || !isCurrentTTSSession(sessionId)) return
      isSpeechLoading.value = false
      isSpeaking.value = false
      isSpeechTransitioning.value = false
      isPaused.value = false
      currentOpenAIAbortController = null
      logTTS('openai request catch', { sessionId, message: error.message, text: rawText.slice(0, 40) })
      appStore.showToast(error.message || 'OpenAI Speech 请求失败', 'error')
      options.onError?.(error)
    })
  }

  function extractSentencesFromHtmlPages(pages: string[]) {
    const sentences: {
      text: string;
      originalIndex: number;
      slices: { sliceIndex: number; charStart: number; charLength: number }[];
    }[] = [];
    let currentSentence: typeof sentences[0] | null = null;
    const container = document.createElement('div')

    for (const pageHtml of pages) {
      container.innerHTML = pageHtml
      const paragraphs = Array.from(container.querySelectorAll('p'))
      paragraphs.forEach(p => {
        const idx = p.getAttribute('data-original-index')
        if (idx === null) return
        const originalIndex = parseInt(idx, 10)

        const t = (p as HTMLElement).textContent?.replace(/\s+/g, ' ').trim() || ''
        if (!t) return

        const sliceIdxStr = p.getAttribute('data-slice-index')
        const sliceIndex = sliceIdxStr !== null ? parseInt(sliceIdxStr, 10) : 0

        if (currentSentence && currentSentence.originalIndex === originalIndex) {
          const charStart = currentSentence.text.length
          currentSentence.text += t
          currentSentence.slices.push({
            sliceIndex,
            charStart,
            charLength: t.length
          })
        } else {
          currentSentence = {
            text: t,
            originalIndex,
            slices: [{
              sliceIndex,
              charStart: 0,
              charLength: t.length
            }]
          }
          sentences.push(currentSentence)
        }
      })
    }

    return sentences.filter(s => !/^[\s\p{P}\p{S}]+$/u.test(s.text))
  }

  function extractDomSentences(explicitPages?: string[]): {
    text: string;
    originalIndex: number;
    slices: { sliceIndex: number; charStart: number; charLength: number }[];
  }[] {
    if (explicitPages && explicitPages.length > 0) {
      const fromPages = extractSentencesFromHtmlPages(explicitPages)
      if (fromPages.length > 0) return fromPages
    }

    const sentences: {
      text: string;
      originalIndex: number;
      slices: { sliceIndex: number; charStart: number; charLength: number }[];
    }[] = [];
    let currentSentence: typeof sentences[0] | null = null;

    let paragraphs: Element[] = []
    if (config.readMethod === '上下滚动' || config.readMethod === '上下滚动2') {
      const root = document.querySelector(`.continuous-chapter[data-chapter-index="${currentIndex.value}"] .chapter-text`)
      if (root) {
        paragraphs = Array.from(root.querySelectorAll('p'))
      }
    } else {
      // Horizontal paging has multiple .chapter-text elements (one per page)
      // We need to select p tags from ALL of them to build the complete chapter sentences
      const roots = document.querySelectorAll('.chapter-text')
      roots.forEach(root => {
        paragraphs.push(...Array.from(root.querySelectorAll('p')))
      })
    }

    paragraphs.forEach(p => {
      const idx = p.getAttribute('data-original-index');
      if (idx === null) return;
      const originalIndex = parseInt(idx, 10);

      const t = (p as HTMLElement).textContent?.replace(/\s+/g, ' ').trim() || '';
      if (!t) return;

      const sliceIdxStr = p.getAttribute('data-slice-index');
      const sliceIndex = sliceIdxStr !== null ? parseInt(sliceIdxStr, 10) : 0;

      if (currentSentence && currentSentence.originalIndex === originalIndex) {
        const charStart = currentSentence.text.length;
        currentSentence.text += t;
        currentSentence.slices.push({
          sliceIndex,
          charStart,
          charLength: t.length
        });
      } else {
        currentSentence = {
          text: t,
          originalIndex,
          slices: [{
            sliceIndex,
            charStart: 0,
            charLength: t.length
          }]
        };
        sentences.push(currentSentence);
      }
    });

    return sentences.filter(s => !/^[\s\p{P}\p{S}]+$/u.test(s.text));
  }

  function updateNativeTTSSlices(explicitPages?: string[]) {
    if (!isSpeaking.value) return
    const sentences = extractDomSentences(explicitPages)
    if (!sentences.length) return
    const multiSliceSummary = sentences
      .filter(s => s.slices.length > 1)
      .map(s => `p${s.originalIndex}(${s.slices.length}切片: [${s.slices.map(sl => `s${sl.sliceIndex}@${sl.charStart}+${sl.charLength}`).join(',')}])`)
      .join('; ')
    appLog('TTS-Web', `📤 发送 updateSlices 热更新切片: 章节=${currentIndex.value}, 段落数=${sentences.length}, 跨页段落数=${sentences.filter(s => s.slices.length > 1).length} [${multiSliceSummary}]`)
    invokeTTS('updateSlices', {
      currentIndex: currentIndex.value,
      sentences
    })
  }

  async function fetchUpcomingChaptersOffline(startIndex: number, count = 10): Promise<Array<{ index: number; url: string; content: string }>> {
    if (!book.value?.bookUrl || !chapters.value || chapters.value.length === 0) return []
    const results: Array<{ index: number; url: string; content: string }> = []
    const endIndex = Math.min(chapters.value.length, startIndex + count)
    for (let i = startIndex; i < endIndex; i++) {
      if (i < 0) continue
      const ch = chapters.value[i]
      if (!ch || !ch.url) continue
      try {
        const cachedContent = await getBrowserCachedChapter(book.value.bookUrl, ch.url).catch(() => null)
        if (cachedContent && typeof cachedContent === 'string' && cachedContent.trim().length > 0) {
          results.push({
            index: i,
            url: ch.url,
            content: cachedContent
          })
        }
      } catch (e) {
        console.warn(`[Reader] 读取离线预备章节 ${i} 失败:`, e)
      }
    }
    return results
  }

  async function supplyUpcomingChaptersOffline(startIndex: number, count = 10) {
    if (!book.value?.bookUrl) return
    const chaptersToSupply = await fetchUpcomingChaptersOffline(startIndex + 1, count)
    if (chaptersToSupply.length > 0) {
      invokeTTS('supplyChapters', {
        bookUrl: book.value.bookUrl,
        bookSourceUrl: book.value.origin,
        chapters: chaptersToSupply
      })
    }
  }

  function startTTS(text?: string, options: TTSOptions & { startIndex?: number, startSliceIndex?: number } = {}, interruptCurrent = true) {
    const rawText = (text || content.value.replace(/<[^>]+>/g, '')).trim()
    if (!rawText) return

    const activeHttpEngine = speechConfig.provider === 'http'
      ? speechConfig.httpTtsEngines.find(e => e.id === speechConfig.httpTtsActiveId)
      : undefined

    const finalSentences = extractDomSentences()
    if (invokeTTS('play', {
      sentences: finalSentences,
      text: finalSentences.length > 0 ? finalSentences.map(s => s.text).join('\n') : rawText,
      bookUrl: book.value?.bookUrl,
      bookSourceUrl: book.value?.origin,
      bookTitle: book.value?.name,
      coverUrl: resolveCoverForTTS(),
      chapters: chapters.value,
      currentIndex: currentIndex.value,
      startIndex: options.startIndex,
      startSliceIndex: options.startSliceIndex,
      speakerId: speechConfig.provider === 'http' ? speechConfig.httpTtsActiveId : undefined,
      speechRate: speechConfig.speechRate,
      httpTtsEngine: activeHttpEngine ? {
        id: activeHttpEngine.id,
        name: activeHttpEngine.name,
        url: activeHttpEngine.url,
      } : undefined,
    })) {
      isSpeaking.value = true
      isPaused.value = false
      void supplyUpcomingChaptersOffline(currentIndex.value, 10)
      return
    }

    const hasActiveSystemSpeech = !!synth && (synth.speaking || synth.pending || !!currentUtterance)
    const hasActiveOpenAISpeech = (ttsAudio && !ttsAudio.paused) || !!currentOpenAIAbortController

    if (interruptCurrent && (hasActiveSystemSpeech || hasActiveOpenAISpeech || isSpeaking.value || isSpeechLoading.value)) {
      stopTTS(false)
    }


    const sessionId = beginTTSSession()
    setupMediaSession(rawText)
    logTTS('startTTS', {
      sessionId,
      provider: speechConfig.provider,
      interruptCurrent,
      text: rawText.slice(0, 80),
    })

    if (
      !interruptCurrent &&
      speechConfig.provider === 'system' &&
      synth &&
      !synth.speaking &&
      isSafariSpeechFallbackMode() &&
      !systemTtsNativeEventsReliable.value
    ) {
      try {
        logTTS('startTTS cleanup idle system synth', { sessionId })
        synth.cancel()
      } catch {
        // ignore platform-specific cancel errors
      }
    }

    if (speechConfig.provider === 'openai' || speechConfig.provider === 'http') {
      // Synchronously unlock HTMLAudioElement to satisfy iOS media session requirements
      if (ttsAudio) {
        ttsAudio.play().catch(() => { })
      }

      void startOpenAITTS(rawText, options, sessionId)
      return
    }

    startSystemTTS(rawText, options, sessionId)
  }

  function pauseTTS() {
    if (invokeTTS(isPaused.value ? 'resume' : 'pause')) {
      isPaused.value = !isPaused.value
      isSpeaking.value = !isPaused.value
      return
    }

    if (speechConfig.provider === 'openai' || speechConfig.provider === 'http') {
      if (!ttsAudio) return
      if (ttsAudio.paused) {
        ttsAudio.play().catch(() => { })
        isPaused.value = false
        isSpeaking.value = true
        isSpeechTransitioning.value = false
      } else {
        ttsAudio.pause()
        isPaused.value = true
        isSpeaking.value = false
        isSpeechTransitioning.value = false
      }
      return
    }

    if (!synth) return
    if (synth.speaking && !synth.paused) {
      synth.pause()
      isPaused.value = true
    } else if (synth.paused) {
      synth.resume()
      isPaused.value = false
    }
  }

  function stopTTS(resetCallbacks = true) {
    if (invokeTTS('stop')) {
      isSpeaking.value = false
      isPaused.value = false
      // Continue execution to clear frontend state properly
    }

    const sessionId = beginTTSSession()
    logTTS('stopTTS', {
      sessionId,
      resetCallbacks,
      provider: speechConfig.provider,
      caller: captureTTSCaller(),
    })
    if (synth) {
      synth.cancel()
      currentUtterance = null
    }
    stopOpenAIAudioPlayback()
    isSpeechLoading.value = false
    isSpeaking.value = false
    isSpeechTransitioning.value = false
    isPaused.value = false
    if (resetCallbacks) {
      clearSpeechStopTimer()
    }
  }

  let loadBookSeq = 0

  /* ─── Book / chapter ops ─── */
  async function loadBook(b: Book) {
    const currentSeq = ++loadBookSeq
    loading.value = true

    // 同步占位，防止路由跳转后 ReaderView.vue onMounted 认为没书而触发 restorePersistedSession 导致新老书串台
    book.value = b
    chapters.value = []
    content.value = ''

    const latestBook = await resolveLatestShelfBook(b)
    if (currentSeq !== loadBookSeq) return
    book.value = latestBook
    appStore.markBookOpened(latestBook.bookUrl)
    currentIndex.value = latestBook.durChapterIndex || 0
    chapterScrollProgress.value = 0
    preloadedContent.value.clear()
    loadReadChapterHistory(latestBook)
    progressDirty.value = false
    lastServerProgressKey.value = ''
    chaptersLoading.value = true

    // ─── 核心 SWR / 本地优先改造 ───
    // 1. 优先极速尝试命中本地离线目录（通常 5~15ms 完成）
    let cached = await getBrowserCachedChapterList(latestBook.bookUrl).catch(() => null)
    if (!cached || cached.chapters.length === 0) {
      // 本地无 chapter_lists 记录时，尝试第二级正文容灾反推应急目录
      const fallback = await restoreChapterListFromCacheRecords(latestBook.bookUrl).catch(() => [])
      if (fallback.length > 0) {
        cached = { bookUrl: latestBook.bookUrl, chapters: fallback, updatedAt: Date.now(), totalChapterNum: fallback.length }
      }
    }

    if (currentSeq !== loadBookSeq) return

    // 2. 命中本地缓存：0ms 秒开进书！
    if (cached && cached.chapters.length > 0) {
      chapters.value = cached.chapters
      if (chapters.value.length) {
        currentIndex.value = Math.max(0, Math.min(currentIndex.value, chapters.value.length - 1))
      }
      chaptersLoading.value = false
      loading.value = false
      appLog('目录', `⚡ 本地离线目录秒开成功，共 ${cached.chapters.length} 章`, { bookUrl: latestBook.bookUrl })
      saveReaderSession()

      // 若当前离线，无需再发任何网络请求
      if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        return
      }

      // 3. 在线状态：启动后台静默重验更新（SWR Revalidate），绝不阻塞当前阅读
      void (async () => {
        try {
          appLog('目录', `后台静默检测目录更新: 《${latestBook.name}》`, { bookUrl: latestBook.bookUrl })
          const serverChapters = await getChapterList({
            bookUrl: latestBook.bookUrl,
            tocUrl: latestBook.tocUrl,
            bookSourceUrl: latestBook.origin,
          }, { timeout: 2500 })
          // 防切书串台守卫
          if (currentSeq !== loadBookSeq || book.value?.bookUrl !== latestBook.bookUrl) return

          // 目录结构变化检测：章节数变动，或首尾章/关键节点 URL 发生变化（如 EPUB 物理分片合并或网络书源更新）
          const isChaptersStale = serverChapters.length !== chapters.value.length ||
            (serverChapters.length > 0 && (
              serverChapters[0].url !== chapters.value[0]?.url ||
              serverChapters[serverChapters.length - 1].url !== chapters.value[chapters.value.length - 1]?.url ||
              serverChapters[0].title !== chapters.value[0]?.title
            ))

          if (isChaptersStale) {
            appLog('目录', `检测到目录结构版本更新：从 ${chapters.value.length} 章同步至 ${serverChapters.length} 章`, { bookUrl: latestBook.bookUrl })
            chapters.value = serverChapters
            if (chapters.value.length) {
              currentIndex.value = Math.max(0, Math.min(currentIndex.value, chapters.value.length - 1))
            }
            saveReaderSession()
            // 异步落盘并清理孤儿章节
            void setBrowserCachedChapterList(latestBook.bookUrl, serverChapters, serverChapters.length)
              .then(() => cleanupOrphanChapters(latestBook.bookUrl, new Set(serverChapters.map((c) => c.url).filter(Boolean))))
              .catch(() => undefined)
          }
        } catch (err) {
          // 后台检测失败静默忽略，不打扰用户当前阅读
          appLog('目录', '后台静默检测目录更新失败(网络异常)，继续保持本地离线目录', { err: String(err) })
        }
      })()

      return
    }

    // 4. 本地完全无离线目录（首次打开未缓存书籍）：需要走网络请求
    if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      chaptersLoading.value = false
      loading.value = false
      appLog('目录', '❌ 离线状态且本地无目录缓存，无法进入书籍')
      throw new Error('离线状态且本地无目录缓存，请联网后重试')
    }

    try {
      appLog('目录', `本地无缓存，开始请求远端目录: 《${latestBook.name}》`, { bookUrl: latestBook.bookUrl })
      const serverChapters = await getChapterList({
        bookUrl: latestBook.bookUrl,
        tocUrl: latestBook.tocUrl,
        bookSourceUrl: latestBook.origin,
      })
      if (currentSeq !== loadBookSeq || book.value?.bookUrl !== latestBook.bookUrl) return

      chapters.value = serverChapters
      if (!serverChapters || serverChapters.length === 0) {
        loading.value = false
        throw new Error('书源解析目录为空，目标网站可能已失效或开启了防爬验证')
      }
      appLog('目录', `远端目录获取成功，共 ${chapters.value.length} 章，准备落盘本地`, { bookUrl: latestBook.bookUrl })
      void setBrowserCachedChapterList(latestBook.bookUrl, chapters.value, chapters.value.length)
        .then(() => cleanupOrphanChapters(latestBook.bookUrl, new Set(chapters.value.map((c) => c.url).filter(Boolean))))
        .catch((err) => appLog('目录', '离线目录落盘失败', { err: String(err) }))

      if (chapters.value.length) {
        currentIndex.value = Math.max(0, Math.min(currentIndex.value, chapters.value.length - 1))
      }
      saveReaderSession()
    } catch (error) {
      if (currentSeq !== loadBookSeq) return
      appLog('目录', `远端目录获取失败: ${(error as Error).message || String(error)}`, { bookUrl: latestBook.bookUrl })
      loading.value = false
      throw error
    } finally {
      if (currentSeq === loadBookSeq) {
        chaptersLoading.value = false
      }
    }
  }

  function setActiveChapterState(index: number, chapterContent: string, progress = 0) {
    currentIndex.value = index
    content.value = chapterContent
    chapterScrollProgress.value = Math.max(0, Math.min(1, progress))
    if (book.value) {
      book.value.durChapterIndex = index
      book.value.durChapterTitle = chapters.value[index]?.title || book.value.durChapterTitle
      book.value.durChapterTime = Date.now()
      shelfStore.updateBookProgress({
        bookUrl: book.value.bookUrl,
        durChapterIndex: book.value.durChapterIndex,
        durChapterTitle: book.value.durChapterTitle,
        durChapterTime: book.value.durChapterTime,
      })
    }
    syncLocalBookProgress(chapterScrollProgress.value)
    if (book.value) {
      saveRecentReadBook(book.value)
    }
    localStorage.setItem('reader-currentIndex', String(index))
    saveReaderSession()
    markProgressDirty()
    triggerOpportunisticOutboxSync()
  }

  async function persistProgress(index = currentIndex.value, progress = chapterScrollProgress.value) {
    const payload = currentServerProgressPayload(index, progress)
    if (!payload) return
    await saveBookProgress(payload).then(() => {
      progressDirty.value = false
      lastServerProgressKey.value = `${payload.bookUrl}::${payload.index}::${payload.position}`
      triggerOpportunisticOutboxSync()
    }).catch(() => {
      // 失败时入队 Outbox，等待联网后自动补推
      queueProgressToOutbox(payload)
    })
  }

  async function flushProgressToServer(force = false) {
    const payload = currentServerProgressPayload()
    if (!payload) return
    const nextKey = `${payload.bookUrl}::${payload.index}::${payload.position}`
    if (!force && !progressDirty.value && lastServerProgressKey.value === nextKey) return
    await persistProgress(payload.index, chapterScrollProgress.value)
  }

  function flushProgressToServerKeepalive(force = false) {
    const payload = currentServerProgressPayload()
    if (!payload || typeof fetch === 'undefined') return
    const nextKey = `${payload.bookUrl}::${payload.index}::${payload.position}`
    if (!force && !progressDirty.value && lastServerProgressKey.value === nextKey) return

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    const token = localStorage.getItem('accessToken')
    if (token) {
      headers.Authorization = token
    }

    const baseUrl = (http.defaults.baseURL || '/reader3').replace(/\/+$/, '')
    void fetch(`${baseUrl}/saveBookProgress`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // keepalive 失败时入队 Outbox，等待联网后自动补推
      if (payload) queueProgressToOutbox(payload)
    })
    progressDirty.value = false
    lastServerProgressKey.value = nextKey
  }

  async function fetchChapterContent(index: number, forceRefresh = false) {
    if (!book.value || !chapters.value[index]) return null

    if (!forceRefresh && preloadedContent.value.has(index)) {
      return preloadedContent.value.get(index) || null
    }

    const chapter = chapters.value[index]

    // 废除 useBrowserCache = !isLocalTxt：统一对所有书籍（含本地书）开放客户端离线写入与读取
    // 这样断网时用户连自己上传的书也能阅读（前提是已离线下载到本机）
    const browserCached = await getBrowserCachedChapter(book.value.bookUrl, chapter.url).catch(() => null)

    if (!forceRefresh && browserCached) {
      appLog('正文', `第 ${index} 章《${chapter.title}》读取完成 (命中本机离线缓存)`, { size: browserCached.length })
      return browserCached
    }

    if (!appStore.isOnline) {
      if (browserCached) {
        appLog('正文', `第 ${index} 章《${chapter.title}》读取完成 (离线命中)`, { size: browserCached.length })
        return browserCached
      }
      appLog('正文', `第 ${index} 章《${chapter.title}》读取失败: 当前处于离线状态且未下载到本机`)
      throw new Error('当前处于离线状态，且该章节未缓存到本机')
    }

    let chapterContent = ''
    try {
      appLog('正文', `第 ${index} 章《${chapter.title}》发起远端网络请求`)
      chapterContent = await getBookContent({
        chapterUrl: chapter.url,
        bookSourceUrl: book.value.origin,
        refresh: forceRefresh ? 1 : 0,
      }, { timeout: 2500 })
      appLog('正文', `第 ${index} 章《${chapter.title}》远端获取成功，写入本机离线`, { size: chapterContent.length })
    } catch (error) {
      if (browserCached) {
        appLog('正文', `第 ${index} 章《${chapter.title}》网络请求失败，降级使用本机缓存`)
        appStore.showToast('网络请求失败，已切换到本地缓存章节', 'warning')
        return browserCached
      }
      appLog('正文', `第 ${index} 章《${chapter.title}》网络请求失败: ${(error as Error).message}`)
      throw error
    }

    // 统一写入本机离线库（含本地书）
    await setBrowserCachedChapter({
      bookUrl: book.value.bookUrl,
      chapterUrl: chapter.url,
      chapterTitle: chapter.title,
      content: chapterContent,
    }).catch(() => undefined)

    return chapterContent
  }

  let loadChapterSeq = 0

  async function loadChapter(index: number, forceRefresh = false) {
    if (!book.value || !chapters.value[index]) {
      loading.value = false
      return
    }
    const currentSeq = ++loadChapterSeq

    loading.value = true
    try {
      const chapterContent = await fetchChapterContent(index, forceRefresh)
      if (currentSeq !== loadChapterSeq) return
      if (chapterContent == null) return

      const previousSavedIndex = book.value.durChapterIndex ?? 0
      const previousSavedProgress = decodeServerProgress(book.value.durChapterPos)
      const isOpeningSavedChapter = !forceRefresh && index === previousSavedIndex
      const initialProgress = isOpeningSavedChapter ? previousSavedProgress : 0

      setActiveChapterState(index, chapterContent, initialProgress)
      markChapterAsRead(index)
      appStore.markChapterRead(book.value.bookUrl, index, chapters.value.length)

      if (!isOpeningSavedChapter) {
        void persistProgress(index, 0).catch(() => undefined)
      }

      if (config.enablePreload) {
        setTimeout(() => preloadAroundChapter(index), forceRefresh ? 1500 : 1000)
      }
    } finally {
      if (currentSeq === loadChapterSeq) {
        loading.value = false
      }
    }
  }

  async function preloadAroundChapter(index: number) {
    if (!book.value || !config.enablePreload) return
    const targets = [index + 1, index + 2, index - 1]
      .filter((target, pos, list) => target >= 0 && target < chapters.value.length && list.indexOf(target) === pos)
    for (const target of targets) {
      await preloadNextChapter(target)
    }
  }

  async function preloadNextChapter(index: number) {
    if (!book.value || !config.enablePreload || index >= chapters.value.length || preloadedContent.value.has(index)) return

    // Keep max 3 preloaded chapters
    if (preloadedContent.value.size > 3) {
      const firstKey = preloadedContent.value.keys().next().value
      if (firstKey !== undefined) preloadedContent.value.delete(firstKey)
    }

    try {
      const res = await fetchChapterContent(index)
      if (!res) return
      preloadedContent.value.set(index, res)
    } catch { /* ignore */ }
  }

  function normalizeChapterTitle(title?: string) {
    return (title || '')
      .replace(/\s+/g, '')
      .replace(/[^\p{L}\p{N}]/gu, '')
      .toLowerCase()
  }

  function resolveChapterIndexByTitle(list: BookChapter[], targetTitle?: string, fallbackIndex = 0) {
    if (!list.length) return 0
    const normalizedTarget = normalizeChapterTitle(targetTitle)
    if (!normalizedTarget) {
      return Math.max(0, Math.min(list.length - 1, fallbackIndex))
    }

    const exactIndex = list.findIndex((chapter) => normalizeChapterTitle(chapter.title) === normalizedTarget)
    if (exactIndex >= 0) return exactIndex

    const partialIndex = list.findIndex((chapter) => {
      const title = normalizeChapterTitle(chapter.title)
      return title.includes(normalizedTarget) || normalizedTarget.includes(title)
    })
    if (partialIndex >= 0) return partialIndex

    return Math.max(0, Math.min(list.length - 1, fallbackIndex))
  }

  /* ─── Switch Source ─── */
  async function switchSource(newUrl: string, sourceUrl: string) {
    if (!book.value) return
    const previousChapterTitle = currentChapter.value?.title || book.value.durChapterTitle
    const previousIndex = currentIndex.value
    const previousProgress = chapterScrollProgress.value
    loading.value = true
    try {
      const updatedBook = await apiSetBookSource({
        bookUrl: book.value.bookUrl,
        newUrl,
        bookSourceUrl: sourceUrl,
      })
      if (!updatedBook) return null

      await loadBook(updatedBook)
      const targetIndex = resolveChapterIndexByTitle(
        chapters.value,
        previousChapterTitle,
        typeof updatedBook.durChapterIndex === 'number' ? updatedBook.durChapterIndex : previousIndex,
      )
      await loadChapter(targetIndex)
      setChapterScrollProgress(previousProgress)
      await shelfStore.fetchBooks().catch(() => undefined)
      return updatedBook
    } finally {
      loading.value = false
    }
  }

  async function refreshContent() {
    if (!book.value || !chapters.value[currentIndex.value]) return
    loading.value = true
    try {
      const chapterContent = await fetchChapterContent(currentIndex.value, true)
      if (chapterContent == null) return
      setActiveChapterState(currentIndex.value, chapterContent, chapterScrollProgress.value)
      void preloadAroundChapter(currentIndex.value)
    } finally {
      loading.value = false
    }
  }

  async function refreshChapters() {
    if (!book.value) return
    chaptersLoading.value = true
    try {
      preloadedContent.value.clear()
      const refreshed = await getChapterList({
        bookUrl: book.value.bookUrl,
        bookSourceUrl: book.value.origin,
        refresh: 1,
      })
      chapters.value = refreshed
      // 刷新成功：落盘新目录 + 清理孤儿章节正文
      void setBrowserCachedChapterList(book.value.bookUrl, refreshed, refreshed.length)
        .then(() => cleanupOrphanChapters(book.value!.bookUrl, new Set(refreshed.map((c) => c.url).filter(Boolean))))
        .catch(() => undefined)
      // 智能匹配目标章节：优先按原章节 URL / 标题对齐，避免下标偏移导致跳章
      const oldChapter = currentChapter.value
      let targetIndex = -1
      if (oldChapter) {
        if (oldChapter.url) {
          targetIndex = refreshed.findIndex((c) => c.url === oldChapter.url)
        }
        if (targetIndex < 0 && oldChapter.title) {
          targetIndex = refreshed.findIndex((c) => c.title === oldChapter.title)
        }
      }
      if (targetIndex < 0) {
        targetIndex = Math.max(0, Math.min(refreshed.length - 1, currentIndex.value))
      }
      if (chapters.value[targetIndex]) {
        await loadChapter(targetIndex, true)
      }
    } finally {
      chaptersLoading.value = false
    }
  }

  function setChapterScrollProgress(value: number) {
    chapterScrollProgress.value = Math.max(0, Math.min(1, value))
    syncLocalBookProgress(chapterScrollProgress.value)
    saveReaderSession()
    markProgressDirty()
  }

  async function nextChapter() {
    if (hasNext.value) {
      const completedBook = book.value ? { ...book.value } : null
      const completedChapter = currentChapter.value ? { ...currentChapter.value } : null
      const completedContent = content.value
      await loadChapter(currentIndex.value + 1)
      if (completedBook && completedChapter && completedContent) {
        void (async () => {
          const loadedMemory = (await aiBookStore.load(completedBook).catch(() => null)) as { enabled?: boolean } | null
          if (!loadedMemory || !loadedMemory.enabled) return null
          return aiBookStore.generateChapterMemory({
            bookUrl: completedBook.bookUrl,
            chapterIndex: completedChapter.index,
            mode: 'auto',
          })
        })().catch(() => null)
      }
    }
  }

  async function prevChapter() {
    if (hasPrev.value) {
      await loadChapter(currentIndex.value - 1)
    }
  }

  /* ─── Replace Rules（含本地镜像，离线可用） ─── */
  const REPLACE_RULES_KEY = 'reader_replace_rules'

  function loadCachedReplaceRules(): ReplaceRule[] {
    try {
      const raw = localStorage.getItem(REPLACE_RULES_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed as ReplaceRule[] : []
    } catch {
      return []
    }
  }

  function saveCachedReplaceRules(rules: ReplaceRule[]) {
    try {
      localStorage.setItem(REPLACE_RULES_KEY, JSON.stringify(rules))
    } catch (e) {
      console.warn('saveCachedReplaceRules 失败', e)
    }
  }

  async function fetchReplaceRules() {
    // 1. 本地镜像秒出
    const cached = loadCachedReplaceRules()
    if (cached.length > 0 && replaceRules.value.length === 0) {
      replaceRules.value = cached
    }
    // 若离线直接返回，杜绝网络等待
    if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return
    }
    // 2. 在线静默刷新
    try {
      const rules = await getReplaceRules()
      replaceRules.value = rules
      // 成功后落盘本地镜像
      saveCachedReplaceRules(rules)
    } catch {
      if (replaceRules.value.length === 0) {
        const fallback = loadCachedReplaceRules()
        if (fallback.length > 0) {
          replaceRules.value = fallback
        }
      }
    }
  }

  /* ─── Bookmarks（含本地镜像，离线可用） ─── */
  const bookmarksCacheKey = (bookUrl: string) => `reader_bookmarks_${bookUrl}`

  function loadCachedBookmarks(bookUrl: string): Bookmark[] {
    try {
      const raw = localStorage.getItem(bookmarksCacheKey(bookUrl))
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed as Bookmark[] : []
    } catch {
      return []
    }
  }

  function saveCachedBookmarks(bookUrl: string, items: Bookmark[]) {
    try {
      localStorage.setItem(bookmarksCacheKey(bookUrl), JSON.stringify(items))
    } catch (e) {
      console.warn('saveCachedBookmarks 失败', e)
    }
  }

  async function fetchBookmarks() {
    // 1. 本地镜像秒出
    if (book.value) {
      const cached = loadCachedBookmarks(book.value.bookUrl)
      if (cached.length > 0 && bookmarks.value.length === 0) {
        bookmarks.value = cached
      }
    }
    // 若离线直接返回
    if (!isNetworkOnline() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return
    }
    // 2. 在线静默刷新
    try {
      const all = await getBookmarks()
      if (book.value) {
        bookmarks.value = all.filter(b => b.bookName === book.value?.name && b.bookAuthor === book.value?.author)
        saveCachedBookmarks(book.value.bookUrl, bookmarks.value)
      } else {
        bookmarks.value = all
      }
    } catch {
      if (book.value && bookmarks.value.length === 0) {
        bookmarks.value = loadCachedBookmarks(book.value.bookUrl)
      }
    }
  }

  async function addBookmark(pos: number = 0, snippet: string = '') {
    if (!book.value || !currentChapter.value) return
    const b: Bookmark = {
      bookName: book.value.name,
      bookAuthor: book.value.author,
      chapterIndex: currentIndex.value,
      chapterName: currentChapter.value.title,
      chapterPos: pos,
      bookText: snippet || content.value.slice(0, 50).replace(/<[^>]+>/g, ''),
      time: Date.now(),
      content: '',
    }
    // 离线时先写入本地镜像，联网后同步
    const updated = [...bookmarks.value, b]
    bookmarks.value = updated
    saveCachedBookmarks(book.value.bookUrl, updated)
    try {
      await saveBookmark(b)
      await fetchBookmarks()
    } catch {
      // 网络失败：保留本地镜像，Toast 提示
      appStore.showToast('离线添加书签成功，联网后自动同步', 'warning')
    }
  }

  async function removeBookmark(b: Bookmark) {
    // 先更新本地镜像
    const updated = bookmarks.value.filter(item => item !== b)
    bookmarks.value = updated
    if (book.value) {
      saveCachedBookmarks(book.value.bookUrl, updated)
    }
    try {
      await apiDeleteBookmark(b)
      await fetchBookmarks()
    } catch {
      appStore.showToast('离线删除书签成功，联网后自动同步', 'warning')
    }
  }

  async function removeBookmarks(items: Bookmark[]) {
    if (!items.length) return
    // 先更新本地镜像
    const updated = bookmarks.value.filter(item => !items.includes(item))
    bookmarks.value = updated
    if (book.value) {
      saveCachedBookmarks(book.value.bookUrl, updated)
    }
    try {
      await apiDeleteBookmarks(items)
      await fetchBookmarks()
    } catch {
      appStore.showToast('离线删除书签成功，联网后自动同步', 'warning')
    }
  }

  function clear() {
    book.value = null
    chapters.value = []
    content.value = ''
    currentIndex.value = 0
    chapterScrollProgress.value = 0
    readChapterKeys.value = new Set()
    stopAutoReading()
  }

  /* ─── Panel visibility ─── */
  const activePanel = ref<ReaderPanel>(null)
  const panelParent = ref<ReaderPanel>(null)

  function openPanel(panel: ReaderPanel, parent: ReaderPanel = null) {
    activePanel.value = panel
    panelParent.value = parent
  }

  function togglePanel(panel: ReaderPanel, parent: ReaderPanel = null) {
    if (activePanel.value === panel) {
      closePanel()
      return
    }
    openPanel(panel, parent)
  }

  function backPanel() {
    if (panelParent.value) {
      activePanel.value = panelParent.value
      panelParent.value = null
      return
    }
    activePanel.value = null
  }

  function closePanel() {
    activePanel.value = null
    panelParent.value = null
  }

  return {
    book, chapters, currentIndex, content, loading, chaptersLoading,
    currentChapter, currentChapterDisplayTitle, hasNext, hasPrev, readingProgress,
    loadBook, loadChapter, fetchChapterContent, setActiveChapterState, refreshContent, nextChapter, prevChapter, clear,
    chapterScrollProgress, setChapterScrollProgress,
    getPersistedReaderSession, restorePersistedSession,
    persistProgress, flushProgressToServer, flushProgressToServerKeepalive, flushProgressOutbox, triggerOpportunisticOutboxSync,
    config, updateConfig, resetConfig, saveConfig, updateCustomTheme,
    themeIndex, isNight, currentTheme, setThemeIndex, toggleNight, CUSTOM_THEME_INDEX,
    autoReading, autoReadingTimer, toggleAutoReading, stopAutoReading,
    activePanel, openPanel, togglePanel, backPanel, closePanel,
    bookmarks, fetchBookmarks, addBookmark, removeBookmark, removeBookmarks,
    readChapterKeys, isChapterRead, markChapterAsRead,
    replaceRules, fetchReplaceRules,
    switchSource, preloadNextChapter, preloadAroundChapter,
    refreshChapters,
    isSpeaking, isSpeechLoading, isPaused, isSpeechTransitioning, startTTS, pauseTTS, stopTTS, beginTTSSession,
    fetchUpcomingChaptersOffline, supplyUpcomingChaptersOffline,
    voiceList, speechConfig, speechStopAt, speechProviderLabel, openAISpeechConfigured,
    systemTtsNativeEventsReliable,
    fetchVoices, setVoiceName, setSpeechProvider, setSpeechRate, setSpeechPitch, setSpeechStopTimer, clearSpeechStopTimer,
    addHttpTtsEngine, removeHttpTtsEngine, setActiveHttpTtsEngine, setOpenAISpeechSource, setOpenAISpeechBaseUrl, setOpenAISpeechApiKey, setOpenAISpeechModel, setOpenAISpeechVoice, setOpenAISpeechFormat, setOpenAISpeechRequestMode, preloadOpenAITTS,
    setPreloadCount, setGapReduction, syncTTSConfigToNative, updateNativeTTSSlices,
    displayContent, processContentForDisplay,
    isAutoScrolling,
    initSpeechConfig,
    availableSourcesPool,
    getCachedAvailableSources,
    setCachedAvailableSources,
    clearCachedAvailableSources,
  }
})
