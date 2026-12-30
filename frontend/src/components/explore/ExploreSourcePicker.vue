<template>
  <div ref="pickerRef" class="explore-source-picker">
    <button
      v-if="sources.length > 0"
      type="button"
      class="picker-trigger"
      :class="{ open: isOpen }"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      @click="toggleOpen"
    >
      <span class="trigger-icon" aria-hidden="true">
        <svg v-if="isGlobal" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3a14.5 14.5 0 0 1 0 18 14.5 14.5 0 0 1 0-18Z" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      </span>
      <span class="trigger-label">{{ currentLabel }}</span>
      <svg class="trigger-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
    <span v-else class="no-sources-pill">无可用发现书源</span>

    <!-- Desktop dropdown -->
    <Transition name="dropdown">
      <div v-if="isOpen && !isMobile" class="desktop-dropdown" role="listbox">
        <div v-if="sources.length > 6" class="dropdown-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            v-model="keyword"
            type="text"
            placeholder="筛选书源..."
            @click.stop
          />
        </div>
        <div class="options-scroll">
          <button
            v-if="matchesGlobal"
            type="button"
            class="source-option"
            :class="{ active: modelValue === globalSourceUrl }"
            role="option"
            :aria-selected="modelValue === globalSourceUrl"
            @click="selectSource(globalSourceUrl)"
          >
            <span class="option-main">
              <span class="option-badge global">全</span>
              <span class="option-name">全局书海</span>
            </span>
            <svg v-if="modelValue === globalSourceUrl" class="option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </button>
          <button
            v-for="src in filteredSources"
            :key="src.bookSourceUrl"
            type="button"
            class="source-option"
            :class="{ active: modelValue === src.bookSourceUrl }"
            role="option"
            :aria-selected="modelValue === src.bookSourceUrl"
            @click="selectSource(src.bookSourceUrl)"
          >
            <span class="option-main">
              <span class="option-name">{{ src.bookSourceName }}</span>
              <span v-if="src.bookSourceGroup" class="option-group">{{ src.bookSourceGroup }}</span>
            </span>
            <svg v-if="modelValue === src.bookSourceUrl" class="option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </button>
          <div v-if="!matchesGlobal && filteredSources.length === 0" class="empty-filter">
            未找到匹配书源
          </div>
        </div>
      </div>
    </Transition>

    <!-- Mobile Bottom Sheet -->
    <Teleport to="body">
      <Transition name="sheet-fade">
        <div v-if="isOpen && isMobile" class="sheet-overlay" @click="close"></div>
      </Transition>
      <Transition name="sheet-up">
        <div v-if="isOpen && isMobile" class="mobile-sheet" role="dialog" aria-label="选择发现书源">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <h3>切换书源</h3>
            <span class="sheet-count">{{ sources.length + 1 }} 个可用</span>
          </div>
          <div v-if="sources.length > 5" class="sheet-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              v-model="keyword"
              type="text"
              placeholder="搜索书源名称或分组..."
            />
          </div>
          <div class="sheet-list" role="listbox">
            <button
              v-if="matchesGlobal"
              type="button"
              class="source-option sheet-option"
              :class="{ active: modelValue === globalSourceUrl }"
              @click="selectSource(globalSourceUrl)"
            >
              <span class="option-main">
                <span class="option-badge global">全</span>
                <span class="option-name">全局书海</span>
              </span>
              <svg v-if="modelValue === globalSourceUrl" class="option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </button>
            <button
              v-for="src in filteredSources"
              :key="src.bookSourceUrl"
              type="button"
              class="source-option sheet-option"
              :class="{ active: modelValue === src.bookSourceUrl }"
              @click="selectSource(src.bookSourceUrl)"
            >
              <span class="option-main">
                <span class="option-name">{{ src.bookSourceName }}</span>
                <span v-if="src.bookSourceGroup" class="option-group">{{ src.bookSourceGroup }}</span>
              </span>
              <svg v-if="modelValue === src.bookSourceUrl" class="option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </button>
            <div v-if="!matchesGlobal && filteredSources.length === 0" class="empty-filter">
              未找到匹配书源
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { BookSource } from '../../types'

