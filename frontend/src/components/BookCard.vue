<template>
  <!-- Minimal text-only compact row -->
  <div
    v-if="!isSearch && effectiveLayout === 'minimal'"
    class="book-card layout-minimal"
    :class="{ 'edit-mode': editMode, 'selected': selected, 'dragging': dragging }"
    @click="handleCardClick"
  >
    <div v-if="editMode" class="minimal-check" @click.stop="$emit('select', book)">
      <div class="checkbox" :class="{ checked: selected }">
        <svg v-if="selected" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </div>
    </div>

    <div class="minimal-main">
      <div class="minimal-top">
        <div class="minimal-title-wrap">
          <h3 class="minimal-name">{{ book.name }}</h3>
          <span class="minimal-author">{{ book.author || '未知作者' }}</span>
        </div>
        <div class="minimal-right">
          <span v-if="progressLabel" class="minimal-progress-tag">{{ progressLabel }}</span>
          <span
            v-if="showUnreadBadge"
            class="minimal-unread-badge"
          >
            {{ unreadCount > 99 ? '99+' : unreadCount }}
          </span>
          <button
            v-if="showAiEntry"
            type="button"
            class="minimal-ai-btn"
            @click.stop="$emit('ai', book)"
          >
            AI
          </button>
          <button
            v-if="!editMode"
            type="button"
            class="minimal-info-btn"
            title="书籍详情"
            aria-label="书籍详情"
            @click.stop="$emit('info', book)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="6" cy="12" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="18" cy="12" r="1.5" fill="currentColor" stroke="none" />
            </svg>
          </button>
        </div>
      </div>
      <p class="minimal-sub">{{ minimalSubText }}</p>
    </div>
  </div>

  <!-- Grid-3 / Grid-4 Cover Wall -->
  <div
    v-else-if="!isSearch && (effectiveLayout === 'grid-3' || effectiveLayout === 'grid-4')"
    class="book-card"
    :class="[`layout-${effectiveLayout}`, { 'edit-mode': editMode, 'selected': selected, 'dragging': dragging }]"
    @click="handleCardClick"
  >
    <div class="card-cover grid-cover-box" @click.stop="handleGridCoverClick">
      <button
        v-if="showDeleteAction && !editMode"
        class="card-delete-btn"
        title="删除最近阅读"
        @click.stop="$emit('delete', book)"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
      <img
        v-if="coverSrc"
        :src="coverSrc"
        :alt="book.name"
        class="cover-img"
        loading="lazy"
        @load="onCoverLoad"
        @error="handleCoverError"
      />
      <div v-else class="cover-placeholder">
        <span class="cover-title">{{ book.name }}</span>
        <span v-if="effectiveLayout === 'grid-3'" class="cover-author">{{ book.author }}</span>
      </div>

      <!-- Unread badge -->
      <div v-if="showUnreadBadge" class="unread-badge" :class="{ compact: effectiveLayout === 'grid-4' }">
        {{ unreadCount > 99 ? '99+' : unreadCount }}
      </div>

      <!-- Grid-3 bottom progress pill -->
      <div v-if="effectiveLayout === 'grid-3' && progressLabel && !editMode" class="cover-progress-pill">
        {{ progressLabel }}
      </div>

      <!-- Grid detail trigger -->
      <button
        v-if="!editMode"
        type="button"
        class="cover-more-btn"
        :class="{ compact: effectiveLayout === 'grid-4' }"
        title="书籍详情"
        aria-label="书籍详情"
        @click.stop="$emit('info', book)"
      >
        <svg viewBox="0 0 24 24" fill="currentColor">
          <circle cx="6" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="18" cy="12" r="2" />
        </svg>
      </button>

      <!-- Selection overlay -->
      <div v-if="editMode" class="selection-overlay">
        <div class="checkbox" :class="{ checked: selected }">
          <svg v-if="selected" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
      </div>
    </div>

    <div class="grid-card-info">
      <h3 class="grid-book-name">{{ book.name }}</h3>
      <div v-if="effectiveLayout === 'grid-3'" class="grid-book-meta">
        <span class="grid-book-author">{{ book.author || '未知作者' }}</span>
        <button
          v-if="showAiEntry"
          type="button"
          class="grid-ai-chip"
          @click.stop="$emit('ai', book)"
        >
          AI
        </button>
      </div>
    </div>
  </div>

  <!-- Default / Refined List Card (also used for search results) -->
  <div
    v-else
    class="book-card"
    :class="{
      'layout-list': !isSearch,
      'is-search-card': isSearch,
      'edit-mode': editMode,
      'selected': selected,
      'dragging': dragging,
    }"
    @click="handleCardClick"
  >
    <!-- Cover -->
    <div class="card-cover" @click.stop="handleCoverClick">
      <button
        v-if="showDeleteAction && !editMode"
        class="card-delete-btn"
        title="删除最近阅读"
        @click.stop="$emit('delete', book)"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
      <img
        v-if="coverSrc"
        :src="coverSrc"
        :alt="book.name"
        class="cover-img"
        loading="lazy"
        @load="onCoverLoad"
        @error="handleCoverError"
      />
      <div v-else class="cover-placeholder">
        <span class="cover-title">{{ book.name }}</span>
        <span class="cover-author">{{ book.author }}</span>
      </div>

      <!-- Unread badge -->
      <div v-if="showUnreadBadge" class="unread-badge">
        {{ unreadCount > 99 ? '99+' : unreadCount }}
      </div>

      <!-- Selection overlay -->
      <div v-if="editMode" class="selection-overlay">
        <div class="checkbox" :class="{ checked: selected }">
          <svg v-if="selected" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
      </div>
    </div>

    <!-- Info -->
    <div class="card-info">
      <div class="card-topline">
        <div class="title-block">
          <h3 class="book-name">{{ book.name }}</h3>
          <div class="book-meta">
            <span class="book-author">{{ book.author || '未知作者' }}</span>
            <span v-if="asBook.totalChapterNum" class="meta-dot">·</span>
            <span v-if="asBook.totalChapterNum" class="book-chapters">共{{ asBook.totalChapterNum }}章</span>
            <template v-if="!isSearch && progressLabel">
              <span class="meta-dot">·</span>
              <span class="book-progress-pct">{{ progressLabel }}</span>
            </template>
          </div>
        </div>
        <button
          v-if="showAiEntry"
          class="ai-entry-btn"
          @click.stop="$emit('ai', book)"
        >
          AI资料
        </button>
      </div>

      <div v-if="isSearch && (sourceName || sourceGroup)" class="book-source-row">
        <span v-if="sourceName" class="source-chip source-name">{{ sourceName }}</span>
        <span v-if="sourceGroup" class="source-chip source-group">{{ sourceGroup }}</span>
      </div>

      <div class="chapter-lines">
        <p v-if="asBook.durChapterTitle && !isSearch" class="book-progress">
          已读：{{ asBook.durChapterTitle }}
        </p>
        <p v-if="latestChapterText" class="book-latest">
          最新：{{ latestChapterText }}
        </p>
      </div>

      <div v-if="isSearch" class="card-footer">
        <!-- Search mode: add to shelf -->
        <button
          class="add-shelf-btn"
          @click.stop="$emit('addToShelf', book)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
            <path d="M12 5v14M5 12h14" />
          </svg>
          加入书架
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch } from 'vue'
import { getCoverUrl } from '../api/bookshelf'
import { getCoverCache, cacheCoverFromUrl, getCoverMemoryCache } from '../utils/browserCache'
import { appLog } from '../utils/appLogger'
import type { Book, SearchBook } from '../types'
import type { ShelfLayout } from './bookshelf/ShelfLayoutMenu.vue'
import { useAppStore } from '../stores/app'
const appStore = useAppStore()

