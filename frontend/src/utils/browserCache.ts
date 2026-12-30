import { invokeData, isNativeApp } from './nativeBridge'
import { appLog } from './appLogger'
import { compressImageToThumbnail } from './imageCompress'
import type { BookChapter } from '../types'

const DB_NAME = 'reader-browser-cache'
const DB_VERSION = 3
const STORE_NAME = 'chapters'
const CHAPTER_LIST_STORE = 'chapter_lists'
const COVER_CACHE_STORE = 'covers'
let dbPromise: Promise<IDBDatabase> | null = null

export interface BrowserCoverCacheRecord {
  key: string
  coverUrl?: string
  dataUrl: string
  updatedAt: number
}

export interface BrowserChapterCacheRecord {
  key: string
  bookUrl: string
  chapterUrl: string
  chapterTitle: string
  content: string
  size: number
  updatedAt: number
}

export interface BrowserBookCacheSummary {
  bookUrl: string
  cachedChapterCount: number
  bytes: number
  updatedAt: number
}

/** 章节目录缓存记录 */
export interface BrowserChapterListRecord {
  bookUrl: string
  chapters: BookChapter[]
  totalChapterNum: number
  updatedAt: number
}

function cacheKey(bookUrl: string, chapterUrl: string) {
  return `${bookUrl}::${chapterUrl}`
}

export function resetDbInstance() {
  if (dbPromise) {
    dbPromise.then((db) => {
      try {
        db.close()
      } catch {
        // ignore
      }
    }).catch(() => { })
  }
  dbPromise = null
}

function isRecoverableDatabaseError(err: unknown): boolean {
  if (!err) return false
  const errStr = String(err).toLowerCase()
  const name = typeof err === 'object' && err !== null && 'name' in err ? String((err as any).name) : ''
  return (
    name === 'InvalidStateError' ||
    name === 'UnknownError' ||
    name === 'AbortError' ||
    name === 'TransactionInactiveError' ||
    errStr.includes('closing') ||
    errStr.includes('closed') ||
    errStr.includes('invalidstateerror') ||
    errStr.includes('unknownerror') ||
    errStr.includes('connection to indexed database') ||
    errStr.includes('server lost') ||
    errStr.includes('internal error')
  )
}

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)

      request.onerror = () => {
        dbPromise = null
        reject(request.error)
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          try {
            db.close()
          } catch {
            // ignore
          }
          dbPromise = null
        }
        db.onclose = () => {
          dbPromise = null
        }
        db.onerror = () => {
          dbPromise = null
        }
        resolve(db)
      }
      request.onupgradeneeded = () => {
        const db = request.result
        // v1: chapters 表
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })
          store.createIndex('bookUrl', 'bookUrl', { unique: false })
          store.createIndex('updatedAt', 'updatedAt', { unique: false })
        }
        // v2: chapter_lists 表（目录离线持久化）
        if (!db.objectStoreNames.contains(CHAPTER_LIST_STORE)) {
          db.createObjectStore(CHAPTER_LIST_STORE, { keyPath: 'bookUrl' })
        }
        // v3: covers 表（封面离线持久化）
        if (!db.objectStoreNames.contains(COVER_CACHE_STORE)) {
          db.createObjectStore(COVER_CACHE_STORE, { keyPath: 'key' })
        }
      }
    }).catch((error: unknown) => {
      dbPromise = null
      throw error
    })
  }
  return dbPromise!
}

// 页面可见性联动：当从系统分享面板/后台恢复前台时，若连接已被 WebKit 挂起，重置连接句柄以便自愈
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && dbPromise) {
      dbPromise.then((db) => {
        // 部分浏览器提供已关闭状态探测
        if ((db as any).closed) {
          dbPromise = null
        }
      }).catch(() => {
        dbPromise = null
      })
    }
  })
}

/**
 * 在指定 store 上执行事务。
 * storeName 默认为 chapters，chapter_lists 表需显式传入。
 * 具备断线自动自愈机制 (Auto-Reconnect & Retry)：
 * 若底层连接因 WebKit 挂起进入 closing/closed 状态，自动销毁句柄并重试一次全新连接。
 */
