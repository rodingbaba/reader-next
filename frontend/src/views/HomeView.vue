<template>
  <div class="home-view">
    <!-- Search Mode -->
    <SearchResults
      v-if="shelfStore.isSearchMode"
      @back="shelfStore.clearSearch()"
    />

    <!-- Normal Bookshelf View -->
    <div v-else class="shelf-content">
      <!-- Shelf Header -->
      <div class="shelf-header">
        <h1 class="shelf-title">
          书架
          <span class="book-count">({{ shelfStore.filteredBooks.length }})</span>
        </h1>
        <div class="shelf-actions">
          <template v-if="shelfStore.editMode">
            <button class="shelf-btn" type="button" title="全选" aria-label="全选" @click="shelfStore.selectAll()">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
              <span class="shelf-btn-label">全选</span>
            </button>
            <button class="shelf-btn" type="button" title="取消全选" aria-label="取消全选" @click="shelfStore.clearSelection()">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M8 12h8" />
              </svg>
              <span class="shelf-btn-label">取消全选</span>
            </button>
            <button
              class="shelf-btn active"
              type="button"
              title="完成"
              aria-label="完成"
              @click="toggleEditMode"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <span class="shelf-btn-label">完成</span>
            </button>
          </template>

          <template v-else>
            <!-- Layout switcher (both mobile & desktop) -->
            <button
              class="shelf-btn"
              type="button"
              title="切换书架布局"
              aria-label="切换书架布局"
              @click="showLayoutMenu = true"
            >
              <svg v-if="activeLayout === 'list'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="5" height="7" rx="1" />
                <line x1="11" y1="6.5" x2="21" y2="6.5" />
                <line x1="11" y1="9.5" x2="18" y2="9.5" />
                <rect x="3" y="13" width="5" height="7" rx="1" />
                <line x1="11" y1="15.5" x2="21" y2="15.5" />
                <line x1="11" y1="18.5" x2="17" y2="18.5" />
              </svg>
              <svg v-else-if="activeLayout === 'grid-3'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="4.5" height="7" rx="1" />
                <rect x="9.75" y="4" width="4.5" height="7" rx="1" />
                <rect x="16.5" y="4" width="4.5" height="7" rx="1" />
                <rect x="3" y="13.5" width="4.5" height="7" rx="1" />
                <rect x="9.75" y="13.5" width="4.5" height="7" rx="1" />
                <rect x="16.5" y="13.5" width="4.5" height="7" rx="1" />
              </svg>
              <svg v-else-if="activeLayout === 'grid-4'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <rect x="2.5" y="4" width="3.5" height="6.5" rx="0.8" />
                <rect x="7.8" y="4" width="3.5" height="6.5" rx="0.8" />
                <rect x="13.1" y="4" width="3.5" height="6.5" rx="0.8" />
                <rect x="18.4" y="4" width="3.5" height="6.5" rx="0.8" />
                <rect x="2.5" y="13.5" width="3.5" height="6.5" rx="0.8" />
                <rect x="7.8" y="13.5" width="3.5" height="6.5" rx="0.8" />
                <rect x="13.1" y="13.5" width="3.5" height="6.5" rx="0.8" />
                <rect x="18.4" y="13.5" width="3.5" height="6.5" rx="0.8" />
              </svg>
              <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="10.5" x2="15" y2="10.5" />
                <line x1="4" y1="15" x2="20" y2="15" />
                <line x1="4" y1="19" x2="14" y2="19" />
              </svg>
              <span class="shelf-btn-label">布局</span>
            </button>

            <!-- Refresh (both mobile & desktop) -->
            <button class="shelf-btn" type="button" title="刷新书架" aria-label="刷新书架" @click="handleRefreshBooks" :disabled="shelfStore.refreshing">
              <svg :class="{ spinning: shelfStore.refreshing }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12a9 9 0 0 0-15.55-6.2L3 8" />
                <path d="M3 3v5h5" />
                <path d="M3 12a9 9 0 0 0 15.55 6.2L21 16" />
                <path d="M21 21v-5h-5" />
              </svg>
              <span class="shelf-btn-label">{{ shelfStore.refreshing ? '刷新中' : '刷新书架' }}</span>
            </button>

            <!-- Desktop-only expanded actions -->
            <button class="shelf-btn desktop-only-btn" type="button" title="上传书籍" aria-label="上传书籍" @click="triggerTxtUpload" :disabled="txtUploading">
              <svg v-if="!txtUploading" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 3v12" />
                <path d="m7 8 5-5 5 5" />
                <path d="M5 21h14" />
              </svg>
              <svg v-else class="spinning" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12a9 9 0 0 0-15.55-6.2L3 8" />
                <path d="M3 3v5h5" />
              </svg>
              <span class="shelf-btn-label">{{ txtUploading ? '上传中' : '上传书籍' }}</span>
            </button>
            <button class="shelf-btn desktop-only-btn" type="button" title="分组管理" aria-label="分组管理" @click="showGroupManager = true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 7h6l2 2h8v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
                <path d="M8 13h8" />
              </svg>
              <span class="shelf-btn-label">分组管理</span>
            </button>
            <button class="shelf-btn desktop-only-btn" type="button" title="缓存管理" aria-label="缓存管理" @click="showCacheManager = true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <ellipse cx="12" cy="5" rx="8" ry="3" />
                <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
                <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
              </svg>
              <span class="shelf-btn-label">缓存管理</span>
            </button>
            <button
              class="shelf-btn desktop-only-btn"
              type="button"
              title="编辑"
              aria-label="编辑"
              @click="toggleEditMode"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              <span class="shelf-btn-label">编辑</span>
            </button>

            <!-- Mobile-only More button -->
            <button
              class="shelf-btn mobile-only-btn"
              type="button"
              title="更多操作"
              aria-label="更多操作"
              @click="showMoreMenu = true"
            >
              <svg viewBox="0 0 24 24" fill="currentColor">
                <circle cx="5" cy="12" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="19" cy="12" r="2" />
              </svg>
              <span class="shelf-btn-label">更多</span>
            </button>
          </template>
        </div>
      </div>

      <!-- 上传中进度浮动通知条 -->
      <transition name="fade">
        <div v-if="txtUploading" class="upload-progress-banner">
          <div class="progress-info">
            <span class="progress-title">
              <svg class="spinning" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12a9 9 0 0 0-15.55-6.2L3 8" />
                <path d="M3 3v5h5" />
              </svg>
              {{ uploadPhaseText }}
            </span>
            <span class="progress-metric">{{ uploadMetricText }}</span>
          </div>
          <div class="progress-bar-bg">
            <div class="progress-bar-fill" :style="{ width: `${uploadProgress}%` }"></div>
          </div>
        </div>
      </transition>

      <input
        ref="txtFileInputRef"
        type="file"
        accept=".txt,.epub,.pdf,.mobi,text/plain,application/epub+zip,application/pdf,application/x-mobipocket-ebook"
        class="hidden-input"
        @change="handleTxtFileChange"
      />

      <!-- Group Tabs & Sort Trigger -->
      <div class="group-tabs">
        <div class="tabs-scroll">
          <button
            v-for="group in shelfStore.displayGroups"
            :key="group.groupId"
            class="tab-item"
            :class="{ active: shelfStore.activeGroupId === group.groupId }"
            @click="shelfStore.activeGroupId = group.groupId"
          >
            {{ group.groupName }}
          </button>
        </div>
        <button
          type="button"
          class="sort-trigger-btn"
          :title="`排序：${sortLabel}`"
          :aria-label="`排序：${sortLabel}`"
          @click="showSortMenu = true"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 6h10" />
            <path d="M3 12h7" />
            <path d="M3 18h10" />
            <path d="m16 14 3 4 3-4" />
            <path d="M19 6v12" />
          </svg>
          <span class="sort-trigger-label">{{ sortLabel }}</span>
        </button>
      </div>

      <!-- Book Grid -->
      <div class="shelf-grid-wrapper">
        <BookGrid
          :books="sortedBooks"
          :layout="activeLayout"
          :edit-mode="shelfStore.editMode"
          :selected-urls="shelfStore.selectedBookUrls"
          :loading="shelfStore.loading"
          :sortable="false"
          empty-text="书架空空如也，搜索添加新书吧"
          @click="handleBookClick"
          @info="handleBookInfo"
          @delete="handleDeleteBook"
          @ai="handleBookAi"
          @select="shelfStore.toggleSelection($event.bookUrl)"
        />
      </div>

      <!-- Batch Toolbar -->
      <Transition name="slide-up">
        <div v-if="shelfStore.editMode && shelfStore.selectedBookUrls.size > 0" class="batch-toolbar">
          <div class="batch-info">
            已选中 <span>{{ shelfStore.selectedBookUrls.size }}</span> 本书
          </div>
          <div class="batch-actions">
            <button class="batch-btn" @click="handleBulkMove">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" /></svg>
              移动分组
            </button>
            <button class="batch-btn danger" @click="handleBulkDelete">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a3 3 0 0 1-3-3H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" /></svg>
              批量删除
            </button>
          </div>
        </div>
      </Transition>
    </div>

    <!-- Book Detail Modal -->
    <BookDetailModal
      v-model="showDetail"
      :book="selectedBook"
    />

    <!-- Group Select Modal -->
    <GroupSelectModal
      v-model="showGroupSelect"
      @select="handleSetGroup"
    />
    <GroupManagerModal v-model="showGroupManager" />

    <CacheLibraryModal v-model="showCacheManager" />

    <!-- Shelf Layout, Sort & Mobile More Menu -->
    <ShelfLayoutMenu
      v-model:layout-open="showLayoutMenu"
      v-model:sort-open="showSortMenu"
      v-model:more-open="showMoreMenu"
      :current-layout="activeLayout"
      :current-sort="shelfSortBy"
      :uploading="txtUploading"
      @select-layout="handleSelectLayout"
      @select-sort="handleSelectSort"
      @edit="toggleEditMode"
      @upload="triggerTxtUpload"
      @groups="showGroupManager = true"
      @cache="showCacheManager = true"
    />
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'HomeView' })
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useBookshelfStore } from '../stores/bookshelf'
import { useReaderStore } from '../stores/reader'
import { useAppStore } from '../stores/app'
import { uploadTxtBook, uploadEpubBook, uploadPdfBook, uploadMobiBook } from '../api/bookshelf'
import { deleteBrowserBookCache, saveCoverSnapshots } from '../utils/browserCache'
import BookGrid from '../components/BookGrid.vue'
import BookDetailModal from '../components/BookDetailModal.vue'
import GroupSelectModal from '../components/bookshelf/GroupSelectModal.vue'
import GroupManagerModal from '../components/bookshelf/GroupManagerModal.vue'
import ShelfLayoutMenu, { type ShelfLayout, type ShelfSortBy } from '../components/bookshelf/ShelfLayoutMenu.vue'
import SearchResults from '../components/SearchResults.vue'
import CacheLibraryModal from '../components/CacheLibraryModal.vue'
import type { Book, SearchBook } from '../types'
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