const props = defineProps<{
  book: Book | SearchBook
  layout?: ShelfLayout
  editMode?: boolean
  selected?: boolean
  isSearch?: boolean
  dragging?: boolean
  showDeleteAction?: boolean
}>()

const effectiveLayout = computed<ShelfLayout>(() => (props.isSearch ? 'list' : props.layout || 'list'))

const emit = defineEmits<{
  click: [book: Book | SearchBook]
  info: [book: Book | SearchBook]
  delete: [book: Book | SearchBook]
  ai: [book: Book | SearchBook]
  addToShelf: [book: Book | SearchBook]
  select: [book: Book | SearchBook]
}>()

function handleCardClick() {
  if (props.editMode) {
    emit('select', props.book)
    return
  }
  emit('click', props.book)
}

function handleCoverClick() {
  if (props.editMode) {
    emit('select', props.book)
    return
  }
  if (props.isSearch) {
    emit('click', props.book)
  } else {
    emit('info', props.book)
  }
}

function handleGridCoverClick() {
  if (props.editMode) {
    emit('select', props.book)
    return
  }
  emit('click', props.book)
}

function getTargetCoverVersion(): string {
  return (props.book as Book).customCoverUrl || props.book.coverUrl || ''
}

function getInitialCoverSrc(): string {
  const url = getTargetCoverVersion()
  if (!url) return ''
  // 1. 若内存缓存（由前 8 本书快照池或单事务预热载入）命中，0ms 同步直出 Base64
  const mem = getCoverMemoryCache(props.book.bookUrl, url)
  if (mem) {
    appLog('封面', `《${props.book.name}》首帧命中内存快照 (Base64 0ms 秒显)`, { bookUrl: props.book.bookUrl })
    return mem
  }
  // 2. 否则首帧同步给出远程代理 URL，使 <img> 立即挂载并利用原生图片缓存秒显
  const serverUrl = getCoverUrl(url)
  appLog('封面', `《${props.book.name}》首帧未命中快照，使用远程/代理 URL 挂载`, { bookUrl: props.book.bookUrl, serverUrl })
  return serverUrl
}

