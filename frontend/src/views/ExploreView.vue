<template>
  <div class="explore-view" :style="{ '--color-primary': '#c97f3a' }">
    <!-- Single-row compact top control bar -->
    <div class="explore-header">
      <div class="header-left">
        <ExploreSourcePicker
          :model-value="store.activeSourceUrl"
          :sources="store.exploreSources"
          :global-source-url="store.globalExploreSourceUrl"
          @update:model-value="onSourceChange"
        />
      </div>
      <div class="header-right">
        <button
          class="icon-action-btn"
          type="button"
          :title="viewMode === 'grid' ? '切换为紧凑简介列表' : '切换为封面网格'"
          :aria-label="viewMode === 'grid' ? '切换为紧凑简介列表' : '切换为封面网格'"
          @click="toggleViewMode"
        >
          <!-- List icon when currently in grid -->
          <svg v-if="viewMode === 'grid'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <circle cx="4" cy="6" r="1" fill="currentColor" />
            <circle cx="4" cy="12" r="1" fill="currentColor" />
            <circle cx="4" cy="18" r="1" fill="currentColor" />
          </svg>
          <!-- Grid icon when currently in list -->
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
        </button>

        <button
          class="icon-action-btn"
          type="button"
          :disabled="store.loading || store.refreshing"
          title="刷新当前分类书籍"
          aria-label="刷新当前分类书籍"
          @click="handleManualRefresh"
        >
          <svg
            :class="{ spin: store.refreshing || store.loading }"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M21 12a9 9 0 0 0-15.55-6.2L3 8" />
            <path d="M3 3v5h5" />
            <path d="M3 12a9 9 0 0 0 15.55 6.2L21 16" />
            <path d="M21 21v-5h-5" />
          </svg>
        </button>
      </div>
    </div>

    <div class="explore-body">
      <!-- Desktop sidebar / Mobile frameless horizontal category bar -->
      <div class="categories-panel" v-if="store.categories.length > 0">
        <div class="categories-scroll">
          <button
            v-for="(cat, index) in store.categories"
            :key="getExploreCategoryKey(cat, index)"
            type="button"
            class="category-tag"
            :class="{
              active: !isExploreCategorySection(cat) && store.activeCategoryUrl === cat.url,
              section: isExploreCategorySection(cat),
            }"
            :disabled="isExploreCategorySection(cat)"
            @click="handleCategoryClick(cat)"
          >
            {{ cat.title }}
          </button>
        </div>
      </div>

      <!-- Books content area -->
      <div class="content-panel" ref="scrollContainer" @scroll="handleScroll">
        <!-- Initial skeleton state -->
        <div
          v-if="store.loading && store.books.length === 0"
          :class="viewMode === 'grid' ? 'explore-grid-container' : 'explore-list-container'"
        >
          <template v-if="viewMode === 'grid'">
            <div v-for="n in 12" :key="n" class="skeleton-grid-item">
              <div class="skeleton-box skeleton-cover"></div>
              <div class="skeleton-box skeleton-line"></div>
              <div class="skeleton-box skeleton-line short"></div>
            </div>
          </template>
          <template v-else>
            <div v-for="n in 6" :key="n" class="skeleton-list-item">
              <div class="skeleton-box skeleton-list-cover"></div>
              <div class="skeleton-list-body">
                <div class="skeleton-box skeleton-line title"></div>
                <div class="skeleton-box skeleton-line"></div>
                <div class="skeleton-box skeleton-line short"></div>
              </div>
            </div>
          </template>
        </div>

        <!-- Book list/grid -->
        <div
          v-else-if="store.books.length > 0"
          :class="viewMode === 'grid' ? 'explore-grid-container' : 'explore-list-container'"
        >
          <ExploreBookItem
            v-for="book in store.books"
            :key="`${book.origin}::${book.bookUrl}`"
            :book="book"
            :view-mode="viewMode"
            :in-shelf="shelfBookUrlSet.has(book.bookUrl)"
            :adding="addingUrls.has(book.bookUrl)"
            @click="handleBookClick"
            @addToShelf="handleAddToShelf"
          />
        </div>

        <div class="loading-state" v-if="store.loading && store.books.length > 0">
          <div class="spinner"></div>加载更多...
        </div>

        <div class="end-state" v-else-if="!store.hasMore && store.books.length > 0">
          已经到底啦
        </div>

        <div class="error-state" v-else-if="store.error">
          {{ store.error }}
        </div>

        <div class="empty-state" v-else-if="!store.loading && store.books.length === 0">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
          </svg>
          <p>暂无发现书籍</p>
        </div>
      </div>
    </div>

    <!-- Book Detail Modal -->
    <BookDetailModal
      v-model="showDetail"
      :book="selectedBook"
      :show-shelf-action="true"
    />
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'ExploreView' })
import { computed, onActivated, onDeactivated, onMounted, ref } from 'vue'
import { useExploreStore } from '../stores/explore'
import { useBookshelfStore } from '../stores/bookshelf'
import { useAppStore } from '../stores/app'
import { getBookInfo, saveBook } from '../api/bookshelf'
import ExploreSourcePicker from '../components/explore/ExploreSourcePicker.vue'
import ExploreBookItem from '../components/explore/ExploreBookItem.vue'
import BookDetailModal from '../components/BookDetailModal.vue'
import type { Book, SearchBook } from '../types'
import {
  getExploreCategoryKey,
  isExploreCategorySection,
  type ExploreCategory,
} from '../utils/exploreCategories'