const SHELF_LAYOUT_MOBILE_KEY = 'reader_shelf_layout_mobile'
const SHELF_LAYOUT_DESKTOP_KEY = 'reader_shelf_layout_desktop'
const SHELF_SORT_KEY = 'reader_shelf_sort_by'
const VALID_LAYOUTS: ShelfLayout[] = ['list', 'grid-3', 'grid-4', 'minimal']
const VALID_SORTS: ShelfSortBy[] = ['recent', 'updated', 'name']

function loadShelfLayout(profile: DeviceProfile): ShelfLayout {
  const key = profile === 'mobile' ? SHELF_LAYOUT_MOBILE_KEY : SHELF_LAYOUT_DESKTOP_KEY
  try {
    const val = localStorage.getItem(key) as ShelfLayout | null
    if (val && VALID_LAYOUTS.includes(val)) return val
  } catch {
    // ignore
  }
  return 'list'
}

function loadShelfSort(profile: DeviceProfile): ShelfSortBy {
  try {
    const val = readProfileStorage(
      PREF_STORAGE_KEYS.shelfSortBase,
      profile,
      profile === getDeviceProfile() ? SHELF_SORT_KEY : undefined,
    ) as ShelfSortBy | null
    if (val && VALID_SORTS.includes(val)) return val
  } catch {
    // ignore
  }
  return 'recent'
}