const coverFailed = ref(false)
const cachedCoverSrc = ref(getInitialCoverSrc())
// 记录当前生效展示的封面版本指纹，锁死无意义重复渲染
let activeCoverVersion = getTargetCoverVersion()

async function resolveCover(force = false) {
  const url = getTargetCoverVersion()
  if (!url) {
    if (cachedCoverSrc.value !== '') cachedCoverSrc.value = ''
    activeCoverVersion = ''
    return
  }

  // 核心视觉防闪锁：若当前已是 Base64 离线图且版本指纹一致，绝对保持静止，禁止二次重复赋值
  if (!force && cachedCoverSrc.value && cachedCoverSrc.value.startsWith('data:') && activeCoverVersion === url && !coverFailed.value) {
    return
  }

  // 1. 优先内存直取
  const mem = getCoverMemoryCache(props.book.bookUrl, url)
  if (mem) {
    if (cachedCoverSrc.value !== mem) {
      cachedCoverSrc.value = mem
    }
    activeCoverVersion = url
    coverFailed.value = false
    return
  }

  // 2. 读取本地 IndexedDB 离线封面池，校验当前封面版本
  const localCover = await getCoverCache(props.book.bookUrl, url)
  if (localCover) {
    if (cachedCoverSrc.value !== localCover) {
      cachedCoverSrc.value = localCover
    }
    activeCoverVersion = url
    coverFailed.value = false
    return
  }

  // 3. 回退为服务端网络请求，并记录当前版本
  const serverUrl = getCoverUrl(url)
  if (cachedCoverSrc.value !== serverUrl) {
    cachedCoverSrc.value = serverUrl
  }
  activeCoverVersion = url
}

function handleCoverError() {
  const url = getTargetCoverVersion()
  appLog('封面', `《${props.book.name}》图片加载失败，尝试从 IndexedDB 兜底`, { bookUrl: props.book.bookUrl })
  if (url && cachedCoverSrc.value && !cachedCoverSrc.value.startsWith('data:')) {
    getCoverCache(props.book.bookUrl, url).then((local) => {
      if (local) {
        appLog('封面', `《${props.book.name}》IndexedDB 兜底成功，恢复离线封面`, { bookUrl: props.book.bookUrl })
        cachedCoverSrc.value = local
        coverFailed.value = false
        activeCoverVersion = url
      } else {
        appLog('封面', `《${props.book.name}》IndexedDB 亦无离线数据，显示占位符`, { bookUrl: props.book.bookUrl })
        coverFailed.value = true
      }
    })
  } else {
    coverFailed.value = true
  }
}

// 监听全局封面更新广播
function handleCoverUpdated(e: Event) {
  const customEvent = e as CustomEvent<{ bookUrl?: string; coverUrl?: string }>
  if (customEvent.detail?.bookUrl === props.book.bookUrl) {
    void resolveCover(true)
  }
}