const EXPLORE_VIEW_MODE_KEY = 'reader_explore_view_mode'

const store = useExploreStore()
const shelfStore = useBookshelfStore()
const appStore = useAppStore()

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

const scrollContainer = ref<HTMLElement>()
const savedScrollTop = ref(0)
const showDetail = ref(false)
const selectedBook = ref<Book | SearchBook | null>(null)
const addingUrls = ref<Set<string>>(new Set())

let activeExploreProfile: DeviceProfile = getDeviceProfile()

function loadSavedViewMode(profile: DeviceProfile = getDeviceProfile()): 'grid' | 'list' {
  try {
    const saved = readProfileStorage(
      PREF_STORAGE_KEYS.exploreViewModeBase,
      profile,
      profile === getDeviceProfile() ? EXPLORE_VIEW_MODE_KEY : undefined,
    )
    if (saved === 'grid' || saved === 'list') return saved
  } catch {
    // ignore
  }
  return 'list'
}

const viewMode = ref<'grid' | 'list'>(loadSavedViewMode(activeExploreProfile))

function toggleViewMode() {
  const profile = getDeviceProfile()
  activeExploreProfile = profile
  viewMode.value = viewMode.value === 'grid' ? 'list' : 'grid'
  writeProfileStorage(PREF_STORAGE_KEYS.exploreViewModeBase, viewMode.value, profile, EXPLORE_VIEW_MODE_KEY)
  queueUserPreferencesPatch({
    profiles: {
      [profile]: {
        explore: { viewMode: viewMode.value },
      },
    },
  })
}

subscribePreferencesSynced(() => {
  activeExploreProfile = getDeviceProfile()
  viewMode.value = loadSavedViewMode(activeExploreProfile)
})

if (typeof window !== 'undefined') {
  window.addEventListener('resize', () => {
    const nextProfile = getDeviceProfile()
    if (nextProfile !== activeExploreProfile) {
      activeExploreProfile = nextProfile
      viewMode.value = loadSavedViewMode(nextProfile)
    }
  })
}

const shelfBookUrlSet = computed(() => {
  return new Set(shelfStore.books.map((b) => b.bookUrl))
})

onMounted(async () => {
  if (shelfStore.books.length === 0) {
    void shelfStore.fetchBooks().catch(() => undefined)
  }
  if (store.books.length === 0) {
    await store.init()
  }
})

onDeactivated(() => {
  if (scrollContainer.value) {
    savedScrollTop.value = scrollContainer.value.scrollTop
  }
})