const router = useRouter()
const shelfStore = useBookshelfStore()
const readerStore = useReaderStore()
const appStore = useAppStore()

const showDetail = ref(false)
const showGroupSelect = ref(false)
const showGroupManager = ref(false)
const showCacheManager = ref(false)
const showLayoutMenu = ref(false)
const showSortMenu = ref(false)
const showMoreMenu = ref(false)

const isMobileViewport = ref(getDeviceProfile() === 'mobile')
const mobileLayout = ref<ShelfLayout>(loadShelfLayout('mobile'))
const desktopLayout = ref<ShelfLayout>(loadShelfLayout('desktop'))
const mobileSortBy = ref<ShelfSortBy>(loadShelfSort('mobile'))
const desktopSortBy = ref<ShelfSortBy>(loadShelfSort('desktop'))

const activeLayout = computed<ShelfLayout>(() =>
  isMobileViewport.value ? mobileLayout.value : desktopLayout.value,
)
const shelfSortBy = computed<ShelfSortBy>(() =>
  isMobileViewport.value ? mobileSortBy.value : desktopSortBy.value,
)

const sortLabel = computed(() => {
  if (shelfSortBy.value === 'updated') return '最近更新'
  if (shelfSortBy.value === 'name') return '书名'
  return '最近阅读'
})