async function withStore<T>(
  mode: IDBTransactionMode,
  handler: (store: IDBObjectStore) => Promise<T>,
  storeName: string = STORE_NAME,
  isRetry: boolean = false,
): Promise<T> {
  let db: IDBDatabase
  try {
    db = await openDb()
  } catch (err) {
    dbPromise = null
    throw err
  }

  try {
    return await new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction
      try {
        tx = db.transaction(storeName, mode)
      } catch (syncErr) {
        // 同步抛出 InvalidStateError (如: The database connection is closing.)
        return reject(syncErr)
      }

      const store = tx.objectStore(storeName)
      let result: T

      tx.oncomplete = () => {
        resolve(result)
      }
      tx.onerror = () => {
        reject(tx.error)
      }
      tx.onabort = () => {
        reject(tx.error || new Error('IndexedDB 事务已中止'))
      }

      handler(store)
        .then((res) => {
          result = res
        })
        .catch((error) => {
          reject(error)
        })
    })
  } catch (err) {
    if (!isRetry && isRecoverableDatabaseError(err)) {
      appLog('系统', '检测到 IndexedDB 异常断连或服务端脱机，避让退避后自动重连并重试事务', {
        storeName,
        err: String(err),
      })
      resetDbInstance()
      // 防抖避让等待，给 WebKit StorageProcess 释放旧进程锁的时间
      await new Promise((resolve) => setTimeout(resolve, 100))
      return withStore(mode, handler, storeName, true)
    }
    throw err
  }
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function getBrowserCachedChapter(bookUrl: string, chapterUrl: string) {
  return withStore('readonly', async (store) => {
    const result = await requestToPromise(store.get(cacheKey(bookUrl, chapterUrl)))
    const record = result as BrowserChapterCacheRecord | undefined
    return record?.content || null
  })
}

export async function setBrowserCachedChapter(params: {
  bookUrl: string
  chapterUrl: string
  chapterTitle?: string
  content: string
}) {
  // Native 双写：失败不阻塞 IndexedDB 写入（IndexedDB 为权威兜底）
  // 巨型内容防爆保护：若单章文本异常巨大（> 250KB），跳过向 Native Bridge 的无用大对象全量 IPC 拷贝
  if (isNativeApp()) {
    const rawLen = params.content ? params.content.length : 0
    if (rawLen <= 250 * 1024) {
      void invokeData('saveCache', params).catch((e) => {
        console.error('Native saveCache error', e)
      })
    } else {
      appLog('正文', `单章正文过大 (${(rawLen / 1024).toFixed(1)}KB > 250KB)，安全跳过原生 Bridge 冗余全量拷贝`, {
        chapterTitle: params.chapterTitle,
      })
    }
  }

  const record: BrowserChapterCacheRecord = {
    key: cacheKey(params.bookUrl, params.chapterUrl),
    bookUrl: params.bookUrl,
    chapterUrl: params.chapterUrl,
    chapterTitle: params.chapterTitle || '',
    content: params.content,
    size: new Blob([params.content]).size,
    updatedAt: Date.now(),
  }

  // 增量同步更新 LocalStorage 摘要快照，使书架 0ms 秒开无需每次扫表
  try {
    const snapshot = loadBrowserCacheSummarySnapshot()
    const existing = snapshot.find((s) => s.bookUrl === params.bookUrl)
    if (existing) {
      existing.cachedChapterCount += 1
      existing.bytes += record.size
      existing.updatedAt = record.updatedAt
    } else {
      snapshot.push({
        bookUrl: params.bookUrl,
        cachedChapterCount: 1,
        bytes: record.size,
        updatedAt: record.updatedAt,
      })
    }
    saveBrowserCacheSummarySnapshot(snapshot)
  } catch {
    // ignore
  }

  return withStore('readwrite', async (store) => {
    await requestToPromise(store.put(record))
  })
}