onActivated(() => {
  if (scrollContainer.value && savedScrollTop.value > 0) {
    scrollContainer.value.scrollTop = savedScrollTop.value
  }
  if (store.books.length === 0 && !store.loading) {
    void store.init()
  }
})

function onSourceChange(url: string) {
  store.setSource(url)
  if (scrollContainer.value) {
    scrollContainer.value.scrollTop = 0
  }
}

function handleScroll() {
  const el = scrollContainer.value
  if (!el) return
  const { scrollTop, scrollHeight, clientHeight } = el
  if (scrollTop + clientHeight >= scrollHeight - 120) {
    store.fetchMore()
  }
}

function handleCategoryClick(category: ExploreCategory) {
  if (isExploreCategorySection(category)) return
  store.setCategory(category.url)
  if (scrollContainer.value) {
    scrollContainer.value.scrollTop = 0
  }
}

let detailFetchSeq = 0

async function handleBookClick(book: SearchBook) {
  const existingShelfBook = shelfStore.books.find((b) => b.bookUrl === book.bookUrl)
  selectedBook.value = existingShelfBook ? { ...existingShelfBook } : { ...book }
  showDetail.value = true

  // 后台调用 getBookInfo 补全完整简介、分类、总章数等信息
  if (!book.bookUrl || !book.origin) return
  const currentSeq = ++detailFetchSeq
  try {
    const detailed = await getBookInfo(book.bookUrl, book.origin)
    if (currentSeq !== detailFetchSeq || !showDetail.value) return
    if (detailed && selectedBook.value?.bookUrl === book.bookUrl) {
      selectedBook.value = {
        ...selectedBook.value,
        ...detailed,
        name: detailed.name || selectedBook.value.name,
        author: detailed.author || selectedBook.value.author,
        coverUrl: detailed.coverUrl || selectedBook.value.coverUrl,
        intro: detailed.intro || selectedBook.value.intro,
        kind: detailed.kind || selectedBook.value.kind,
        originName: detailed.originName || selectedBook.value.originName,
      }
    }
  } catch {
    // 补全失败不影响已展示的弹窗信息
  }
}

async function handleAddToShelf(book: SearchBook) {
  if (shelfBookUrlSet.value.has(book.bookUrl) || addingUrls.value.has(book.bookUrl)) return
  const next = new Set(addingUrls.value)
  next.add(book.bookUrl)
  addingUrls.value = next
  try {
    await saveBook({ ...book })
    await shelfStore.fetchBooks().catch(() => undefined)
    appStore.showToast(`"${book.name}" 已加入书架`, 'success')
  } catch (e: unknown) {
    appStore.showToast((e as Error).message || '加入书架失败', 'error')
  } finally {
    const done = new Set(addingUrls.value)
    done.delete(book.bookUrl)
    addingUrls.value = done
  }
}

async function handleManualRefresh() {
  try {
    await store.refreshCurrentCategory()
    appStore.showToast('分类推荐已刷新', 'success')
  } catch (e: any) {
    appStore.showToast(e?.message || '刷新失败', 'error')
  }
}
</script>

<style scoped>
.explore-view {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-bg);
  overflow: hidden;
}

/* Single-row compact top control bar */
.explore-header {
  height: 52px;
  padding: 0 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  background: var(--color-bg);
  border-bottom: 1px solid var(--color-divider);
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  min-width: 0;
  flex: 1;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.icon-action-btn {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-full);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: var(--color-bg-sunken);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: background var(--duration-fast), color var(--duration-fast);
}

.icon-action-btn:hover:not(:disabled) {
  background: var(--color-bg-active);
  color: var(--color-primary);
}

.icon-action-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.icon-action-btn svg {
  width: 17px;
  height: 17px;
}

.icon-action-btn svg.spin {
  animation: spin 0.9s linear infinite;
}