onMounted(() => {
  window.addEventListener('reader-cover-updated', handleCoverUpdated)
  // 【绝对静止防闪原则】：挂载后严禁异步读取 IndexedDB 强行将正在显示的 HTTP URL 换成 Base64！
  // 首帧定乾坤，避免任何挂载后换源引发的 WebKit 图像二次重新解码重绘闪烁。
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('reader-cover-updated', handleCoverUpdated)
  }
})

// 精准监听版本指纹变化，消除数组引用引起的每次父级浅更新误触发
watch(
  () => [getTargetCoverVersion(), props.book.bookUrl] as const,
  ([newVersion, newBookUrl], oldVal) => {
    const oldVersion = oldVal ? oldVal[0] : undefined
    const oldBookUrl = oldVal ? oldVal[1] : undefined
    if (newBookUrl !== oldBookUrl || newVersion !== oldVersion) {
      void resolveCover(true)
    }
  },
)

function onCoverLoad() {
  coverFailed.value = false
  const isData = cachedCoverSrc.value.startsWith('data:')
  appLog('封面', `《${props.book.name}》图片渲染完成 (${isData ? '内存 Base64 快照' : 'HTTP/缓存 URL'})`)
  // 核心视觉防闪：图片既然已经通过 URL 成功在屏幕上渲染，后台静默写入本地缓存与快照池即可，
  // 严禁将当前已渲染的 cachedCoverSrc.value 替换为 dataUrl，彻底消除二次重绘闪烁！
  const url = (props.book as Book).customCoverUrl || props.book.coverUrl
  if (url && cachedCoverSrc.value && !isData) {
    void cacheCoverFromUrl(props.book.bookUrl, cachedCoverSrc.value, url)
  }
}

const asBook = computed(() => props.book as Book)
const asSearchBook = computed(() => props.book as SearchBook)

const coverSrc = computed(() => {
  if (coverFailed.value) return ''
  return cachedCoverSrc.value
})

const unreadCount = computed(() => {
  const b = props.book as Book
  if (!b.totalChapterNum || b.durChapterIndex === undefined) return 0
  return Math.max(0, b.totalChapterNum - 1 - b.durChapterIndex)
})

const showUnreadBadge = computed(() => {
  return appStore.enabledUnreadBadgeBooks.includes(props.book.bookUrl) && unreadCount.value > 0 && !props.editMode
})

const progressPercent = computed<number | null>(() => {
  const b = props.book as Book
  if (!b.totalChapterNum || b.totalChapterNum <= 0 || b.durChapterIndex === undefined) return null
  return Math.min(100, Math.max(0, Math.round(((b.durChapterIndex + 1) / b.totalChapterNum) * 100)))
})

const progressLabel = computed(() => {
  if (progressPercent.value === null) return ''
  const b = props.book as Book
  if (b.totalChapterNum && b.durChapterIndex !== undefined && b.durChapterIndex >= b.totalChapterNum - 1) {
    return '已读完'
  }
  return `${progressPercent.value}%`
})

const minimalSubText = computed(() => {
  const parts: string[] = []
  if (asBook.value.durChapterTitle) {
    parts.push(`读至 ${asBook.value.durChapterTitle}`)
  }
  if (latestChapterText.value) {
    parts.push(`最新 ${latestChapterText.value}`)
  }
  return parts.join(' · ') || '点击开始阅读'
})

const latestChapterText = computed(() => {
  if (props.isSearch) {
    return asSearchBook.value.lastChapter || asBook.value.latestChapterTitle || ''
  }
  return asBook.value.latestChapterTitle || ''
})
const sourceName = computed(() => {
  if (!props.isSearch) return ''
  return asSearchBook.value.originName || props.book.origin || ''
})
const sourceGroup = computed(() => {
  if (!props.isSearch) return ''
  return asSearchBook.value.originGroup || ''
})
const showAiEntry = computed(() => {
  if (props.isSearch || props.editMode) return false
  const currentBook = props.book as Book
  return currentBook.recentKind !== 'rss' && appStore.enabledAiPanelBooks.includes(currentBook.bookUrl)
})
</script>