export async function deleteBrowserBookCache(bookUrl: string) {
  // 同时清理 chapters 表与 chapter_lists 表
  await Promise.all([
    withStore('readwrite', async (store) => {
      const index = store.index('bookUrl')
      const records = await requestToPromise(index.getAll(IDBKeyRange.only(bookUrl)))
      await Promise.all((records as BrowserChapterCacheRecord[]).map((record) => requestToPromise(store.delete(record.key))))
    }, STORE_NAME),
    withStore('readwrite', async (store) => {
      await requestToPromise(store.delete(bookUrl))
    }, CHAPTER_LIST_STORE),
  ])

  // 深度彻底清理：同步清理该书在 LocalStorage 中的所有记录（已读历史、TTS进度、书签与阅读会话）
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(`reader-read-history-${bookUrl}`)
      localStorage.removeItem(`tts_cursor_${bookUrl}`)
      localStorage.removeItem(`reader-bookmarks-${bookUrl}`)
      const lastSessionRaw = localStorage.getItem('reader-last-session')
      if (lastSessionRaw && lastSessionRaw.includes(bookUrl)) {
        localStorage.removeItem('reader-last-session')
      }
      // 同步更新离线摘要本地快照
      const snapshot = loadBrowserCacheSummarySnapshot()
      if (snapshot.some((s) => s.bookUrl === bookUrl)) {
        saveBrowserCacheSummarySnapshot(snapshot.filter((s) => s.bookUrl !== bookUrl))
      }
    } catch {
      // 忽略存储访问异常
    }
  }
}

export async function countBrowserBookCache(bookUrl: string) {
  const summaries = await listBrowserCacheSummary()
  return summaries.find((item) => item.bookUrl === bookUrl)?.cachedChapterCount || 0
}

export async function listBrowserCachedChapterUrls(bookUrl: string) {
  return withStore('readonly', async (store) => {
    const index = store.index('bookUrl')
    // 零正文内存保护：优先使用 getAllKeys 只拉取主键标识，绝不反序列化 content 正文
    try {
      if (typeof index.getAllKeys === 'function') {
        const keys = await requestToPromise(index.getAllKeys(IDBKeyRange.only(bookUrl)))
        const prefix = `${bookUrl}::`
        const urls = new Set<string>()
        for (const k of keys) {
          const keyStr = String(k)
          if (keyStr.startsWith(prefix)) {
            urls.add(keyStr.slice(prefix.length))
          }
        }
        return urls
      }
    } catch {
      // 降级兜底
    }
    const records = await requestToPromise(index.getAll(IDBKeyRange.only(bookUrl)))
    return new Set((records as BrowserChapterCacheRecord[]).map((record) => record.chapterUrl).filter(Boolean))
  })
}

/**
 * 轻量化获取所有书籍的离线缓存摘要：
 * 采用 openKeyCursor 索引游标仅扫描 URL 主键计数，绝不反序列化正文 content。
 * 针对 1500+ 海量离线章节，将内存峰值从百兆降至不足 0.5MB，彻底根除 OOM 闪退。
 */
export async function listBrowserCacheSummary(): Promise<BrowserBookCacheSummary[]> {
  return withStore('readonly', async (store) => {
    const index = store.index('bookUrl')
    const countMap = new Map<string, number>()

    return new Promise<BrowserBookCacheSummary[]>((resolve, reject) => {
      let request: IDBRequest
      try {
        // openKeyCursor 仅在 B-Tree 索引树上流式遍历，不加载数据实体
        request = (index.openKeyCursor ? index.openKeyCursor() : index.openCursor()) as IDBRequest
      } catch (e) {
        return reject(e)
      }

      request.onsuccess = () => {
        const cursor = request.result as IDBCursor | null
        if (cursor) {
          const bookUrl = String(cursor.key)
          countMap.set(bookUrl, (countMap.get(bookUrl) || 0) + 1)
          cursor.continue()
        } else {
          // 遍历结束，结合已有快照补充 bytes/updatedAt，避免昂贵的正文 I/O
          const oldSnapshot = loadBrowserCacheSummarySnapshot()
          const oldMap = new Map(oldSnapshot.map((item) => [item.bookUrl, item]))

          const result: BrowserBookCacheSummary[] = Array.from(countMap.entries()).map(([bookUrl, count]) => {
            const old = oldMap.get(bookUrl)
            return {
              bookUrl,
              cachedChapterCount: count,
              bytes: old && old.bytes ? old.bytes : count * 15 * 1024, // 估算 15KB/章
              updatedAt: old && old.updatedAt ? old.updatedAt : Date.now(),
            }
          }).sort((a, b) => b.updatedAt - a.updatedAt)

          saveBrowserCacheSummarySnapshot(result)
          resolve(result)
        }
      }
      request.onerror = () => reject(request.error)
    })
  })
}