function getUnreadCount(book: Book): number {
  if (!book.totalChapterNum || book.durChapterIndex === undefined) return 0
  return Math.max(0, book.totalChapterNum - 1 - book.durChapterIndex)
}

function getUpdateTimestamp(book: Book): number {
  if (book.lastCheckTime && book.lastCheckTime > 0) return book.lastCheckTime
  if (book.updateTime) {
    const parsed = Date.parse(book.updateTime)
    if (!Number.isNaN(parsed)) return parsed
  }
  return book.durChapterTime || 0
}

const sortedBooks = computed(() => {
  const list = shelfStore.filteredBooks.slice()
  if (shelfSortBy.value === 'name') {
    return list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh-Hans-CN'))
  }
  if (shelfSortBy.value === 'updated') {
    return list.sort((a, b) => {
      const unreadDiff = getUnreadCount(b) - getUnreadCount(a)
      if (unreadDiff !== 0) return unreadDiff
      return getUpdateTimestamp(b) - getUpdateTimestamp(a)
    })
  }
  // 'recent': 按最近阅读时间降序，时间相同保留原书架顺序
  return list.sort((a, b) => (b.durChapterTime || 0) - (a.durChapterTime || 0))
})

function handleSelectSort(sort: ShelfSortBy) {
  const profile: DeviceProfile = isMobileViewport.value ? 'mobile' : 'desktop'
  if (profile === 'mobile') {
    mobileSortBy.value = sort
  } else {
    desktopSortBy.value = sort
  }
  writeProfileStorage(PREF_STORAGE_KEYS.shelfSortBase, sort, profile, SHELF_SORT_KEY)
  queueUserPreferencesPatch({
    profiles: {
      [profile]: {
        shelf: { sortBy: sort },
      },
    },
  })
}

const topSnapshotSignature = computed(() =>
  sortedBooks.value
    .slice(0, 16)
    .map((b) => `${b.bookUrl}|${b.customCoverUrl || b.coverUrl || ''}`)
    .join('\n'),
)

watch(topSnapshotSignature, (sig) => {
  if (!sig || sortedBooks.value.length === 0) return
  void saveCoverSnapshots(sortedBooks.value)
})

function handleSelectLayout(layout: ShelfLayout) {
  const profile: DeviceProfile = isMobileViewport.value ? 'mobile' : 'desktop'
  if (profile === 'mobile') {
    mobileLayout.value = layout
  } else {
    desktopLayout.value = layout
  }
  writeProfileStorage(PREF_STORAGE_KEYS.shelfLayoutBase, layout, profile)
  queueUserPreferencesPatch({
    profiles: {
      [profile]: {
        shelf: { layout },
      },
    },
  })
}

function reloadShelfPreferencesFromStorage() {
  mobileLayout.value = loadShelfLayout('mobile')
  desktopLayout.value = loadShelfLayout('desktop')
  mobileSortBy.value = loadShelfSort('mobile')
  desktopSortBy.value = loadShelfSort('desktop')
}

