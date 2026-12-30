<template>
  <!-- 4-Layout Picker Sheet / Dialog -->
  <Teleport to="body">
    <Transition name="sheet-fade">
      <div v-if="layoutOpen" class="menu-overlay" @click="$emit('update:layoutOpen', false)"></div>
    </Transition>
    <Transition name="sheet-pop">
      <div v-if="layoutOpen" class="menu-sheet" role="dialog" aria-label="选择书架布局">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h3>书架布局</h3>
          <button
            type="button"
            class="sheet-close-btn"
            aria-label="关闭"
            @click="$emit('update:layoutOpen', false)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="layout-options">
          <button
            v-for="opt in layoutOptions"
            :key="opt.value"
            type="button"
            class="layout-option"
            :class="{ active: currentLayout === opt.value }"
            @click="selectLayout(opt.value)"
          >
            <span class="layout-icon" aria-hidden="true">
              <!-- 精致列表 -->
              <svg v-if="opt.value === 'list'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <rect x="3" y="4" width="5" height="7" rx="1" />
                <line x1="11" y1="6" x2="21" y2="6" />
                <line x1="11" y1="9.5" x2="18" y2="9.5" />
                <rect x="3" y="13" width="5" height="7" rx="1" />
                <line x1="11" y1="15" x2="21" y2="15" />
                <line x1="11" y1="18.5" x2="17" y2="18.5" />
              </svg>
              <!-- 三列书墙 -->
              <svg v-else-if="opt.value === 'grid-3'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <rect x="3" y="4" width="4.5" height="7" rx="1" />
                <rect x="9.75" y="4" width="4.5" height="7" rx="1" />
                <rect x="16.5" y="4" width="4.5" height="7" rx="1" />
                <rect x="3" y="13.5" width="4.5" height="7" rx="1" />
                <rect x="9.75" y="13.5" width="4.5" height="7" rx="1" />
                <rect x="16.5" y="13.5" width="4.5" height="7" rx="1" />
              </svg>
              <!-- 四列书墙 -->
              <svg v-else-if="opt.value === 'grid-4'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                <rect x="2.5" y="4" width="3.5" height="6.5" rx="0.8" />
                <rect x="7.8" y="4" width="3.5" height="6.5" rx="0.8" />
                <rect x="13.1" y="4" width="3.5" height="6.5" rx="0.8" />
                <rect x="18.4" y="4" width="3.5" height="6.5" rx="0.8" />
                <rect x="2.5" y="13.5" width="3.5" height="6.5" rx="0.8" />
                <rect x="7.8" y="13.5" width="3.5" height="6.5" rx="0.8" />
                <rect x="13.1" y="13.5" width="3.5" height="6.5" rx="0.8" />
                <rect x="18.4" y="13.5" width="3.5" height="6.5" rx="0.8" />
              </svg>
              <!-- 极简列表 -->
              <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="10" x2="15" y2="10" />
                <line x1="4" y1="14.5" x2="20" y2="14.5" />
                <line x1="4" y1="18.5" x2="14" y2="18.5" />
              </svg>
            </span>

            <span class="layout-info">
              <span class="layout-title">{{ opt.label }}</span>
              <span class="layout-desc">{{ opt.desc }}</span>
            </span>

            <svg
              v-if="currentLayout === opt.value"
              class="layout-check"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>

  <!-- Sort Picker Sheet / Dialog -->
  <Teleport to="body">
    <Transition name="sheet-fade">
      <div v-if="sortOpen" class="menu-overlay" @click="$emit('update:sortOpen', false)"></div>
    </Transition>
    <Transition name="sheet-pop">
      <div v-if="sortOpen" class="menu-sheet" role="dialog" aria-label="选择书架排序">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h3>书架排序</h3>
          <button
            type="button"
            class="sheet-close-btn"
            aria-label="关闭"
            @click="$emit('update:sortOpen', false)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="layout-options">
          <button
            v-for="opt in sortOptions"
            :key="opt.value"
            type="button"
            class="layout-option"
            :class="{ active: currentSort === opt.value }"
            @click="selectSort(opt.value)"
          >
            <span class="layout-icon" aria-hidden="true">
              <!-- 最近阅读 -->
              <svg v-if="opt.value === 'recent'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
                <circle cx="12" cy="12" r="9" />
                <polyline points="12 7 12 12 15.5 14" />
              </svg>
              <!-- 最近更新 -->
              <svg v-else-if="opt.value === 'updated'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
                <path d="M12 2v4" />
                <path d="M12 18v4" />
                <path d="m4.93 4.93 2.83 2.83" />
                <path d="m16.24 16.24 2.83 2.83" />
                <path d="M2 12h4" />
                <path d="M18 12h4" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <!-- 按书名 -->
              <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
                <path d="M3 6h10" />
                <path d="M3 12h7" />
                <path d="M3 18h10" />
                <path d="m16 14 3 4 3-4" />
                <path d="M19 6v12" />
              </svg>
            </span>

            <span class="layout-info">
              <span class="layout-title">{{ opt.label }}</span>
              <span class="layout-desc">{{ opt.desc }}</span>
            </span>

            <svg
              v-if="currentSort === opt.value"
              class="layout-check"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>

  <!-- Mobile More Actions Sheet -->
  <Teleport to="body">
    <Transition name="sheet-fade">
      <div v-if="moreOpen" class="menu-overlay" @click="$emit('update:moreOpen', false)"></div>
    </Transition>
    <Transition name="sheet-pop">
      <div v-if="moreOpen" class="menu-sheet" role="dialog" aria-label="书架更多操作">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h3>书架管理</h3>
          <button
            type="button"
            class="sheet-close-btn"
            aria-label="关闭"
            @click="$emit('update:moreOpen', false)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="more-actions-list">
          <button type="button" class="more-action-item" @click="triggerAction('edit')">
            <span class="action-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </span>
            <span class="action-text">
              <span class="action-title">批量编辑</span>
              <span class="action-desc">批量移动分组或移除书籍</span>
            </span>
          </button>

          <button type="button" class="more-action-item" :disabled="uploading" @click="triggerAction('upload')">
            <span class="action-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 3v12" />
                <path d="m7 8 5-5 5 5" />
                <path d="M5 21h14" />
              </svg>
            </span>
            <span class="action-text">
              <span class="action-title">{{ uploading ? '正在上传...' : '上传本地书籍' }}</span>
              <span class="action-desc">支持 TXT / EPUB / PDF / MOBI</span>
            </span>
          </button>

          <button type="button" class="more-action-item" @click="triggerAction('groups')">
            <span class="action-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 7h6l2 2h8v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
                <path d="M8 13h8" />
              </svg>
            </span>
            <span class="action-text">
              <span class="action-title">分组管理</span>
              <span class="action-desc">新增、重命名或整理书架分组</span>
            </span>
          </button>

          <button type="button" class="more-action-item" @click="triggerAction('cache')">
            <span class="action-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <ellipse cx="12" cy="5" rx="8" ry="3" />
                <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
                <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
              </svg>
            </span>
            <span class="action-text">
              <span class="action-title">缓存管理</span>
              <span class="action-desc">查看与清理浏览器离线章节缓存</span>
            </span>
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
export type ShelfLayout = 'list' | 'grid-3' | 'grid-4' | 'minimal'
export type ShelfSortBy = 'recent' | 'updated' | 'name'