const BROWSER_CACHE_SUMMARY_SNAPSHOT_KEY = 'reader_browser_cache_summary_snapshot'

/** 读取本地离线持久化的缓存摘要快照，用于 0ms 秒开渲染 */
export function loadBrowserCacheSummarySnapshot(): BrowserBookCacheSummary[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(BROWSER_CACHE_SUMMARY_SNAPSHOT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** 持久化缓存摘要快照到 localStorage */
export function saveBrowserCacheSummarySnapshot(summaries: BrowserBookCacheSummary[]) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(BROWSER_CACHE_SUMMARY_SNAPSHOT_KEY, JSON.stringify(summaries))
  } catch {
    // 忽略存储超限异常
  }
}

export async function clearAllBrowserCache() {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(BROWSER_CACHE_SUMMARY_SNAPSHOT_KEY)
    } catch {
      // ignore
    }
  }
  return withStore('readwrite', async (store) => {
    await requestToPromise(store.clear())
  })
}

// ─── 章节目录离线持久化（chapter_lists 表） ───

/** 写入书籍目录到本地 IndexedDB */
export async function setBrowserCachedChapterList(bookUrl: string, chapters: BookChapter[], totalChapterNum: number) {
  if (!bookUrl || !chapters?.length) return
  // 深度脱敏：将 Vue Proxy 响应式对象转换为纯原生 JS 数组，规避 WebKit 的 DataCloneError
  const plainChapters: BookChapter[] = JSON.parse(JSON.stringify(chapters))

  return withStore('readwrite', async (store) => {
    const record: BrowserChapterListRecord = {
      bookUrl,
      chapters: plainChapters,
      totalChapterNum,
      updatedAt: Date.now(),
    }
    await requestToPromise(store.put(record))
    appLog('目录', `成功落盘离线目录到 IndexedDB (${plainChapters.length} 章)`, { bookUrl })
  }, CHAPTER_LIST_STORE)
}

/** 读取书籍目录的本地缓存（离线时作为主力数据源） */
export async function getBrowserCachedChapterList(bookUrl: string): Promise<BrowserChapterListRecord | null> {
  try {
    return await withStore('readonly', async (store) => {
      const result = await requestToPromise(store.get(bookUrl))
      return (result as BrowserChapterListRecord | undefined) || null
    }, CHAPTER_LIST_STORE)
  } catch (err) {
    appLog('目录', `读取离线目录 IndexedDB 异常`, { bookUrl, err: String(err) })
    return null
  }
}

/**
 * 第二级容灾：从已离线正文表（chapters）中逆向恢复目录
 * 当本地离线目录表为空或损坏、但存在已缓存正文时触发，确保断网下书籍依然可读
 */
export async function restoreChapterListFromCacheRecords(bookUrl: string): Promise<BookChapter[]> {
  try {
    return await withStore('readonly', async (store) => {
      const index = store.index('bookUrl')
      const records = (await requestToPromise(index.getAll(IDBKeyRange.only(bookUrl)))) as BrowserChapterCacheRecord[]
      if (!records || !records.length) return []

      appLog('目录', `触发第二级正文容灾反推，找到已离线正文记录 ${records.length} 条`, { bookUrl })

      return records.map((r, i) => ({
        index: i,
        title: r.chapterTitle || `第 ${i + 1} 章`,
        url: r.chapterUrl,
      }))
    }, STORE_NAME)
  } catch (err) {
    appLog('目录', `正文容灾反推目录失败`, { bookUrl, err: String(err) })
    return []
  }
}

/**
 * 清理孤儿章节正文：删除指定 bookUrl 下不在 validChapterUrls 集合中的所有正文记录。
 * 在目录刷新后 chapter.url 变化时调用，避免旧缓存成孤儿。
 */
export async function cleanupOrphanChapters(bookUrl: string, validChapterUrls: Set<string>) {
  return withStore('readwrite', async (store) => {
    const index = store.index('bookUrl')
    const records = await requestToPromise(index.getAll(IDBKeyRange.only(bookUrl)))
    const staleRecords = (records as BrowserChapterCacheRecord[])
      .filter((record) => !validChapterUrls.has(record.chapterUrl))
    await Promise.all(staleRecords.map((record) => requestToPromise(store.delete(record.key))))
  }, STORE_NAME)
}