<style scoped>
.book-card {
  display: grid;
  grid-template-columns: 86px minmax(0, 1fr);
  align-items: center;
  gap: 15px;
  height: 100%;
  min-height: 148px;
  padding: 13px 14px;
  border-radius: 8px;
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-elevated);
  cursor: pointer;
  transition:
    background var(--duration-normal) var(--ease-out),
    border-color var(--duration-normal) var(--ease-out),
    box-shadow var(--duration-normal) var(--ease-out),
    transform var(--duration-normal) var(--ease-out);
  position: relative;
  overflow: hidden;
}

.book-card::before {
  content: "";
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 0 0, rgba(201, 127, 58, 0.08), transparent 34%),
    linear-gradient(90deg, rgba(201, 127, 58, 0.035), transparent 42%);
  opacity: 0;
  transition: opacity var(--duration-normal) var(--ease-out);
  pointer-events: none;
}

.book-card:hover {
  border-color: var(--color-primary-border);
  box-shadow:
    0 12px 26px rgba(39, 32, 22, 0.09),
    0 1px 7px rgba(39, 32, 22, 0.04);
  transform: translateY(-1px);
}

.book-card:hover::before {
  opacity: 1;
}

.book-card:active {
  transform: translateY(0);
}

.card-cover {
  width: 86px;
  height: 118px;
  flex-shrink: 0;
  border-radius: 6px;
  overflow: hidden;
  position: relative;
  background: var(--color-bg-sunken);
  box-shadow:
    0 10px 18px rgba(48, 35, 20, 0.16),
    0 0 0 1px rgba(0, 0, 0, 0.04);
}

.card-cover::after {
  content: "";
  position: absolute;
  inset: 0 auto 0 0;
  width: 13px;
  background: linear-gradient(90deg, rgba(0, 0, 0, 0.16), transparent);
  pointer-events: none;
}

.cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-2);
  background:
    linear-gradient(160deg, rgba(212, 129, 42, 0.12), rgba(70, 134, 121, 0.08)),
    var(--color-bg-sunken);
  text-align: center;
  gap: var(--space-1);
}

.cover-title {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-primary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: var(--leading-tight);
}

.cover-author {
  font-size: 10px;
  color: var(--color-text-tertiary);
}

.unread-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  background: linear-gradient(135deg, var(--color-primary), var(--color-primary-dark));
  color: white;
  font-size: 10px;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: var(--radius-full);
  min-width: 18px;
  text-align: center;
  line-height: 15px;
  box-shadow: 0 6px 14px rgba(201, 127, 58, 0.28);
  z-index: 1;
}

.card-delete-btn {
  position: absolute;
  top: var(--space-1);
  left: var(--space-1);
  z-index: 2;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(12, 14, 18, 0.58);
  color: white;
  backdrop-filter: blur(8px);
  transition: transform var(--duration-fast), background var(--duration-fast);
}

.card-delete-btn:hover {
  background: rgba(185, 44, 44, 0.9);
  transform: scale(1.06);
}

.card-delete-btn svg {
  width: 14px;
  height: 14px;
}

.selection-overlay {
  position: absolute;
  inset: 0;
  background: rgba(var(--color-primary-rgb), 0.1);
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: var(--space-1);
  opacity: 1;
}

.checkbox {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-full);
  border: 2px solid white;
  background: rgba(0, 0, 0, 0.2);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--duration-fast);
}

.checkbox.checked {
  background: var(--color-primary);
  border-color: var(--color-primary);
}

.checkbox svg {
  width: 14px;
  height: 14px;
  color: white;
}

.book-card.selected {
  border-color: var(--color-primary);
  background: rgba(var(--color-primary-rgb), 0.05);
}

.book-card.dragging {
  opacity: 0.55;
  transform: scale(0.98);
  box-shadow: none;
}

.edit-btn {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--duration-fast);
}

.edit-btn svg {
  width: 18px;
  height: 18px;
}

.edit-btn.delete {
  background: var(--color-danger);
  color: white;
}

.edit-btn.delete:hover {
  background: #ff4d4f;
  transform: scale(1.1);
}

.card-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  align-self: stretch;
  padding: 2px 0;
  position: relative;
  z-index: 1;
}

.card-topline {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}

.title-block {
  min-width: 0;
  flex: 1;
}

.card-footer {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
  min-height: 25px;
}

