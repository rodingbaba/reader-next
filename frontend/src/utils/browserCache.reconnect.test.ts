import { beforeAll, describe, expect, it, vi, beforeEach } from 'vitest'
import {
  setBrowserCachedChapter,
  getBrowserCachedChapter,
  listBrowserCacheSummary,
  resetDbInstance,
} from './browserCache'
import * as nativeBridge from './nativeBridge'

vi.mock('./nativeBridge', () => ({
  isNativeApp: vi.fn(),
  invokeData: vi.fn(),
  invokeSync: vi.fn(),
}))

vi.mock('./appLogger', () => ({
  appLog: vi.fn(),
}))

describe('browserCache reconnect and oversized protection', () => {
  const store = new Map<string, any>()
  let shouldFailOnceWithClosing = false
  let shouldFailOnceWithUnknownError = false

  beforeAll(() => {
    const createFakeDb = () => ({
      close: () => { },
      transaction: () => {
        if (shouldFailOnceWithClosing) {
          shouldFailOnceWithClosing = false
          const err = new Error("Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.")
          err.name = 'InvalidStateError'
          throw err
        }
        if (shouldFailOnceWithUnknownError) {
          shouldFailOnceWithUnknownError = false
          const err = new Error("UnknownError: Connection to Indexed Database server lost. The operation will be aborted.")
          err.name = 'UnknownError'
          throw err
        }
        const tx: any = {
          objectStore: () => ({
            get: (key: string) => {
              const req: any = { result: store.get(key) }
              queueMicrotask(() => {
                req.onsuccess?.({ target: req })
              })
              return req
            },
            put: (val: any) => {
              store.set(val.key, val)
              const req: any = { result: val.key }
              queueMicrotask(() => {
                req.onsuccess?.({ target: req })
              })
              return req
            },
            index: () => ({
              openKeyCursor: () => {
                const entries = Array.from(store.values())
                let idx = 0
                const req: any = {}
                const triggerNext = () => {
                  if (idx < entries.length) {
                    const entry = entries[idx++]
                    req.result = {
                      key: entry.bookUrl,
                      continue: () => {
                        queueMicrotask(triggerNext)
                      },
                    }
                  } else {
                    req.result = null
                  }
                  req.onsuccess?.({ target: req })
                }
                queueMicrotask(triggerNext)
                return req
              },
            }),
          }),
        }
        setTimeout(() => {
          tx.oncomplete?.()
        }, 30)
        return tx
      },
    })

    ;(globalThis as any).indexedDB = {
      open: () => {
        const req: any = { result: createFakeDb() }
        setTimeout(() => req.onsuccess?.(), 0)
        return req
      },
    }
  })

  beforeEach(() => {
    vi.clearAllMocks()
    resetDbInstance()
    shouldFailOnceWithClosing = false
    shouldFailOnceWithUnknownError = false
  })

  it('skips invokeData saveCache when chapter content exceeds 250KB', async () => {
    vi.mocked(nativeBridge.isNativeApp).mockReturnValue(true)
    vi.mocked(nativeBridge.invokeData).mockResolvedValue(null)

    // 构造 > 250KB 的大章节
    const hugeContent = 'A'.repeat(260 * 1024)
    await setBrowserCachedChapter({
      bookUrl: 'test-huge-book',
      chapterUrl: 'test-huge-chapter',
      chapterTitle: '巨型章节',
      content: hugeContent,
    })

    // Native Bridge IPC 应当被安全跳过
    expect(nativeBridge.invokeData).not.toHaveBeenCalledWith('saveCache', expect.anything())

    // 但 IndexedDB 本地落盘成功
    const readBack = await getBrowserCachedChapter('test-huge-book', 'test-huge-chapter')
    expect(readBack).toBe(hugeContent)
  })

  it('calls invokeData saveCache when chapter content is under 250KB', async () => {
    vi.mocked(nativeBridge.isNativeApp).mockReturnValue(true)
    vi.mocked(nativeBridge.invokeData).mockResolvedValue(null)

    const normalContent = '正常大小的小说章节内容'
    await setBrowserCachedChapter({
      bookUrl: 'test-normal-book',
      chapterUrl: 'test-normal-chapter',
      chapterTitle: '正常章节',
      content: normalContent,
    })

    expect(nativeBridge.invokeData).toHaveBeenCalledWith('saveCache', expect.objectContaining({
      bookUrl: 'test-normal-book',
      chapterUrl: 'test-normal-chapter',
      content: normalContent,
    }))
  })

  it('automatically reconnects and retries transaction when connection is closing', async () => {
    await setBrowserCachedChapter({
      bookUrl: 'test-reconnect-book',
      chapterUrl: 'test-reconnect-ch1',
      content: '重连测试正文',
    })

    shouldFailOnceWithClosing = true

    const result = await getBrowserCachedChapter('test-reconnect-book', 'test-reconnect-ch1')
    expect(result).toBe('重连测试正文')
    expect(shouldFailOnceWithClosing).toBe(false)
  })

  it('automatically recovers from UnknownError: Connection to Indexed Database server lost', async () => {
    await setBrowserCachedChapter({
      bookUrl: 'test-server-lost-book',
      chapterUrl: 'test-server-lost-ch1',
      content: '服务脱机重连正文',
    })

    // 模拟 WebKit 重启后 StorageProcess 抛出 UnknownError
    shouldFailOnceWithUnknownError = true

    const result = await getBrowserCachedChapter('test-server-lost-book', 'test-server-lost-ch1')
    expect(result).toBe('服务脱机重连正文')
    expect(shouldFailOnceWithUnknownError).toBe(false)
  })

  it('computes summary using openKeyCursor without loading chapter content', async () => {
    // 写入两本书的若干章节
    await setBrowserCachedChapter({
      bookUrl: 'book-a',
      chapterUrl: 'ch-1',
      content: 'book-a content 1',
    })
    await setBrowserCachedChapter({
      bookUrl: 'book-a',
      chapterUrl: 'ch-2',
      content: 'book-a content 2',
    })
    await setBrowserCachedChapter({
      bookUrl: 'book-b',
      chapterUrl: 'ch-1',
      content: 'book-b content 1',
    })

    const summaries = await listBrowserCacheSummary()
    const summaryMap = new Map(summaries.map((s) => [s.bookUrl, s.cachedChapterCount]))

    expect(summaryMap.get('book-a')).toBeGreaterThanOrEqual(2)
    expect(summaryMap.get('book-b')).toBeGreaterThanOrEqual(1)
  })
})