const COVER_SNAPSHOTS_KEY = 'reader_cover_snapshots'
const MAX_SNAPSHOTS_COUNT = 16
const MAX_SINGLE_SNAPSHOT_CHARS = 110 * 1024 // 单张 Base64 长度 <= 110KB (提供安全冗余，自适应压缩后通常在 30~55KB)
const MAX_TOTAL_SNAPSHOTS_CHARS = 850 * 1024 // 快照总长度 <= 850KB (覆盖移动端 4 列书墙首屏 12~16 本)

interface CoverSnapshotRecord {
  key: string
  dataUrl: string
  coverUrl?: string
  updatedAt: number
}

interface MemoryCoverEntry {
  dataUrl: string
  coverUrl?: string
}
const coverMemoryCache = new Map<string, MemoryCoverEntry>()

/** 即时安全维护单个书籍的封面快照（若已在快照池中则更新，未满员可安全追加） */
export function updateCoverSnapshot(key: string, dataUrl: string, coverUrl?: string): void {
  if (!key || !dataUrl || !dataUrl.startsWith('data:') || dataUrl.length > MAX_SINGLE_SNAPSHOT_CHARS) return
  try {
    const raw = localStorage.getItem(COVER_SNAPSHOTS_KEY)
    let list: CoverSnapshotRecord[] = raw ? JSON.parse(raw) : []
    if (!Array.isArray(list)) list = []

    const existingIdx = list.findIndex((item) => item.key === key)
    const record: CoverSnapshotRecord = { key, dataUrl, coverUrl, updatedAt: Date.now() }
    if (existingIdx !== -1) {
      list[existingIdx] = record
      appLog('封面', `快照池即时更新已存在条目: ${key}`)
    } else if (list.length < MAX_SNAPSHOTS_COUNT) {
      // 快照池尚未满员，安全追加至末尾，绝不 unshift 篡改破坏书架前列书籍的排位优先级
      list.push(record)
      appLog('封面', `快照池未满，安全追加新条目: ${key} (当前共 ${list.length}/${MAX_SNAPSHOTS_COUNT} 本)`)
    } else {
      // 快照池已满且该书不属于现有快照，由后续书架完整排序统筹调度，避免乱序挤掉首页书籍
      return
    }

    // 检查总字符数是否超标，超标则从尾部淘汰较旧快照
    let totalChars = list.reduce((sum, item) => sum + (item.dataUrl?.length || 0), 0)
    while (totalChars > MAX_TOTAL_SNAPSHOTS_CHARS && list.length > 1) {
      const removed = list.pop()
      appLog('封面', `快照池容量超限，淘汰末位条目: ${removed?.key}`)
      totalChars = list.reduce((sum, item) => sum + (item.dataUrl?.length || 0), 0)
    }

    localStorage.setItem(COVER_SNAPSHOTS_KEY, JSON.stringify(list))
  } catch (err) {
    appLog('封面', `updateCoverSnapshot 异常: ${(err as Error).message}`, { key })
  }
}

/**
 * 校验缓存中的封面版本是否与当前期望的封面标识匹配（具备宽松容错性与旧版本兼容性）
 */
export function isCoverVersionMatch(cachedVersion?: string, expectedVersion?: string): boolean {
  if (!expectedVersion || !cachedVersion) return true
  if (cachedVersion === expectedVersion) return true

  const trimC = cachedVersion.trim().replace(/\/+$/, '')
  const trimE = expectedVersion.trim().replace(/\/+$/, '')
  if (trimC === trimE) return true

  try {
    const decC = decodeURIComponent(trimC)
    const decE = decodeURIComponent(trimE)
    if (decC === decE) return true
    // 兼容历史老版本写入的代理路径格式 /reader3/cover?path=...
    if (decC.includes('cover?path=')) {
      const match = decC.match(/cover\?path=([^&]+)/)
      if (match && (match[1] === trimE || decodeURIComponent(match[1]) === decE)) {
        return true
      }
    }
  } catch {
    // ignore
  }

  return false
}

