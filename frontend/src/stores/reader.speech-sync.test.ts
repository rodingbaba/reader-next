import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const getSpeechConfigMock = vi.fn()
const saveSpeechConfigMock = vi.fn()

vi.mock('../api/speechConfig', () => ({
  getSpeechConfig: (...args: any[]) => getSpeechConfigMock(...args),
  saveSpeechConfig: (...args: any[]) => saveSpeechConfigMock(...args),
}))

import { useReaderStore } from './reader'

describe('reader speechConfig cloud sync protection', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    setActivePinia(createPinia())
    getSpeechConfigMock.mockReset()
    saveSpeechConfigMock.mockReset()
    saveSpeechConfigMock.mockResolvedValue(undefined)
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [{ name: 'Tingting', lang: 'zh-CN' }],
        cancel: vi.fn(),
        speak: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
      },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not overwrite remote HTTP TTS when fetchVoices auto-selects a default voice', async () => {
    const store = useReaderStore()
    store.fetchVoices()
    vi.advanceTimersByTime(1500)

    expect(saveSpeechConfigMock).not.toHaveBeenCalled()

    getSpeechConfigMock.mockResolvedValue({
      provider: 'http',
      httpTtsEngines: [
        {
          id: 'edge-1',
          name: 'Edge TTS',
          url: 'https://tts.example.com/speak',
          method: 'POST',
          headers: {},
          body: '{"text":"{{speakText}}"}',
          contentType: 'application/json',
        },
      ],
      httpTtsActiveId: 'edge-1',
    })

    await store.initSpeechConfig()

    expect(store.speechConfig.provider).toBe('http')
    expect(store.speechConfig.httpTtsEngines).toHaveLength(1)
    expect(store.speechConfig.httpTtsActiveId).toBe('edge-1')
    expect(saveSpeechConfigMock).not.toHaveBeenCalled()
  })

  it('does not push empty default speechConfig when server returns null', async () => {
    getSpeechConfigMock.mockResolvedValue(null)
    const store = useReaderStore()

    await store.initSpeechConfig()
    vi.advanceTimersByTime(1500)

    expect(saveSpeechConfigMock).not.toHaveBeenCalled()
  })

  it('preserves local HTTP TTS engines if server has none and merges them up', async () => {
    localStorage.setItem('reader-speechConfig', JSON.stringify({
      provider: 'http',
      httpTtsEngines: [{ id: 'local-1', name: 'Local HTTP', url: 'https://local.tts' }],
      httpTtsActiveId: 'local-1',
    }))
    getSpeechConfigMock.mockResolvedValue({
      provider: 'system',
      voiceName: 'Tingting',
      httpTtsEngines: [],
      httpTtsActiveId: '',
    })

    const store = useReaderStore()
    await store.initSpeechConfig()

    expect(store.speechConfig.httpTtsEngines).toHaveLength(1)
    expect(store.speechConfig.httpTtsEngines[0].id).toBe('local-1')
    expect(saveSpeechConfigMock).toHaveBeenCalledTimes(1)
  })
})