defineProps<{
  layoutOpen: boolean
  sortOpen?: boolean
  moreOpen: boolean
  currentLayout: ShelfLayout
  currentSort?: ShelfSortBy
  uploading?: boolean
}>()

const emit = defineEmits<{
  'update:layoutOpen': [value: boolean]
  'update:sortOpen': [value: boolean]
  'update:moreOpen': [value: boolean]
  selectLayout: [layout: ShelfLayout]
  selectSort: [sort: ShelfSortBy]
  edit: []
  upload: []
  groups: []
  cache: []
}>()

const sortOptions: Array<{ value: ShelfSortBy; label: string; desc: string }> = [
  { value: 'recent', label: '最近阅读', desc: '按最近一次阅读时间倒序排列' },
  { value: 'updated', label: '最近更新', desc: '按最新章节更新时间与未读数优先排列' },
  { value: 'name', label: '书名排序', desc: '按书名拼音 / 字母顺序排列，方便查找' },
]

const layoutOptions: Array<{ value: ShelfLayout; label: string; desc: string }> = [
  { value: 'list', label: '精致列表', desc: '封面 + 进度与最新章节，信息全面' },
  { value: 'grid-3', label: '三列书墙', desc: '3 列立体封面墙，经典沉浸式陈列' },
  { value: 'grid-4', label: '四列紧凑书墙', desc: '4 列高密度封面墙，藏书量大首选' },
  { value: 'minimal', label: '极简文字列表', desc: '无封面紧凑文字行，一屏快速定位' },
]

