<template>
  <!-- Grid Mode (3-column cover wall on mobile) -->
  <article
    v-if="viewMode === 'grid'"
    class="explore-item-grid"
    @click="$emit('click', book)"
  >
    <div class="grid-cover">
      <img
        v-if="coverSrc"
        :src="coverSrc"
        :alt="book.name"
        loading="lazy"
        @error="coverFailed = true"
      />
      <div v-else class="cover-fallback">
        <span class="fallback-title">{{ book.name }}</span>
        <span v-if="book.author" class="fallback-author">{{ book.author }}</span>
      </div>

      <button
        type="button"
        class="grid-shelf-btn"
        :class="{ 'in-shelf': inShelf }"
        :disabled="inShelf || adding"
        :title="inShelf ? '已在书架' : '加入书架'"
        :aria-label="inShelf ? '已在书架' : '加入书架'"
        @click.stop="handleQuickAdd"
      >
        <svg v-if="inShelf" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6">
          <path d="M20 6 9 17l-5-5" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>

    <div class="grid-meta">
      <h3 class="grid-title">{{ book.name }}</h3>
      <p class="grid-sub">{{ gridSubtitle }}</p>
    </div>
  </article>

  <!-- Compact Intro List Mode -->
  <article
    v-else
    class="explore-item-list"
    @click="$emit('click', book)"
  >
    <div class="list-cover">
      <img
        v-if="coverSrc"
        :src="coverSrc"
        :alt="book.name"
        loading="lazy"
        @error="coverFailed = true"
      />
      <div v-else class="cover-fallback list-fallback">
        <span class="fallback-title">{{ book.name }}</span>
      </div>
    </div>

    <div class="list-body">
      <div class="list-top">
        <h3 class="list-title">{{ book.name }}</h3>
        <button
          type="button"
          class="list-shelf-pill"
          :class="{ 'in-shelf': inShelf }"
          :disabled="inShelf || adding"
          @click.stop="handleQuickAdd"
        >
          <svg v-if="inShelf" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>{{ inShelf ? '已在书架' : '书架' }}</span>
        </button>
      </div>

      <p class="list-summary">{{ summaryText }}</p>

      <div class="list-bottom">
        <span class="list-meta-text">{{ listMetaText }}</span>
        <span v-if="displaySourceName" class="list-source-tag">{{ displaySourceName }}</span>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getCoverUrl } from '../../api/bookshelf'
import type { SearchBook } from '../../types'

const props = defineProps<{
  book: SearchBook
  viewMode: 'grid' | 'list'
  inShelf?: boolean
  adding?: boolean
}>()

const emit = defineEmits<{
  click: [book: SearchBook]
  addToShelf: [book: SearchBook]
}>()

const coverFailed = ref(false)

watch(
  () => props.book.coverUrl,
  () => {
    coverFailed.value = false
  },
)

const coverSrc = computed(() => {
  if (coverFailed.value || !props.book.coverUrl) return ''
  return getCoverUrl(props.book.coverUrl)
})

function formatSourceDisplay(originName?: string, origin?: string): string {
  const name = (originName || '').trim()
  if (name && !/^https?:\/\//i.test(name)) return name
  const raw = name || (origin || '').trim()
  if (!raw) return ''
  try {
    const parsed = new URL(raw)
    return parsed.hostname.replace(/^www\./i, '')
  } catch {
    return raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
  }
}

const displaySourceName = computed(() =>
  formatSourceDisplay(props.book.originName, props.book.origin),
)

const primaryKind = computed(() => {
  const raw = (props.book.kind || '').trim()
  if (!raw) return ''
  return raw.split(/[,，/\s]+/)[0] || ''
})

const gridSubtitle = computed(() => {
  const parts = [props.book.author || '', primaryKind.value].filter(Boolean)
  return parts.join(' · ') || displaySourceName.value || '未知作者'
})

const summaryText = computed(() => {
  const intro = (props.book.intro || '').replace(/\s+/g, ' ').trim()
  if (intro) return intro
  if (props.book.lastChapter) return `最新：${props.book.lastChapter}`
  return '点击查看书籍简介与目录'
})

const listMetaText = computed(() => {
  const parts = [
    props.book.author || '未知作者',
    primaryKind.value,
    props.book.wordCount || '',
  ].filter(Boolean)
  return parts.join(' · ')
})

function handleQuickAdd() {
  if (props.inShelf || props.adding) return
  emit('addToShelf', props.book)
}
</script>

<style scoped>
/* ─── Grid Mode ─── */
.explore-item-grid {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  cursor: pointer;
}

.grid-cover {
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  border-radius: 8px;
  overflow: hidden;
  background: var(--color-bg-sunken);
  box-shadow:
    0 6px 14px rgba(48, 35, 20, 0.12),
    0 0 0 1px rgba(0, 0, 0, 0.04);
  transition: transform var(--duration-fast) var(--ease-out), box-shadow var(--duration-fast);
}

.grid-cover::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 10px;
  background: linear-gradient(90deg, rgba(0, 0, 0, 0.15), transparent);
  pointer-events: none;
}