.explore-body {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

/* Desktop sidebar categories */
.categories-panel {
  width: 188px;
  border-right: 1px solid var(--color-divider);
  background: var(--color-bg);
  overflow-y: auto;
  min-height: 0;
  flex-shrink: 0;
}

.categories-scroll {
  padding: 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.category-tag {
  padding: 9px 14px;
  border-radius: var(--radius-md);
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--color-text-secondary);
  transition: background var(--duration-fast), color var(--duration-fast);
}

.category-tag.section {
  cursor: default;
  color: var(--color-text-tertiary);
  font-size: 12px;
  padding-top: 12px;
  padding-bottom: 4px;
}

.category-tag:hover:not(.section):not(.active) {
  background: var(--color-bg-hover);
  color: var(--color-text);
}

.category-tag.active {
  background: rgba(201, 127, 58, 0.12);
  color: var(--color-primary);
  font-weight: 700;
}

/* Books Content Area */
.content-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 24px 32px;
  position: relative;
}

.explore-grid-container {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
  gap: 18px 16px;
}

.explore-list-container {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 10px 14px;
}

/* Skeletons */
.skeleton-box {
  background: linear-gradient(
    90deg,
    var(--color-bg-sunken) 25%,
    var(--color-border-light) 50%,
    var(--color-bg-sunken) 75%
  );
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
  border-radius: 6px;
}

.skeleton-grid-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.skeleton-cover {
  width: 100%;
  aspect-ratio: 3 / 4;
  border-radius: 8px;
}

.skeleton-line {
  height: 12px;
  width: 90%;
}

.skeleton-line.title {
  height: 15px;
  width: 65%;
}

.skeleton-line.short {
  height: 10px;
  width: 55%;
}

.skeleton-list-item {
  display: flex;
  gap: 12px;
  padding: 11px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-elevated);
}

.skeleton-list-cover {
  width: 74px;
  height: 100px;
  flex-shrink: 0;
}

.skeleton-list-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
}

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.loading-state,
.end-state,
.error-state {
  text-align: center;
  padding: 20px 0;
  color: var(--color-text-tertiary);
  font-size: 13px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
}

.error-state {
  color: var(--color-danger);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 64px 20px;
  gap: 12px;
  color: var(--color-text-tertiary);
}

.empty-state svg {
  width: 52px;
  height: 52px;
  opacity: 0.3;
}

.empty-state p {
  margin: 0;
  font-size: 14px;
}

.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Mobile adaptation */
@media (max-width: 768px) {
  .explore-header {
    height: 46px;
    padding: 0 14px;
    border-bottom: none;
  }

  .explore-body {
    flex-direction: column;
  }

  .categories-panel {
    position: relative;
    width: 100%;
    border-right: none;
    border-bottom: 1px solid var(--color-divider);
    overflow: hidden;
    flex-shrink: 0;
  }

  .categories-panel::after {
    content: '';
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 28px;
    background: linear-gradient(90deg, transparent, var(--color-bg));
    pointer-events: none;
  }

  .categories-scroll {
    flex-direction: row;
    align-items: center;
    overflow-x: auto;
    overflow-y: hidden;
    padding: 4px 28px 10px 14px;
    gap: 6px;
    scrollbar-width: none;
    -ms-overflow-style: none;
  }

  .categories-scroll::-webkit-scrollbar {
    display: none;
  }

  .category-tag {
    white-space: nowrap;
    padding: 5px 12px;
    border-radius: var(--radius-full);
    font-size: 13px;
    background: transparent;
    color: var(--color-text-secondary);
    flex-shrink: 0;
  }

  .category-tag.section {
    padding: 5px 6px;
    font-size: 11.5px;
  }

  .category-tag.active {
    background: rgba(201, 127, 58, 0.14);
    color: var(--color-primary);
    font-weight: 700;
  }

  .content-panel {
    padding: 12px 14px calc(84px + var(--safe-area-bottom) + 16px);
  }

  .explore-grid-container {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px 10px;
  }

  .explore-list-container {
    grid-template-columns: 1fr;
    gap: 10px;
  }
}
</style>