const props = defineProps<{
  modelValue: string
  sources: BookSource[]
  globalSourceUrl: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const pickerRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const keyword = ref('')
const isMobile = ref(typeof window !== 'undefined' ? window.innerWidth <= 768 : false)

const isGlobal = computed(() => props.modelValue === props.globalSourceUrl)

const currentLabel = computed(() => {
  if (isGlobal.value) return '全局书海'
  const found = props.sources.find((s) => s.bookSourceUrl === props.modelValue)
  return found?.bookSourceName || '选择书源'
})

const normalizedKeyword = computed(() => keyword.value.trim().toLowerCase())

const matchesGlobal = computed(() => {
  if (!normalizedKeyword.value) return true
  return '全局书海'.includes(normalizedKeyword.value)
})

const filteredSources = computed(() => {
  const q = normalizedKeyword.value
  if (!q) return props.sources
  return props.sources.filter(
    (s) =>
      s.bookSourceName.toLowerCase().includes(q) ||
      (s.bookSourceGroup && s.bookSourceGroup.toLowerCase().includes(q)),
  )
})

function toggleOpen() {
  isOpen.value = !isOpen.value
  if (!isOpen.value) {
    keyword.value = ''
  }
}

function close() {
  isOpen.value = false
  keyword.value = ''
}

function selectSource(url: string) {
  emit('update:modelValue', url)
  close()
}

function handleOutsideClick(e: MouseEvent) {
  if (!isOpen.value || isMobile.value) return
  if (pickerRef.value && !pickerRef.value.contains(e.target as Node)) {
    close()
  }
}

function handleResize() {
  isMobile.value = window.innerWidth <= 768
}

onMounted(() => {
  document.addEventListener('click', handleOutsideClick)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  document.removeEventListener('click', handleOutsideClick)
  window.removeEventListener('resize', handleResize)
})
</script>

<style scoped>
.explore-source-picker {
  position: relative;
  min-width: 0;
  max-width: 100%;
}

.picker-trigger {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  max-width: 100%;
  padding: 0 12px 0 11px;
  border-radius: var(--radius-full);
  background: var(--color-bg-sunken);
  color: var(--color-text);
  font-size: 14px;
  font-weight: 600;
  border: none;
  cursor: pointer;
  transition: background var(--duration-fast), color var(--duration-fast);
}

.picker-trigger:hover {
  background: var(--color-bg-active);
}

.picker-trigger.open .trigger-chevron {
  transform: rotate(180deg);
}

.trigger-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--color-primary);
  flex-shrink: 0;
}

.trigger-icon svg {
  width: 15px;
  height: 15px;
}

.trigger-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
}

.trigger-chevron {
  width: 14px;
  height: 14px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
  transition: transform var(--duration-fast);
}

.no-sources-pill {
  display: inline-flex;
  align-items: center;
  height: 34px;
  padding: 0 12px;
  border-radius: var(--radius-full);
  background: var(--color-bg-sunken);
  color: var(--color-text-tertiary);
  font-size: 13px;
}

/* Desktop dropdown */
.desktop-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  width: 272px;
  max-height: 360px;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  z-index: var(--z-dropdown);
  overflow: hidden;
}

.dropdown-search,
.sheet-search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  margin: 8px 10px 4px;
  border-radius: var(--radius-md);
  background: var(--color-bg-sunken);
}

.dropdown-search svg,
.sheet-search svg {
  width: 14px;
  height: 14px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.dropdown-search input,
.sheet-search input {
  width: 100%;
  border: none;
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  outline: none;
}

.options-scroll {
  overflow-y: auto;
  padding: 6px;
}

.source-option {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 10px;
  border-radius: var(--radius-md);
  font-size: 13.5px;
  color: var(--color-text);
  text-align: left;
  transition: background var(--duration-fast), color var(--duration-fast);
}

.source-option:hover {
  background: var(--color-bg-hover);
}

.source-option.active {
  background: var(--color-primary-bg);
  color: var(--color-primary);
  font-weight: 600;
}

.option-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.option-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
}

.option-badge.global {
  background: var(--color-primary-bg);
  color: var(--color-primary);
}

.option-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.option-group {
  font-size: 11px;
  color: var(--color-text-tertiary);
  background: var(--color-bg-sunken);
  padding: 1px 6px;
  border-radius: var(--radius-full);
  flex-shrink: 0;
}

.option-check {
  width: 16px;
  height: 16px;
  color: var(--color-primary);
  flex-shrink: 0;
}

.empty-filter {
  padding: 20px 12px;
  text-align: center;
  font-size: 13px;
  color: var(--color-text-tertiary);
}

/* Mobile Bottom Sheet */
.sheet-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(3px);
  z-index: var(--z-overlay);
}

.mobile-sheet {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  max-height: 70dvh;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-elevated);
  border-radius: 20px 20px 0 0;
  padding-bottom: calc(12px + var(--safe-area-bottom));
  box-shadow: var(--shadow-xl);
  z-index: var(--z-modal);
}

.sheet-handle {
  width: 36px;
  height: 4px;
  border-radius: var(--radius-full);
  background: var(--color-border);
  margin: 10px auto 6px;
}

.sheet-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 6px 18px 8px;
}

.sheet-header h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-text);
}

.sheet-count {
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.sheet-search {
  margin: 4px 16px 8px;
}

.sheet-list {
  flex: 1;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 4px 12px 8px;
}

.sheet-option {
  padding: 12px 12px;
  font-size: 14.5px;
}

/* Transitions */
.dropdown-enter-active,
.dropdown-leave-active {
  transition: opacity 150ms ease, transform 150ms var(--ease-out);
}

.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}

.sheet-fade-enter-active,
.sheet-fade-leave-active {
  transition: opacity 200ms ease;
}

.sheet-fade-enter-from,
.sheet-fade-leave-to {
  opacity: 0;
}

.sheet-up-enter-active,
.sheet-up-leave-active {
  transition: transform 240ms var(--ease-out);
}

.sheet-up-enter-from,
.sheet-up-leave-to {
  transform: translateY(100%);
}

@media (max-width: 768px) {
  .trigger-label {
    max-width: 175px;
  }
}
</style>