.explore-item-grid:hover .grid-cover {
  transform: translateY(-2px);
  box-shadow:
    0 10px 22px rgba(48, 35, 20, 0.16),
    0 0 0 1px rgba(0, 0, 0, 0.05);
}

.grid-cover img,
.list-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cover-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 10px 8px;
  text-align: center;
  background:
    linear-gradient(155deg, rgba(212, 129, 42, 0.14), rgba(70, 134, 121, 0.08)),
    var(--color-bg-sunken);
}

.fallback-title {
  font-size: 12px;
  font-weight: 700;
  color: var(--color-primary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.3;
}

.fallback-author {
  font-size: 10px;
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.grid-shelf-btn {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 2;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(20, 20, 20, 0.48);
  color: #ffffff;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.22);
  transition: transform var(--duration-fast), background var(--duration-fast);
}

.grid-shelf-btn:hover:not(:disabled) {
  background: var(--color-primary);
  transform: scale(1.06);
}

.grid-shelf-btn.in-shelf {
  background: rgba(82, 196, 26, 0.85);
  border-color: rgba(255, 255, 255, 0.28);
  cursor: default;
}

.grid-shelf-btn svg {
  width: 13px;
  height: 13px;
}

.grid-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.grid-title {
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

.grid-sub {
  margin: 0;
  font-size: 11px;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ─── Compact List Mode ─── */
.explore-item-list {
  display: flex;
  align-items: stretch;
  gap: 12px;
  padding: 11px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-elevated);
  cursor: pointer;
  transition: background var(--duration-fast), box-shadow var(--duration-fast);
}

.explore-item-list:hover {
  background: var(--color-bg-elevated);
  box-shadow: var(--shadow-sm);
}

.list-cover {
  position: relative;
  width: 64px;
  height: 86px;
  flex-shrink: 0;
  border-radius: 6px;
  overflow: hidden;
  background: var(--color-bg-sunken);
  box-shadow: 0 4px 10px rgba(48, 35, 20, 0.12);
}

.list-cover::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 8px;
  background: linear-gradient(90deg, rgba(0, 0, 0, 0.14), transparent);
  pointer-events: none;
}

.list-fallback {
  padding: 6px 4px;
}

.list-fallback .fallback-title {
  font-size: 11px;
}

.list-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 4px;
}

.list-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.list-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.list-shelf-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 9px;
  border-radius: var(--radius-full);
  background: var(--color-primary-bg);
  color: var(--color-primary);
  font-size: 11.5px;
  font-weight: 600;
  flex-shrink: 0;
  transition: background var(--duration-fast), color var(--duration-fast);
}

.list-shelf-pill:hover:not(:disabled) {
  background: var(--color-primary);
  color: #ffffff;
}

.list-shelf-pill.in-shelf {
  background: var(--color-bg-sunken);
  color: var(--color-text-tertiary);
  cursor: default;
}

.list-shelf-pill svg {
  width: 11px;
  height: 11px;
}

.list-summary {
  margin: 0;
  font-size: 12.5px;
  color: var(--color-text-secondary);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.list-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.list-meta-text {
  font-size: 11.5px;
  color: var(--color-text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.list-source-tag {
  font-size: 11px;
  color: var(--color-text-tertiary);
  background: var(--color-bg-sunken);
  padding: 1px 7px;
  border-radius: var(--radius-full);
  max-width: 120px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex-shrink: 0;
}

@media (max-width: 768px) {
  .explore-item-list {
    gap: 13px;
    padding: 12px 14px;
    border-radius: 12px;
    box-shadow: 0 1px 4px rgba(39, 32, 22, 0.05);
  }

  .list-cover {
    width: 74px;
    height: 100px;
    border-radius: 7px;
  }

  .list-body {
    gap: 6px;
  }

  .list-title {
    font-size: 16px;
  }

  .list-shelf-pill {
    height: 26px;
    padding: 0 10px;
    font-size: 12px;
  }

  .list-summary {
    font-size: 13px;
    line-height: 1.5;
  }

  .list-meta-text {
    font-size: 12px;
  }

  .list-source-tag {
    font-size: 11.5px;
  }
}
</style>