/** 从 localStorage 同步预载首屏离线封面快照至内存池（0ms） */
export function loadCoverSnapshots(): void {
  try {
    const raw = localStorage.getItem(COVER_SNAPSHOTS_KEY)
    if (!raw) {
      appLog('封面', '首屏快照池未发现本地记录 (首次启动或已清理)')
      return
    }
    const list = JSON.parse(raw) as CoverSnapshotRecord[]
    if (!Array.isArray(list)) return
    let count = 0
    for (const item of list) {
      if (item.key && item.dataUrl && !coverMemoryCache.has(item.key)) {
        coverMemoryCache.set(item.key, {
          dataUrl: item.dataUrl,
          coverUrl: item.coverUrl,
        })
        count++
      }
    }
    appLog('封面', `首屏快照池预载入内存完成: 成功装载 ${count}/${list.length} 本封面, 总字符数 ${raw.length}`)
  } catch (e) {
    appLog('封面', `loadCoverSnapshots 异常: ${(e as Error).message}`)
  }
}

// 模块载入时立即同步尝试预载一次快照池
try {
  loadCoverSnapshots()
} catch {
  // ignore
}

/** 同步从内存缓存中获取封面 Base64（0ms 零等待） */
export function getCoverMemoryCache(key: string, expectedCoverUrl?: string): string | null {
  if (!key) return null
  const mem = coverMemoryCache.get(key)
  if (!mem) return null
  if (isCoverVersionMatch(mem.coverUrl, expectedCoverUrl)) {
    return mem.dataUrl
  }
  // 版本不匹配，淘汰
  coverMemoryCache.delete(key)
  return null
}

/**
 * 将书架前 16 本书的有效离线封面安全持久化到 localStorage 快照池中（覆盖 4 列书墙首屏）。
 * 具备单张 110KB、总包 850KB 硬限制及 QuotaExceededError 异常隔离。
 */
export async function saveCoverSnapshots(
  books: Array<{ bookUrl: string; name?: string; customCoverUrl?: string; coverUrl?: string }>,
): Promise<void> {
  if (!Array.isArray(books) || books.length === 0) {
    try {
      localStorage.removeItem(COVER_SNAPSHOTS_KEY)
      appLog('封面', '书架为空，已清空首屏快照池')
    } catch {
      // ignore
    }
    return
  }
  const targetBooks = books.slice(0, MAX_SNAPSHOTS_COUNT)
  const snapshots: CoverSnapshotRecord[] = []
  let totalChars = 0
  const savedNames: string[] = []

  for (const b of targetBooks) {
    const key = b.bookUrl
    if (!key) continue
    const expected = b.customCoverUrl || b.coverUrl
    // 优先取内存，内存没有尝试查一次 IndexedDB
    let dataUrl: string | null = getCoverMemoryCache(key, expected)
    if (!dataUrl) {
      dataUrl = await getCoverCache(key, expected)
    }
    if (!dataUrl || !dataUrl.startsWith('data:')) continue

    // 历史超标大图后台静默自愈：若已缓存的 Base64 字符数偏大（> 65KB），异步自动轻量重压并回写
    if (dataUrl.length > 65 * 1024) {
      const origChars = dataUrl.length
      const bookKey = key
      const expectedVer = expected
      const bookName = b.name || key
      void compressImageToThumbnail(dataUrl).then(async (comp) => {
        if (comp?.dataUrl && comp.dataUrl.length < origChars) {
          appLog('封面', `历史大图后台轻量自愈压缩成功 (${(origChars / 1024).toFixed(1)}KB -> ${(comp.dataUrl.length / 1024).toFixed(1)}KB): 《${bookName}》`)
          await saveCoverCache(bookKey, comp.dataUrl, expectedVer)
        }
      }).catch(() => { })
    }

    // 单张容量硬防线：超过单张限制放弃加入快照
    if (dataUrl.length > MAX_SINGLE_SNAPSHOT_CHARS) {
      appLog('封面', `快照单张超限放弃收录 (${(dataUrl.length / 1024).toFixed(1)}KB > ${MAX_SINGLE_SNAPSHOT_CHARS / 1024}KB): 《${b.name || key}》`)
      continue
    }
    // 总容量硬防线：超过总容量停止追加后续书籍
    if (totalChars + dataUrl.length > MAX_TOTAL_SNAPSHOTS_CHARS) {
      appLog('封面', `快照总包容量达到上限 (${(totalChars / 1024).toFixed(1)}KB)，停止收录后续书籍`)
      break
    }

    totalChars += dataUrl.length
    snapshots.push({
      key,
      dataUrl,
      coverUrl: expected,
      updatedAt: Date.now(),
    })
    savedNames.push(b.name || key)
  }

  try {
    if (snapshots.length > 0) {
      localStorage.setItem(COVER_SNAPSHOTS_KEY, JSON.stringify(snapshots))
      appLog('封面', `已成功持久化首屏快照池: 收录 ${snapshots.length} 本书 [${savedNames.join(', ')}], 总大小: ${(totalChars / 1024).toFixed(1)}KB`)
    } else {
      localStorage.removeItem(COVER_SNAPSHOTS_KEY)
      appLog('封面', '首屏前列书籍暂无有效 Base64 离线缓存，快照池暂空')
    }
  } catch (err) {
    // 异常安全自愈隔离：如果触发任何 Quota 异常，清空并移除快照，绝不破坏书架与设置
    appLog('封面', `saveCoverSnapshots 容量超限或写入失败，安全自愈清理: ${(err as Error).message}`)
    try {
      localStorage.removeItem(COVER_SNAPSHOTS_KEY)
    } catch {
      // ignore
    }
  }
}