subscribePreferencesSynced(() => {
  reloadShelfPreferencesFromStorage()
})

function handleViewportResize() {
  isMobileViewport.value = getDeviceProfile() === 'mobile'
}
const selectedBook = ref<Book | SearchBook | null>(null)
const openingBookUrl = ref('')
const txtFileInputRef = ref<HTMLInputElement | null>(null)
const txtUploading = ref(false)
const uploadProgress = ref(0)
const uploadPhase = ref<'uploading' | 'processing'>('uploading')
const uploadFileName = ref('')
const uploadUploadedBytes = ref(0)
const uploadTotalBytes = ref(0)

const uploadMetricText = computed(() => {
  if (uploadPhase.value === 'processing') return '正在解析'
  if (!uploadTotalBytes.value) return `${uploadProgress.value}%`
  const loadedMb = (uploadUploadedBytes.value / 1024 / 1024).toFixed(1)
  const totalMb = (uploadTotalBytes.value / 1024 / 1024).toFixed(1)
  return `${loadedMb}MB / ${totalMb}MB (${uploadProgress.value}%)`
})

const uploadPhaseText = computed(() => {
  if (uploadPhase.value === 'processing') {
    return '文件已上传完成，正在服务端极速解析目录与存储...'
  }
  return `正在上传《${uploadFileName.value}》...`
})

onMounted(() => {
  window.addEventListener('resize', handleViewportResize)
  // 后台静默刷新用户信息，不阻塞书架的本地即刻渲染
  void appStore.fetchUserInfo().catch(() => undefined)
  // 书架优先从本地持久化秒出展示，后台静默拉取远端
  void Promise.all([
    shelfStore.fetchBooks().catch(() => undefined),
    shelfStore.fetchGroups().catch(() => undefined),
  ])
})

onUnmounted(() => {
  window.removeEventListener('resize', handleViewportResize)
})

function triggerTxtUpload() {
  if (txtUploading.value) return
  txtFileInputRef.value?.click()
}

async function handleTxtFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  const name = file.name.toLowerCase()
  let uploadFn: (file: File, onProgress?: (p: number, l: number, t: number) => void) => Promise<Book>
  let formatLabel: string
  if (name.endsWith('.epub')) {
    uploadFn = uploadEpubBook
    formatLabel = 'EPUB'
  } else if (name.endsWith('.pdf')) {
    uploadFn = uploadPdfBook
    formatLabel = 'PDF'
  } else if (name.endsWith('.mobi')) {
    uploadFn = uploadMobiBook
    formatLabel = 'MOBI'
  } else if (name.endsWith('.txt')) {
    uploadFn = uploadTxtBook
    formatLabel = 'TXT'
  } else {
    appStore.showToast('仅支持上传 .txt / .epub / .pdf / .mobi 文件', 'warning')
    return
  }

  txtUploading.value = true
  uploadProgress.value = 0
  uploadPhase.value = 'uploading'
  uploadFileName.value = file.name
  uploadUploadedBytes.value = 0
  uploadTotalBytes.value = file.size

  try {
    const book = await uploadFn(file, (percent, loaded, total) => {
      uploadProgress.value = percent
      uploadUploadedBytes.value = loaded
      uploadTotalBytes.value = total
      if (percent >= 100) {
        uploadPhase.value = 'processing'
      }
    })
    // 重新上传或导入新书时，主动清理该书可能残留的浏览器离线缓存，确保最新章节与分卷目录即时生效
    await deleteBrowserBookCache(book.bookUrl).catch(() => undefined)
    await shelfStore.fetchBooks()
    appStore.showToast(`已导入《${book.name}》`, 'success')
  } catch (e: unknown) {
    appStore.showToast((e as Error).message || `${formatLabel} 上传失败`, 'error')
  } finally {
    txtUploading.value = false
    uploadProgress.value = 0
    uploadPhase.value = 'uploading'
  }
}

async function handleBookClick(book: Book | SearchBook) {
  const b = book as Book
  if (openingBookUrl.value === b.bookUrl) return

  openingBookUrl.value = b.bookUrl

  try {
    void shelfStore.moveBookToFront(b.bookUrl).catch(() => undefined)
    const loadBookTask = readerStore.loadBook(b)
    await router.push('/reader')
    await loadBookTask
    await readerStore.loadChapter(readerStore.currentIndex)
  } finally {
    openingBookUrl.value = ''
  }
}