function selectLayout(layout: ShelfLayout) {
  emit('selectLayout', layout)
  emit('update:layoutOpen', false)
}

function selectSort(sort: ShelfSortBy) {
  emit('selectSort', sort)
  emit('update:sortOpen', false)
}

function triggerAction(action: 'edit' | 'upload' | 'groups' | 'cache') {
  emit('update:moreOpen', false)
  if (action === 'edit') emit('edit')
  else if (action === 'upload') emit('upload')
  else if (action === 'groups') emit('groups')
  else emit('cache')
}
</script>

<style scoped>
.menu-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(3px);
  z-index: var(--z-overlay);
}

.menu-sheet {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: min(380px, calc(100vw - 32px));
  background: var(--color-bg-elevated);
  border-radius: 20px;
  padding: 16px 16px 18px;
  box-shadow: var(--shadow-xl);
  z-index: var(--z-modal);
}

.sheet-handle {
  display: none;
  width: 36px;
  height: 4px;
  border-radius: var(--radius-full);
  background: var(--color-border);
  margin: 0 auto 10px;
}

.sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 12px;
}

.sheet-header h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--color-text);
}

.sheet-close-btn {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-tertiary);
  transition: background var(--duration-fast), color var(--duration-fast);
}

.sheet-close-btn:hover {
  background: var(--color-bg-hover);
  color: var(--color-text);
}

.sheet-close-btn svg {
  width: 16px;
  height: 16px;
}

.layout-options,
.more-actions-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.layout-option,
.more-action-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 12px;
  border-radius: var(--radius-lg);
  text-align: left;
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
  transition: background var(--duration-fast), border-color var(--duration-fast);
}

.layout-option:hover,
.more-action-item:hover:not(:disabled) {
  background: var(--color-bg-hover);
}

.more-action-item:disabled {
  opacity: 0.55;
  cursor: wait;
}

.layout-option.active {
  background: var(--color-primary-bg);
  border-color: var(--color-primary-border);
}

.layout-icon,
.action-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-bg-sunken);
  color: var(--color-text-secondary);
  flex-shrink: 0;
}

.layout-option.active .layout-icon {
  background: rgba(212, 129, 42, 0.16);
  color: var(--color-primary);
}

.layout-icon svg,
.action-icon svg {
  width: 19px;
  height: 19px;
}

.layout-info,
.action-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.layout-title,
.action-title {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--color-text);
}

.layout-option.active .layout-title {
  color: var(--color-primary);
}

.layout-desc,
.action-desc {
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.layout-check {
  width: 18px;
  height: 18px;
  color: var(--color-primary);
  flex-shrink: 0;
}

/* Transitions */
.sheet-fade-enter-active,
.sheet-fade-leave-active {
  transition: opacity 180ms ease;
}

.sheet-fade-enter-from,
.sheet-fade-leave-to {
  opacity: 0;
}

.sheet-pop-enter-active,
.sheet-pop-leave-active {
  transition: opacity 180ms ease, transform 220ms var(--ease-out);
}

.sheet-pop-enter-from,
.sheet-pop-leave-to {
  opacity: 0;
  transform: translate(-50%, -46%) scale(0.96);
}

@media (max-width: 640px) {
  .menu-sheet {
    left: 0;
    right: 0;
    top: auto;
    bottom: 0;
    transform: none;
    width: 100%;
    border-radius: 22px 22px 0 0;
    padding: 10px 16px calc(16px + var(--safe-area-bottom));
  }

  .sheet-handle {
    display: block;
  }

  .sheet-close-btn {
    display: none;
  }

  .sheet-pop-enter-from,
  .sheet-pop-leave-to {
    opacity: 1;
    transform: translateY(100%);
  }
}
</style>