/**
 * 在单个 IndexedDB 只读事务中批量预热全量书籍的封面至内存。
 * 将 30 个并发事务减少为 1 个快速事务（约 10~20ms）。
 */
export async function preloadCoversCache(
  items: Array<{ key: string; expectedCoverUrl?: string }>,
): Promise<void> {
  if (!Array.isArray(items) || items.length === 0) return
  // 过滤掉内存中已命中有效版本的条目，无待查项直接返回
  const pendingItems = items.filter(({ key, expectedCoverUrl }) => {
    if (!key) return false
    if (coverMemoryCache.has(key)) {
      const mem = coverMemoryCache.get(key)!
      if (isCoverVersionMatch(mem.coverUrl, expectedCoverUrl)) {
        return false
      }
      coverMemoryCache.delete(key)
    }
    return true
  })
  if (pendingItems.length === 0) return

  try {
    let hitCount = 0
    await withStore(
      'readonly',
      async (store) => {
        const promises = pendingItems.map(async ({ key, expectedCoverUrl }) => {
          try {
            const record = await requestToPromise<BrowserCoverCacheRecord | undefined>(store.get(key))
            if (record?.dataUrl) {
              if (!isCoverVersionMatch(record.coverUrl, expectedCoverUrl)) {
                coverMemoryCache.delete(key)
                return
              }
              coverMemoryCache.set(key, { dataUrl: record.dataUrl, coverUrl: record.coverUrl })
              hitCount++
            }
          } catch {
            // ignore
          }
        })
        await Promise.all(promises)
      },
      COVER_CACHE_STORE,
    )
    if (hitCount > 0) {
      appLog('封面', `批量单事务预热完成: 查询 ${pendingItems.length} 本，从 IndexedDB 成功装载 ${hitCount} 本封面到内存`)
    }
  } catch (err) {
    appLog('封面', `preloadCoversCache 异常: ${(err as Error).message}`)
  }
}

/**
 * 从 IndexedDB 或内存缓存中读取离线封面 Base64 Data URL。
 * @param key 书籍标识 (bookUrl)
 * @param expectedCoverUrl 期望匹配的当前封面标识/版本。若传入且与本地缓存不一致，判定缓存失效并淘汰旧图。
 */
export async function getCoverCache(key: string, expectedCoverUrl?: string): Promise<string | null> {
  if (!key) return null
  if (coverMemoryCache.has(key)) {
    const mem = coverMemoryCache.get(key)!
    if (isCoverVersionMatch(mem.coverUrl, expectedCoverUrl)) {
      return mem.dataUrl
    }
    // 内存版本不匹配，淘汰
    coverMemoryCache.delete(key)
  }
  try {
    const record = await withStore<BrowserCoverCacheRecord | undefined>(
      'readonly',
      (store) => requestToPromise(store.get(key)),
      COVER_CACHE_STORE,
    )
    if (record?.dataUrl) {
      // 若提供了期望封面版本，且本地记录已过时，淘汰本地旧缓存
      if (!isCoverVersionMatch(record.coverUrl, expectedCoverUrl)) {
        coverMemoryCache.delete(key)
        void removeCoverCache(key)
        return null
      }
      coverMemoryCache.set(key, { dataUrl: record.dataUrl, coverUrl: record.coverUrl })
      return record.dataUrl
    }
  } catch {
    // 忽略异常
  }
  return null
}