function handleBookInfo(book: Book | SearchBook) {
  selectedBook.value = book
  showDetail.value = true
}

function handleBookAi(book: Book | SearchBook) {
  const currentBook = book as Book
  router.push({
    name: 'ai-book',
    query: { bookUrl: currentBook.bookUrl },
  })
}

async function handleDeleteBook(book: Book | SearchBook) {
  const b = book as Book
  if (!confirm(`确定从书架删除 "${b.name}"？`)) return
  try {
    await shelfStore.removeBook(b)
    appStore.showToast(`已删除 "${b.name}"`, 'success')
  } catch (e: unknown) {
    appStore.showToast((e as Error).message, 'error')
  }
}

function toggleEditMode() {
  shelfStore.editMode = !shelfStore.editMode
  if (!shelfStore.editMode) {
    shelfStore.clearSelection()
  }
}

async function handleBulkDelete() {
  const count = shelfStore.selectedBookUrls.size
  if (!confirm(`确定删除选中的 ${count} 本书？`)) return
  try {
    await shelfStore.bulkDelete()
    appStore.showToast(`成功删除 ${count} 本书`, 'success')
  } catch (e: any) {
    appStore.showToast(e.message, 'error')
  }
}

async function handleBulkMove() {
  showGroupSelect.value = true
}

async function handleSetGroup(groupId: number) {
  const count = shelfStore.selectedBookUrls.size
  try {
    await shelfStore.bulkSetGroup(groupId)
    appStore.showToast(`成功将 ${count} 本书移至新分组`, 'success')
  } catch (e: any) {
    appStore.showToast(e.message, 'error')
  }
}

async function handleRefreshBooks() {
  try {
    const res = await shelfStore.refreshBooks()
    if (res?.offline) {
      appStore.showToast('当前处于离线模式，已显示本地离线书架', 'warning')
    } else if (res?.success) {
      appStore.showToast('书架已同步至最新', 'success')
    } else {
      appStore.showToast('服务端未连通，已保持本地书架', 'warning')
    }
  } catch (e: any) {
    appStore.showToast(e.message || '刷新书架失败', 'error')
  }
}
</script>

<style scoped>
.home-view {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.home-view::-webkit-scrollbar {
  display: none;
}

.shelf-content {
  height: 100%;
  max-width: var(--content-max-width);
  margin: 0 auto;
  padding: 0 var(--space-6);
  display: flex;
  flex-direction: column;
  min-height: 0;
}


.hidden-input {
  display: none;
}

.shelf-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-6) 0 var(--space-3);
}

.shelf-title {
  font-size: var(--text-2xl);
  font-weight: 700;
  letter-spacing: -0.02em;
}

.book-count {
  font-size: var(--text-base);
  font-weight: 400;
  color: var(--color-text-tertiary);
}

.shelf-actions {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.shelf-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-full);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-secondary);
  background: var(--color-bg-sunken);
  border: none;
  transition: all var(--duration-fast);
  min-height: 36px;
  white-space: nowrap;
}

.mobile-only-btn {
  display: none;
}

.shelf-btn:disabled {
  opacity: 0.55;
  cursor: wait;
}

.shelf-btn svg {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
}

.shelf-btn:hover {
  background: var(--color-bg-active);
  color: var(--color-text);
}

.shelf-btn.active {
  background: var(--color-primary);
  color: white;
}

.shelf-btn .spinning {
  animation: shelf-spin 0.9s linear infinite;
}

@keyframes shelf-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.group-tabs {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  border-bottom: 2px solid var(--color-border-light);
  margin-bottom: var(--space-2);
}

.tabs-scroll {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 0;
  overflow-x: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.sort-trigger-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  margin-bottom: 2px;
  border-radius: var(--radius-full);
  background: var(--color-bg-sunken);
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background var(--duration-fast), color var(--duration-fast);
}

.sort-trigger-btn:hover {
  background: var(--color-bg-active);
  color: var(--color-primary);
}

.sort-trigger-btn svg {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}

.tabs-scroll::-webkit-scrollbar {
  display: none;
}