.book-name {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: var(--color-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: var(--leading-tight);
}

.book-meta {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-height: 18px;
  font-size: 12px;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  margin-top: 4px;
}

.book-author {
  font-size: var(--text-xs);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meta-dot {
  font-size: 10px;
}

.book-progress,
.book-latest {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: var(--leading-normal);
}

.book-latest {
  color: var(--color-text-tertiary);
}

.chapter-lines {
  display: grid;
  gap: 3px;
  min-height: 35px;
}

.book-source-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 24px;
}

.source-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.source-name {
  background: rgba(201, 127, 58, 0.12);
  color: var(--color-primary);
}

.source-group {
  background: rgba(0, 0, 0, 0.05);
  color: var(--color-text-secondary);
}

.book-cache-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  flex: 1 1 auto;
}

.cache-chip {
  display: inline-flex;
  align-items: center;
  min-height: 25px;
  padding: 0 10px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.04);
  color: var(--color-text-secondary);
  font-size: 11.5px;
  line-height: 1;
  white-space: nowrap;
}

.cache-chip.primary {
  background: rgba(201, 127, 58, 0.13);
  color: var(--color-primary);
}

.ai-entry-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex: 0 0 auto;
  min-height: 28px;
  padding: 0 10px;
  margin-left: auto;
  background: rgba(212, 129, 42, 0.075);
  color: var(--color-primary);
  border: 1px solid rgba(212, 129, 42, 0.24);
  border-radius: 7px;
  font-size: 12px;
  font-weight: 800;
  transition: all var(--duration-fast);
  white-space: nowrap;
}

.ai-entry-btn:hover {
  background: rgba(201, 127, 58, 0.16);
  border-color: rgba(201, 127, 58, 0.42);
  transform: translateY(-1px);
}

.add-shelf-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex: 0 0 auto;
  min-height: 30px;
  padding: 0 12px;
  background: var(--color-primary);
  color: white;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  transition: all var(--duration-fast);
  align-self: flex-start;
}

.add-shelf-btn:hover {
  background: var(--color-primary-dark);
  transform: scale(1.02);
}

.add-shelf-btn:active {
  transform: scale(0.98);
}

.book-progress-pct {
  color: var(--color-primary);
  font-weight: 600;
  flex-shrink: 0;
}

/* ─── Grid-3 / Grid-4 Cover Wall ─── */
.book-card.layout-grid-3,
.book-card.layout-grid-4 {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 7px;
  min-height: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  overflow: visible;
}

.book-card.layout-grid-3::before,
.book-card.layout-grid-4::before {
  display: none;
}

.book-card.layout-grid-3:hover,
.book-card.layout-grid-4:hover {
  border-color: transparent;
  box-shadow: none;
  transform: none;
}

.book-card.layout-grid-3.selected,
.book-card.layout-grid-4.selected {
  background: transparent;
  border-color: transparent;
}

.book-card.layout-grid-3.selected .grid-cover-box,
.book-card.layout-grid-4.selected .grid-cover-box {
  box-shadow:
    0 0 0 2.5px var(--color-primary),
    0 8px 18px rgba(212, 129, 42, 0.22);
}

.grid-cover-box {
  width: 100%;
  height: auto;
  aspect-ratio: 3 / 4;
  border-radius: 8px;
  box-shadow:
    0 7px 16px rgba(48, 35, 20, 0.14),
    0 0 0 1px rgba(0, 0, 0, 0.04);
  transition: transform var(--duration-fast) var(--ease-out), box-shadow var(--duration-fast);
}

.book-card.layout-grid-4 .grid-cover-box {
  border-radius: 6px;
}

.book-card.layout-grid-3:hover .grid-cover-box,
.book-card.layout-grid-4:hover .grid-cover-box {
  transform: translateY(-2px);
  box-shadow:
    0 11px 22px rgba(48, 35, 20, 0.18),
    0 0 0 1px rgba(0, 0, 0, 0.05);
}

.unread-badge.compact {
  top: 5px;
  right: 5px;
  font-size: 9px;
  padding: 1px 5px;
  min-width: 15px;
  line-height: 13px;
}

.cover-progress-pill {
  position: absolute;
  left: 6px;
  bottom: 6px;
  z-index: 1;
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(16, 16, 18, 0.56);
  color: #ffffff;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.25;
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  pointer-events: none;
}

.cover-more-btn {
  position: absolute;
  right: 5px;
  bottom: 5px;
  z-index: 2;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(16, 16, 18, 0.46);
  color: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  transition: background var(--duration-fast), transform var(--duration-fast);
}