/** 将封面写入本地 IndexedDB 离线封面库 */
export async function saveCoverCache(key: string, dataUrl: string, coverUrl?: string): Promise<void> {
  if (!key || !dataUrl) return
  coverMemoryCache.set(key, { dataUrl, coverUrl })
  // 即时联动更新首屏快照池
  updateCoverSnapshot(key, dataUrl, coverUrl)
  try {
    const record: BrowserCoverCacheRecord = {
      key,
      coverUrl,
      dataUrl,
      updatedAt: Date.now(),
    }
    await withStore(
      'readwrite',
      (store) => requestToPromise(store.put(record)),
      COVER_CACHE_STORE,
    )
  } catch (err) {
    appLog('封面', `saveCoverCache 写入 IndexedDB 失败: ${(err as Error).message}`, { key })
  }
}

/** 清理指定书籍的离线封面（内存、IndexedDB 与首屏快照池一并同步清理） */
export async function removeCoverCache(key: string): Promise<void> {
  if (!key) return
  coverMemoryCache.delete(key)
  appLog('封面', `清理离线封面缓存: ${key}`)
  try {
    const raw = localStorage.getItem(COVER_SNAPSHOTS_KEY)
    if (raw) {
      const list = JSON.parse(raw) as CoverSnapshotRecord[]
      if (Array.isArray(list)) {
        const filtered = list.filter((item) => item.key !== key)
        if (filtered.length > 0) {
          localStorage.setItem(COVER_SNAPSHOTS_KEY, JSON.stringify(filtered))
        } else {
          localStorage.removeItem(COVER_SNAPSHOTS_KEY)
        }
      }
    }
  } catch {
    // 忽略异常
  }
  try {
    await withStore(
      'readwrite',
      (store) => requestToPromise(store.delete(key)),
      COVER_CACHE_STORE,
    )
  } catch {
    // 忽略异常
  }
}

/**
 * 将远程/代理图片 URL 异步抓取并转为 DataURL 缓存至 IndexedDB。
 * 供后续离线时秒开渲染。
 */
export async function cacheCoverFromUrl(key: string, url: string, coverUrl?: string): Promise<string | null> {
  if (!key || !url || url.startsWith('data:')) return null
  const startTime = Date.now()
  try {
    const res = await fetch(url)
    if (!res.ok) {
      appLog('封面', `下载封面网络响应异常: HTTP ${res.status}`, { key, url })
      return null
    }
    const blob = await res.blob()
    const originalSizeKB = (blob.size / 1024).toFixed(1)

    // 若原图大于 25KB，在客户端进行等比轻量化压缩至标准规格（~25KB），确保 Base64 稳稳进入快照池
    if (blob.size > 25 * 1024) {
      try {
        const comp = await compressImageToThumbnail(blob)
        if (comp?.dataUrl) {
          const compSizeKB = ((comp.dataUrl.length * 0.75) / 1024).toFixed(1)
          await saveCoverCache(key, comp.dataUrl, coverUrl || url)
          appLog('封面', `封面压缩并落盘成功 (${originalSizeKB}KB -> ${compSizeKB}KB, 耗时 ${Date.now() - startTime}ms)`, { key })
          return comp.dataUrl
        }
      } catch (cErr) {
        appLog('封面', `封面轻量压缩失败，降级原生转码: ${(cErr as Error).message}`, { key })
      }
    }

    return await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onloadend = async () => {
        const dataUrl = reader.result as string
        if (dataUrl) {
          await saveCoverCache(key, dataUrl, coverUrl || url)
          appLog('封面', `封面原生转码落盘成功 (${originalSizeKB}KB, 耗时 ${Date.now() - startTime}ms)`, { key })
          resolve(dataUrl)
        } else {
          resolve('')
        }
      }
      reader.onerror = () => {
        appLog('封面', 'FileReader 封面转码错误', { key })
        resolve('')
      }
      reader.readAsDataURL(blob)
    })
  } catch (err) {
    appLog('封面', `cacheCoverFromUrl 异常: ${(err as Error).message}`, { key, url })
    return null
  }
}