.tab-item {
  padding: var(--space-3) var(--space-5);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  position: relative;
  transition: color var(--duration-fast);
  border-bottom: 2px solid transparent;
  margin-bottom: -2px;
}

.tab-item:hover {
  color: var(--color-text-secondary);
}

.tab-item.active {
  color: var(--color-primary);
  border-bottom-color: var(--color-primary);
}

.shelf-grid-wrapper {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding-bottom: calc(84px + var(--safe-area-bottom) + var(--space-6));
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.shelf-grid-wrapper::-webkit-scrollbar {
  display: none;
}

.batch-toolbar {
  position: fixed;
  bottom: calc(104px + var(--space-4));
  left: 50%;
  transform: translateX(-50%);
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-xl);
  border-radius: var(--radius-2xl, 24px);
  padding: var(--space-3) var(--space-6);
  display: flex;
  align-items: center;
  gap: var(--space-8);
  z-index: calc(var(--z-sticky) + 5);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
}

.batch-info {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.batch-info span {
  font-weight: 700;
  color: var(--color-primary);
  margin: 0 4px;
}

/* upload progress banner */
.upload-progress-banner {
  margin-bottom: var(--space-4);
  padding: var(--space-3) var(--space-4);
  background: var(--color-bg-secondary, rgba(0, 0, 0, 0.04));
  border: 1px solid var(--color-border, rgba(0, 0, 0, 0.08));
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
}

.upload-progress-banner .progress-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-2);
  font-size: var(--text-sm);
  gap: var(--space-3);
}

.upload-progress-banner .progress-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-weight: 500;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.upload-progress-banner .progress-title svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--color-primary);
}

.upload-progress-banner .progress-metric {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.upload-progress-banner .progress-bar-bg {
  width: 100%;
  height: 6px;
  background: var(--color-bg-hover, rgba(0, 0, 0, 0.08));
  border-radius: var(--radius-full);
  overflow: hidden;
}

.upload-progress-banner .progress-bar-fill {
  height: 100%;
  background: var(--color-primary, #3b82f6);
  border-radius: var(--radius-full);
  transition: width 0.2s ease-out;
}

.batch-actions {
  display: flex;
  gap: var(--space-2);
}

.batch-btn {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-lg);
  font-size: var(--text-sm);
  font-weight: 600;
  background: var(--color-bg-hover);
  color: var(--color-text-secondary);
  transition: all var(--duration-fast);
}

.batch-btn:hover {
  background: var(--color-bg-sunken);
  color: var(--color-text);
}

.batch-btn.danger {
  color: var(--color-danger);
}

.batch-btn svg {
  width: 16px;
  height: 16px;
}

/* slide-up transition */
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all var(--duration-normal) var(--ease-out);
}
.slide-up-enter-from,
.slide-up-leave-to {
  opacity: 0;
  transform: translate(-50%, 20px);
}

@media (max-width: 640px) {
  .shelf-content {
    padding: 0 var(--space-4);
  }

  .shelf-header {
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-4) 0 var(--space-2);
  }

  .shelf-title {
    flex: 0 0 auto;
    font-size: 21px;
  }

  .shelf-actions {
    flex: 1 1 auto;
    justify-content: flex-end;
    gap: 8px;
    min-width: 0;
  }

  .desktop-only-btn {
    display: none;
  }

  .mobile-only-btn {
    display: inline-flex;
  }

  .shelf-btn {
    width: 36px;
    min-width: 36px;
    height: 36px;
    min-height: 36px;
    padding: 0;
    border-radius: var(--radius-full);
  }

  .shelf-btn svg {
    width: 18px;
    height: 18px;
  }

  .sort-trigger-btn {
    width: 30px;
    height: 30px;
    padding: 0;
    justify-content: center;
  }

  .sort-trigger-btn svg {
    width: 15px;
    height: 15px;
  }

  .sort-trigger-label {
    display: none;
  }

  .shelf-btn-label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .batch-toolbar {
    width: calc(100% - var(--space-8));
    bottom: calc(104px + var(--space-3));
    gap: var(--space-4);
    justify-content: space-between;
    border-radius: var(--radius-2xl, 24px);
  }
  .batch-info { display: none; }
}
</style>