.cover-more-btn.compact {
  width: 20px;
  height: 20px;
  right: 4px;
  bottom: 4px;
}

.cover-more-btn:hover {
  background: rgba(16, 16, 18, 0.72);
  transform: scale(1.06);
}

.cover-more-btn svg {
  width: 13px;
  height: 13px;
}

.cover-more-btn.compact svg {
  width: 11px;
  height: 11px;
}

.grid-card-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.grid-book-name {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.book-card.layout-grid-4 .grid-book-name {
  font-size: 12px;
  line-height: 1.3;
}

.grid-book-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  min-width: 0;
}

.grid-book-author {
  font-size: 11px;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.grid-ai-chip {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--color-primary-bg);
  color: var(--color-primary);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.3;
}

/* ─── Minimal Text-Only Compact Row ─── */
.book-card.layout-minimal {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 54px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-elevated);
}

.book-card.layout-minimal::before {
  display: none;
}

.book-card.layout-minimal:hover {
  transform: none;
  box-shadow: var(--shadow-xs);
}

.minimal-check {
  flex-shrink: 0;
}

.minimal-check .checkbox {
  width: 20px;
  height: 20px;
  border-color: var(--color-border);
  background: var(--color-bg-sunken);
}

.minimal-check .checkbox.checked {
  background: var(--color-primary);
  border-color: var(--color-primary);
}

.minimal-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.minimal-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.minimal-title-wrap {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.minimal-name {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.minimal-author {
  font-size: 11.5px;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  flex-shrink: 0;
  max-width: 88px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.minimal-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.minimal-progress-tag {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--color-primary);
  font-variant-numeric: tabular-nums;
}

.minimal-unread-badge {
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--color-primary);
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  line-height: 15px;
}

.minimal-ai-btn {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--color-primary-bg);
  color: var(--color-primary);
  font-size: 10.5px;
  font-weight: 700;
}

.minimal-info-btn {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-tertiary);
}

.minimal-info-btn:hover {
  background: var(--color-bg-hover);
  color: var(--color-text);
}

.minimal-info-btn svg {
  width: 15px;
  height: 15px;
}

.minimal-sub {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

@media (max-width: 640px) {
  .book-card.layout-list {
    grid-template-columns: 74px minmax(0, 1fr);
    gap: 13px;
    min-height: 124px;
    padding: 12px 14px;
    border-radius: 12px;
    border-color: transparent;
    background: var(--color-bg-elevated);
    box-shadow: 0 1px 4px rgba(39, 32, 22, 0.05);
  }

  .book-card.layout-list .card-cover {
    width: 74px;
    height: 100px;
    border-radius: 7px;
    box-shadow: 0 5px 12px rgba(48, 35, 20, 0.14);
  }

  .book-card.layout-list .card-info {
    gap: 7px;
    padding: 2px 0;
  }

  .book-card.layout-list .book-name {
    font-size: 16px;
    -webkit-line-clamp: 1;
  }

  .book-card.layout-list .book-meta {
    margin-top: 3px;
    min-height: 18px;
    font-size: 12.5px;
  }

  .book-card.layout-list .chapter-lines {
    gap: 4px;
    min-height: 0;
  }

  .book-card.layout-list .book-progress,
  .book-card.layout-list .book-latest {
    font-size: 12.5px;
  }

  .book-card.layout-list .ai-entry-btn {
    min-height: 26px;
    padding: 0 9px;
    font-size: 11.5px;
  }

  .book-card.layout-minimal {
    border: none;
    border-bottom: 1px solid var(--color-divider);
    border-radius: 0;
    background: transparent;
    padding: 10px 2px;
  }

  .book-card.layout-minimal.selected {
    background: var(--color-primary-bg);
    border-radius: 8px;
    padding: 10px 8px;
  }
}

@media (max-width: 520px) {
  .book-card.is-search-card {
    grid-template-columns: 76px minmax(0, 1fr);
    gap: 13px;
    padding: 12px;
  }

  .book-card.is-search-card .card-cover {
    width: 76px;
    height: 106px;
  }

  .book-card.is-search-card .book-name {
    font-size: 15px;
  }

  .card-footer {
    gap: 7px;
  }
}
</style>
