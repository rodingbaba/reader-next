<template>
  <div class="read-settings" :style="{ background: theme.popup, color: theme.fontColor }">
    <div class="settings-header">
      <h3 class="settings-title">设置</h3>
      <button class="reset-btn" @click="store.resetConfig()">重置为默认配置</button>
    </div>
    <div class="settings-sep"></div>

    <div class="settings-body">
      <!-- 阅读主题 -->
      <div class="setting-row">
        <label>阅读主题</label>
        <div class="theme-swatches">
          <button
            v-for="(t, i) in themePresets"
            :key="i"
            class="swatch"
            :class="{ active: store.themeIndex === i && !store.isNight }"
            :style="{ background: t.body }"
            :title="t.name"
            @click="store.setThemeIndex(i)"
          >
            <svg v-if="store.themeIndex === i && !store.isNight" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6 9 17l-5-5" /></svg>
          </button>
          <button
            class="swatch custom-swatch"
            :class="{ active: store.themeIndex === CUSTOM_THEME_INDEX && !store.isNight }"
            :style="{ background: config.customTheme.body }"
            :title="store.themeIndex === CUSTOM_THEME_INDEX && !store.isNight ? (showCustomPanel ? '点击收起自定义配色' : '点击展开自定义配色') : '自定义配色'"
            @click="handleCustomSwatchClick"
          >
            <svg v-if="store.themeIndex === CUSTOM_THEME_INDEX && !store.isNight" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6 9 17l-5-5" /></svg>
            <span v-else class="custom-badge-icon">🎨</span>
          </button>
        </div>
      </div>

      <!-- 自定义配色调节面板 -->
      <Transition name="fade">
        <div v-if="store.themeIndex === CUSTOM_THEME_INDEX && !store.isNight && showCustomPanel" class="custom-theme-card">
          <div class="custom-theme-header">
            <span class="custom-card-title">自定义配色</span>
            <button type="button" class="custom-collapse-btn" title="收起自定义设置" @click="setCustomPanelVisible(false)">
              收起
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m18 15-6-6-6 6"/></svg>
            </button>
          </div>

          <!-- 背景色单行/折行 -->
          <div class="custom-row">
            <span class="custom-row-label">背景色</span>
            <div class="custom-row-options">
              <button
                v-for="c in quickBgColors"
                :key="c.value"
                type="button"
                class="quick-color-pill"
                :class="{ selected: config.customTheme.body.toLowerCase() === c.value.toLowerCase() }"
                :style="{ background: c.value, color: c.textColor }"
                :title="c.name"
                @click="store.updateCustomTheme({ body: c.value })"
              >
                {{ c.name }}
              </button>
              <label class="color-picker-btn" :style="{ backgroundColor: config.customTheme.body }" title="自定义取色">
                <input
                  type="color"
                  class="native-color-input"
                  :value="config.customTheme.body"
                  @input="handleBodyColorChange(($event.target as HTMLInputElement).value)"
                />
                <span class="picker-hex-tag" :style="{ color: config.customTheme.fontColor }">{{ config.customTheme.body.toUpperCase() }}</span>
              </label>
            </div>
          </div>

          <!-- 文字色单行/折行 -->
          <div class="custom-row">
            <span class="custom-row-label">文字色</span>
            <div class="custom-row-options">
              <button
                v-for="c in quickFontColors"
                :key="c.value"
                type="button"
                class="quick-color-pill font-pill"
                :class="{ selected: config.customTheme.fontColor.toLowerCase() === c.value.toLowerCase() }"
                :style="{ background: c.chipColor, color: '#ffffff' }"
                :title="c.name"
                @click="store.updateCustomTheme({ fontColor: c.value })"
              >
                {{ c.name }}
              </button>
              <label class="color-picker-btn" :style="{ backgroundColor: config.customTheme.fontColor }" title="自定义取色">
                <input
                  type="color"
                  class="native-color-input"
                  :value="config.customTheme.fontColor"
                  @input="handleFontColorChange(($event.target as HTMLInputElement).value)"
                />
                <span class="picker-hex-tag" :style="{ color: '#ffffff' }">{{ config.customTheme.fontColor.toUpperCase() }}</span>
              </label>
            </div>
          </div>

          <div class="custom-theme-footer">
            <button type="button" class="custom-reset-btn" @click="resetCustomColors">
              恢复默认配色
            </button>
          </div>
        </div>
      </Transition>

      <!-- 正文字体 -->
      <div class="setting-row">
        <label>正文字体</label>
        <div class="btn-group">
          <button
            v-for="f in fontPresets"
            :key="f.value"
            class="opt-btn"
            :class="{ active: config.fontFamily === f.value }"
            @click="store.updateConfig('fontFamily', f.value)"
          >{{ f.label }}</button>
        </div>
      </div>

      <!-- 简繁转换 -->
      <div class="setting-row">
        <label>简繁转换</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: config.chineseMode === 'simplified' }" @click="store.updateConfig('chineseMode', 'simplified')">简体</button>
          <button class="opt-btn" :class="{ active: config.chineseMode === 'traditional' }" @click="store.updateConfig('chineseMode', 'traditional')">繁体</button>
        </div>
      </div>

      <div class="settings-sep"></div>
      <!-- 预加载 -->
      <div class="setting-row">
        <label>&#x9884;&#x52A0;&#x8F7D;</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: config.enablePreload }" @click="store.updateConfig('enablePreload', true)">&#x5F00;&#x542F;</button>
          <button class="opt-btn" :class="{ active: !config.enablePreload }" @click="store.updateConfig('enablePreload', false)">&#x5173;&#x95ED;</button>
        </div>
      </div>

      <!-- 字体大小 -->
      <div class="setting-row">
        <label>字体大小</label>
        <div class="stepper">
          <button class="step-btn" @click="step('fontSize', -1, 12, 32)">A-</button>
          <span class="step-val">{{ config.fontSize }}</span>
          <button class="step-btn" @click="step('fontSize', 1, 12, 32)">A+</button>
        </div>
      </div>

      <!-- 字体粗细 -->
      <div class="setting-row">
        <label>字体粗细</label>
        <div class="stepper">
          <button class="step-btn" @click="step('fontWeight', -100, 100, 900)">—</button>
          <span class="step-val">{{ config.fontWeight }}</span>
          <button class="step-btn" @click="step('fontWeight', 100, 100, 900)">+</button>
        </div>
      </div>

      <!-- 段落行高 -->
      <div class="setting-row">
        <label>段落行高</label>
        <div class="stepper">
          <button class="step-btn" @click="stepFloat('lineHeight', -0.1, 1.0, 3.0)">—</button>
          <span class="step-val">{{ config.lineHeight.toFixed(1) }}</span>
          <button class="step-btn" @click="stepFloat('lineHeight', 0.1, 1.0, 3.0)">+</button>
        </div>
      </div>

      <!-- 段落间距 -->
      <div class="setting-row">
        <label>段落间距</label>
        <div class="stepper">
          <button class="step-btn" @click="stepFloat('paragraphSpacing', -0.1, 0, 2.0)">—</button>
          <span class="step-val">{{ config.paragraphSpacing.toFixed(1) }}</span>
          <button class="step-btn" @click="stepFloat('paragraphSpacing', 0.1, 0, 2.0)">+</button>
        </div>
      </div>

      <div class="setting-row">
        <label>首行缩进</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: config.firstLineIndent }" @click="store.updateConfig('firstLineIndent', true)">开启</button>
          <button class="opt-btn" :class="{ active: !config.firstLineIndent }" @click="store.updateConfig('firstLineIndent', false)">关闭</button>
        </div>
      </div>

      <!-- 页面边距 -->
      <template v-if="config.readMethod === '左右翻页'">
        <div class="setting-row">
          <label>页面上边距</label>
          <div class="stepper">
            <button class="step-btn" @click="step('marginTop', -2, 0, 100)">—</button>
            <span class="step-val">{{ config.marginTop }}</span>
            <button class="step-btn" @click="step('marginTop', 2, 0, 100)">+</button>
          </div>
        </div>

        <div class="setting-row">
          <label>页面下边距</label>
          <div class="stepper">
            <button class="step-btn" @click="step('marginBottom', -2, 0, 100)">—</button>
            <span class="step-val">{{ config.marginBottom }}</span>
            <button class="step-btn" @click="step('marginBottom', 2, 0, 100)">+</button>
          </div>
        </div>
      </template>

      <div class="setting-row">
        <label>页面左边距</label>
        <div class="stepper">
          <button class="step-btn" @click="step('marginLeft', -2, 0, 100)">—</button>
          <span class="step-val">{{ config.marginLeft }}</span>
          <button class="step-btn" @click="step('marginLeft', 2, 0, 100)">+</button>
        </div>
      </div>

      <div class="setting-row">
        <label>页面右边距</label>
        <div class="stepper">
          <button class="step-btn" @click="step('marginRight', -2, 0, 100)">—</button>
          <span class="step-val">{{ config.marginRight }}</span>
          <button class="step-btn" @click="step('marginRight', 2, 0, 100)">+</button>
        </div>
      </div>

      <!-- 页面宽度 -->
      <div class="setting-row">
        <label>页面宽度</label>
        <div class="stepper">
          <button class="step-btn" @click="step('pageWidth', -50, 400, 1200)">目-</button>
          <span class="step-val">{{ config.pageWidth }}</span>
          <button class="step-btn" @click="step('pageWidth', 50, 400, 1200)">目+</button>
        </div>
      </div>

      <div class="settings-sep"></div>

      <!-- 翻页方式 -->
      <div class="setting-row">
        <label>翻页方式</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: config.readMethod === '上下滑动' }" @click="store.updateConfig('readMethod', '上下滑动')">上下滑动</button>
          <button class="opt-btn" :class="{ active: config.readMethod === '左右翻页' }" @click="store.updateConfig('readMethod', '左右翻页')">左右翻页</button>
          <button class="opt-btn" :class="{ active: config.readMethod === '上下滚动' }" @click="store.updateConfig('readMethod', '上下滚动')">上下滚动</button>
          <button class="opt-btn" :class="{ active: config.readMethod === '上下滚动2' }" @click="store.updateConfig('readMethod', '上下滚动2')">上下滚动2</button>
        </div>
      </div>

      <!-- 动画时长 -->
      <div class="setting-row">
        <label>动画时长</label>
        <div class="stepper">
          <button class="step-btn" @click="step('animateDuration', -50, 0, 1000)">—</button>
          <span class="step-val">{{ config.animateDuration }}</span>
          <button class="step-btn" @click="step('animateDuration', 50, 0, 1000)">+</button>
        </div>
      </div>

      <!-- 自动阅读 -->
      <div class="setting-row">
        <label>自动阅读</label>
        <button 
          class="opt-btn wide" 
          :class="{ active: store.isAutoScrolling }"
          @click="store.isAutoScrolling = !store.isAutoScrolling"
        >
          {{ store.isAutoScrolling ? '停止滚动' : '开启自动平滑滚动' }}
        </button>
      </div>

      <!-- 自动翻页模式 -->
      <div class="setting-row">
        <label>滚动方式</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: config.autoPageMode === 'pixel' }" @click="store.updateConfig('autoPageMode', 'pixel')">像素滚动</button>
          <button class="opt-btn" :class="{ active: config.autoPageMode === 'paragraph' }" @click="store.updateConfig('autoPageMode', 'paragraph')">段落滚动</button>
        </div>
      </div>

      <!-- 滚动像素 -->
      <div class="setting-row">
        <label>滚动像素</label>
        <div class="stepper">
          <button class="step-btn" @click="step('scrollPixel', -1, 1, 10)">—</button>
          <span class="step-val">{{ config.scrollPixel }}</span>
          <button class="step-btn" @click="step('scrollPixel', 1, 1, 10)">+</button>
        </div>
      </div>

      <!-- 滚动速度 -->
      <div class="setting-row">
        <label>垂直速度</label>
        <div class="stepper">
          <button class="step-btn" @click="step('pageSpeed', -100, 100, 5000)">—</button>
          <span class="step-val">{{ config.pageSpeed }}</span>
          <button class="step-btn" @click="step('pageSpeed', 100, 100, 5000)">+</button>
        </div>
      </div>

      <!-- 点击翻页 (全屏热区) -->
      <div class="setting-row">
        <label>点击翻页</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: config.clickAction === 'auto' }" @click="store.updateConfig('clickAction', 'auto')">自动翻页</button>
          <button class="opt-btn" :class="{ active: config.clickAction === 'fullscreen_next' }" @click="store.updateConfig('clickAction', 'fullscreen_next')">全屏下一页</button>
          <button class="opt-btn" :class="{ active: config.clickAction === 'next' }" @click="store.updateConfig('clickAction', 'next')">仅下滚</button>
          <button class="opt-btn" :class="{ active: config.clickAction === 'none' }" @click="store.updateConfig('clickAction', 'none')">禁用</button>
        </div>
      </div>

      <!-- 选择文字 -->
      <div class="setting-row">
        <label>选择文字</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: config.selectAction === 'popup' }" @click="store.updateConfig('selectAction', 'popup')">操作弹窗</button>
          <button class="opt-btn" :class="{ active: config.selectAction === 'ignore' }" @click="store.updateConfig('selectAction', 'ignore')">忽略</button>
        </div>
      </div>

      <div class="settings-sep"></div>

      <!-- 朗读引擎 -->
      <div class="setting-row">
        <label>朗读引擎</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: store.speechConfig.provider === 'system' }" @click="store.setSpeechProvider('system')">系统语音</button>
          <button class="opt-btn" :class="{ active: store.speechConfig.provider === 'openai' }" @click="store.setSpeechProvider('openai')">OpenAI Speech</button>
          <button class="opt-btn" :class="{ active: store.speechConfig.provider === 'http' }" @click="store.setSpeechProvider('http')">HTTP TTS</button>
        </div>
      </div>

      <div v-if="store.speechConfig.provider === 'system'" class="setting-row setting-row-top">
        <label>朗读音源</label>
        <CustomSelect
          :model-value="store.speechConfig.voiceName"
          @change="(e: any) => store.setVoiceName(e as string)"
          :options="[
            { label: '系统默认', value: '' },
            ...store.voiceList.map(v => ({ label: v.name + ' (' + v.lang + ')', value: v.name }))
          ]"
        />
      </div>

      <template v-else-if="store.speechConfig.provider === 'http'">
        <div class="setting-row setting-row-top">
          <label>朗读音源</label>
          <div style="flex: 1; display: flex; flex-direction: column; gap: 8px; min-width: 0;">
            <CustomSelect
              :model-value="store.speechConfig.httpTtsActiveId"
              @change="(e: any) => store.setActiveHttpTtsEngine(e as string)"
              placeholder="请添加 TTS"
              :options="store.speechConfig.httpTtsEngines.map(e => ({ label: e.name, value: e.id }))"
            />
            <div v-if="isAddingHttpTts" class="setting-row setting-row-top" style="flex-direction: column; gap: 8px; align-items: stretch; margin-top: 4px;">
              <input type="text" class="voice-select" v-model="newHttpTtsName" placeholder="名称" />
              <textarea class="voice-select" v-model="newHttpTtsUrl" placeholder="URL" rows="2" style="resize: vertical; font-family: monospace; font-size: 12px;"></textarea>
              <textarea class="voice-select" v-model="newHttpTtsJson" placeholder="粘贴 JSON 配置自动提取" rows="2" style="resize: vertical; font-family: monospace; font-size: 12px;" @input="handleHttpTtsJsonInput"></textarea>
              <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px;">
                <button class="opt-btn" @click="isAddingHttpTts = false">取消</button>
                <button class="opt-btn" @click="saveNewHttpTts" style="color: var(--color-primary)">保存</button>
              </div>
            </div>
            <div v-else style="display: flex; gap: 8px; justify-content: flex-end;">
              <button class="opt-btn" @click="testHttpTts" :disabled="isTestingHttpTts || !store.speechConfig.httpTtsActiveId">测试</button>
              <button class="opt-btn" @click="isAddingHttpTts = true">新增</button>
              <button v-if="store.speechConfig.httpTtsActiveId" class="opt-btn" @click="store.removeHttpTtsEngine(store.speechConfig.httpTtsActiveId)" style="color: var(--color-danger, #e53e3e);">删除</button>
            </div>
          </div>
        </div>

        <div class="setting-hint" v-pre>
          支持类似阅读 3.0 的 URL 写法。<br/>
          可用变量: <code>{{speakText}}</code> (朗读文本), <code>{{speakSpeed}}</code> (朗读语速)<br/>
          例如: <code style="word-break: break-all;">http://192.168.1.1:80/tts?t={{java.encodeURI(speakText)}}&amp;r={{(speakSpeed-50)*2}}</code>
        </div>
      </template>

      <template v-else>
        <div class="setting-row">
          <label>模型来源</label>
          <div class="btn-group">
            <button
              class="opt-btn"
              :class="{ active: store.speechConfig.openaiSource === 'browser' }"
              @click="store.setOpenAISpeechSource('browser')"
            >
              自己配置
            </button>
            <button
              class="opt-btn"
              :class="{ active: store.speechConfig.openaiSource === 'server' }"
              :disabled="serverModelLoaded && !canUseServerModel"
              @click="selectOpenAISpeechSource('server')"
            >
              后端配置
            </button>
          </div>
        </div>

        <template v-if="store.speechConfig.openaiSource === 'browser'">
        <div class="setting-row setting-row-top">
          <label>服务地址</label>
          <input
            class="voice-select"
            type="url"
            :value="store.speechConfig.openaiBaseUrl"
            placeholder="http://localhost:8825"
            @input="store.setOpenAISpeechBaseUrl(($event.target as HTMLInputElement).value)"
          >
        </div>

        <div class="setting-row setting-row-top">
          <label>API Key</label>
          <input
            class="voice-select"
            type="password"
            :value="store.speechConfig.openaiApiKey"
            placeholder="sk-..."
            autocomplete="off"
            @input="store.setOpenAISpeechApiKey(($event.target as HTMLInputElement).value)"
          >
        </div>

        <div class="setting-row setting-row-top">
          <label>语音模型</label>
          <input
            class="voice-select"
            type="text"
            :value="store.speechConfig.openaiModel"
            placeholder="gpt-4o-mini-tts"
            @input="store.setOpenAISpeechModel(($event.target as HTMLInputElement).value)"
          >
        </div>

        <div class="setting-row setting-row-top">
          <label>语音音色</label>
          <input
            class="voice-select"
            type="text"
            :value="store.speechConfig.openaiVoice"
            placeholder="alloy"
            @input="store.setOpenAISpeechVoice(($event.target as HTMLInputElement).value)"
          >
        </div>

        <div class="setting-row setting-row-top">
          <label>音频格式</label>
          <CustomSelect
            :model-value="store.speechConfig.openaiFormat"
            @change="(e: any) => store.setOpenAISpeechFormat(e as 'mp3' | 'wav' | 'opus' | 'flac' | 'pcm')"
            :options="[
              { label: 'mp3', value: 'mp3' },
              { label: 'wav', value: 'wav' },
              { label: 'opus', value: 'opus' },
              { label: 'flac', value: 'flac' },
              { label: 'pcm', value: 'pcm' }
            ]"
          />
        </div>
        </template>

        <div v-else class="server-speech-note">
          <template v-if="canUseServerModel">
            使用管理员配置的 OpenAI Speech 模型、音色和音频格式。请求通过后端代理转发，浏览器不会保存后端 API Key。
          </template>
          <template v-else>
            当前账号没有使用后端模型配置的权限，请让管理员在用户管理中开启“AI 模型”，或切回自己配置。
          </template>
        </div>

        <div class="setting-row setting-row-top">
          <label>请求模式</label>
          <div class="btn-group">
            <button
              class="opt-btn"
              :class="{ active: store.speechConfig.openaiRequestMode === 'chunked' }"
              @click="store.setOpenAISpeechRequestMode('chunked')"
            >
              少字多请求
            </button>
            <button
              class="opt-btn"
              :class="{ active: store.speechConfig.openaiRequestMode === 'merged' }"
              @click="store.setOpenAISpeechRequestMode('merged')"
            >
              多字少请求
            </button>
          </div>
        </div>

        <div class="setting-hint">
          少字多请求会按短句细分并预加载更多片段；多字少请求会合并较短段落，只预加载下一段。
          <template v-if="store.speechConfig.openaiSource === 'browser'">URL 和 Key 仅保存在当前浏览器。</template>
          <template v-else>后端配置由管理员维护，权限不足时朗读请求会失败。</template>
        </div>
      </template>

      <div class="setting-row setting-row-top">
        <label>朗读语速</label>
        <div class="stepper">
          <button class="step-btn" @click="adjustSpeechRate(-0.1)">—</button>
          <span class="step-val">{{ store.speechConfig.speechRate.toFixed(1) }}</span>
          <button class="step-btn" @click="adjustSpeechRate(0.1)">+</button>
        </div>
      </div>

      <div v-if="store.speechConfig.provider === 'system'" class="setting-row">
        <label>朗读音调</label>
        <div class="stepper">
          <button class="step-btn" @click="adjustSpeechPitch(-0.1)">—</button>
          <span class="step-val">{{ store.speechConfig.speechPitch.toFixed(1) }}</span>
          <button class="step-btn" @click="adjustSpeechPitch(0.1)">+</button>
        </div>
      </div>

      <div class="setting-row setting-row-top">
        <label>定时停止</label>
        <div class="btn-group">
          <button class="opt-btn" :class="{ active: store.speechConfig.stopAfterMinutes === 0 }" @click="store.setSpeechStopTimer(0)">关闭</button>
          <button class="opt-btn" :class="{ active: store.speechConfig.stopAfterMinutes === 15 }" @click="store.setSpeechStopTimer(15)">15分钟</button>
          <button class="opt-btn" :class="{ active: store.speechConfig.stopAfterMinutes === 30 }" @click="store.setSpeechStopTimer(30)">30分钟</button>
          <button class="opt-btn" :class="{ active: store.speechConfig.stopAfterMinutes === 60 }" @click="store.setSpeechStopTimer(60)">60分钟</button>
          <button class="opt-btn" :class="{ active: store.speechConfig.stopAfterMinutes === 120 }" @click="store.setSpeechStopTimer(120)">120分钟</button>
        </div>
      </div>

      <div class="settings-sep"></div>

      <!-- 更多操作 -->
      <div class="setting-row">
        <label>离线缓存</label>
        <button class="opt-btn wide" @click="store.openPanel('cache', 'settings')">批量缓存章节</button>
      </div>

      <div class="setting-row">
        <label>内容净化</label>
        <button class="opt-btn wide" @click="store.openPanel('rule', 'settings')">管理净化规则</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CustomSelect from "../CustomSelect.vue"
import { useReaderStore, themePresets, fontPresets, CUSTOM_THEME_INDEX } from '../../stores/reader'
import { useAiBookStore } from '../../stores/aiBook'
import { useAppStore } from '../../stores/app'

const store = useReaderStore()
const aiBookStore = useAiBookStore()
const appStore = useAppStore()
const config = computed(() => store.config)
const theme = computed(() => store.currentTheme)

const quickBgColors = [
  { name: '羊皮纸', value: '#dbcfb6', textColor: '#2c2219' },
  { name: '暖杏黄', value: '#f5e6ce', textColor: '#5b4636' },
  { name: '豆沙绿', value: '#e0f0e8', textColor: '#2d4a3e' },
]

const quickFontColors = [
  { name: '羊皮纸墨', value: '#2c2219', chipColor: '#2c2219' },
  { name: '炭灰黑', value: '#222222', chipColor: '#222222' },
  { name: '复古泛棕', value: '#5b4636', chipColor: '#5b4636' },
]

import {
  getDeviceProfile,
  readProfileStorage,
  writeProfileStorage,
  type DeviceProfile,
} from '../../utils/deviceProfile'
import {
  PREF_STORAGE_KEYS,
  queueUserPreferencesPatch,
  subscribePreferencesSynced,
} from '../../utils/userPreferencesSync'

const CUSTOM_THEME_PANEL_KEY = 'reader_custom_theme_panel_expanded'

function getInitialCustomPanelState(profile: DeviceProfile = getDeviceProfile()): boolean {
  try {
    const saved = readProfileStorage(
      PREF_STORAGE_KEYS.customThemePanelBase,
      profile,
      profile === getDeviceProfile() ? CUSTOM_THEME_PANEL_KEY : undefined,
    )
    if (saved !== null) {
      return saved === 'true'
    }
    return false
  } catch {
    return false
  }
}

const showCustomPanel = ref(getInitialCustomPanelState())

function setCustomPanelVisible(visible: boolean) {
  const profile = getDeviceProfile()
  showCustomPanel.value = visible
  writeProfileStorage(PREF_STORAGE_KEYS.customThemePanelBase, String(visible), profile, CUSTOM_THEME_PANEL_KEY)
  queueUserPreferencesPatch({
    profiles: {
      [profile]: {
        reader: {
          customThemePanelExpanded: visible,
        },
      },
    },
  })
}

subscribePreferencesSynced(() => {
  showCustomPanel.value = getInitialCustomPanelState(getDeviceProfile())
})

function handleCustomSwatchClick() {
  if (store.themeIndex === CUSTOM_THEME_INDEX && !store.isNight) {
    setCustomPanelVisible(!showCustomPanel.value)
  } else {
    store.setThemeIndex(CUSTOM_THEME_INDEX)
    setCustomPanelVisible(true)
  }
}

function handleBodyColorChange(color: string) {
  store.updateCustomTheme({ body: color })
}

function handleFontColorChange(color: string) {
  store.updateCustomTheme({ fontColor: color })
}

function resetCustomColors() {
  store.updateCustomTheme({
    body: '#dbcfb6',
    fontColor: '#2c2219',
  })
}

const serverModelLoaded = ref(false)
const canUseServerModel = computed(() => Boolean(aiBookStore.serverModelConfig?.canUseServerModel))

const isAddingHttpTts = ref(false)
const isTestingHttpTts = ref(false)

const newHttpTtsName = ref('')
const newHttpTtsUrl = ref('')
const newHttpTtsJson = ref('')

function handleHttpTtsJsonInput() {
  try {
    const parsed = JSON.parse(newHttpTtsJson.value.trim())
    if (parsed.name && parsed.url) {
      newHttpTtsName.value = parsed.name
      newHttpTtsUrl.value = parsed.url
    } else if (parsed._TTSName && parsed.url) {
      newHttpTtsName.value = parsed._TTSName
      newHttpTtsUrl.value = parsed.url
    }
  } catch (e) {
    // ignore
  }
}

function saveNewHttpTts() {
  const name = newHttpTtsName.value.trim()
  const url = newHttpTtsUrl.value.trim()
  if (!name || !url) return
  store.addHttpTtsEngine({ id: Date.now().toString(), name, url })
  newHttpTtsName.value = ''
  newHttpTtsUrl.value = ''
  newHttpTtsJson.value = ''
  isAddingHttpTts.value = false
}

async function testHttpTts() {
  const engine = store.speechConfig.httpTtsEngines.find(e => e.id === store.speechConfig.httpTtsActiveId)
  if (!engine) return
  isTestingHttpTts.value = true
  appStore.showToast('正在请求语音测试...')
  try {
    const { requestHttpTtsAudio } = await import('../../utils/httpTts')
    const text = '你好，这是一段语音朗读引擎的测试。'
    const blob = await requestHttpTtsAudio(engine.url, text, store.speechConfig.speechRate)
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    audio.oncanplaythrough = () => {
      appStore.showToast('请求成功，开始播放', 'success')
      audio.play()
    }
    audio.onerror = (e) => {
      appStore.showToast('播放失败: ' + (e as any).message, 'error')
      isTestingHttpTts.value = false
    }
    audio.onended = () => {
      isTestingHttpTts.value = false
    }
  } catch (e: any) {
    appStore.showToast('语音请求失败: ' + e.message, 'error')
    isTestingHttpTts.value = false
  }
}

function step(key: 'fontSize' | 'fontWeight' | 'pageWidth' | 'animateDuration' | 'scrollPixel' | 'pageSpeed' | 'marginTop' | 'marginBottom' | 'marginLeft' | 'marginRight', delta: number, min: number, max: number) {
  const val = Math.max(min, Math.min(max, (config.value[key] as number) + delta))
  store.updateConfig(key, val)
}

function stepFloat(key: 'lineHeight' | 'paragraphSpacing', delta: number, min: number, max: number) {
  const val = Math.max(min, Math.min(max, parseFloat(((config.value[key] as number) + delta).toFixed(1))))
  store.updateConfig(key, val)
}

function adjustSpeechRate(delta: number) {
  const val = Math.max(0.5, Math.min(3, parseFloat((store.speechConfig.speechRate + delta).toFixed(1))))
  store.setSpeechRate(val)
}

function adjustSpeechPitch(delta: number) {
  const val = Math.max(0.5, Math.min(2, parseFloat((store.speechConfig.speechPitch + delta).toFixed(1))))
  store.setSpeechPitch(val)
}


async function selectOpenAISpeechSource(source: 'browser' | 'server') {
  if (source === 'browser') {
    store.setOpenAISpeechSource('browser')
    return
  }
  if (!serverModelLoaded.value) {
    await aiBookStore.loadServerModelConfig({ force: true })
    serverModelLoaded.value = true
  }
  if (!canUseServerModel.value) {
    store.setOpenAISpeechSource('browser')
    appStore.showToast('当前账号没有使用后端模型配置的权限', 'warning')
    return
  }
  store.setOpenAISpeechSource('server')
}

onMounted(async () => {
  store.fetchVoices()
  await aiBookStore.loadServerModelConfig({ force: true })
  serverModelLoaded.value = true
  if (store.speechConfig.openaiSource === 'server' && !canUseServerModel.value) {
    store.setOpenAISpeechSource('browser')
  }
})
</script>

<style scoped>
.read-settings {
  width: 100%;
  height: 100%;
  overflow-y: auto;
  padding: 24px;
  transition: background 0.3s, color 0.3s;
  -webkit-overflow-scrolling: touch;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif;
}

.settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.settings-title {
  font-size: 20px;
  font-weight: 700;
}

.settings-sep {
  height: 1px;
  background: currentColor;
  opacity: 0.08;
  margin: 16px 0;
  width: 60px;
}

.settings-sep:first-of-type {
  background: var(--color-primary, #c97f3a);
  opacity: 1;
  height: 3px;
  border-radius: 2px;
}

.reset-btn {
  padding: 6px 16px;
  border-radius: 20px;
  border: 1px solid var(--color-primary, #c97f3a);
  color: var(--color-primary, #c97f3a);
  font-size: 13px;
  font-weight: 500;
  transition: all 0.2s;
  background: transparent;
}

.reset-btn:hover {
  background: var(--color-primary, #c97f3a);
  color: white;
}

.settings-body {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.setting-row {
  display: flex;
  align-items: center;
  gap: 20px;
}

.setting-row-top {
  align-items: flex-start;
}

.setting-row > label {
  min-width: 70px;
  font-size: 14px;
  font-weight: 500;
  opacity: 0.7;
  flex-shrink: 0;
}

.voice-select {
  flex: 1;
  min-width: 0;
  max-width: 100%;
  padding: 10px 32px 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  background: rgba(255, 255, 255, 0.6) url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e") no-repeat right 10px center / 16px;
  color: inherit;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
  appearance: none;
}

textarea.voice-select, input[type="text"].voice-select, input[type="url"].voice-select, input[type="password"].voice-select {
  padding-right: 12px;
  background-image: none;
}

textarea.voice-select {
  white-space: pre-wrap;
  overflow: auto;
}

.setting-hint {
  margin-top: -8px;
  padding-left: 90px;
  font-size: 12px;
  line-height: 1.5;
  opacity: 0.65;
}

.server-speech-note {
  margin-left: 90px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid rgba(201, 127, 58, 0.18);
  background: rgba(201, 127, 58, 0.08);
  font-size: 12px;
  line-height: 1.6;
  color: inherit;
}

/* Theme swatches */
.theme-swatches {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.swatch {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 1px 3px rgba(0,0,0,0.12);
}

.swatch:hover {
  transform: scale(1.1);
}

.swatch.active {
  border-color: var(--color-primary, #c97f3a);
}

.swatch svg {
  width: 16px;
  height: 16px;
  color: var(--color-primary, #c97f3a);
}

.custom-swatch {
  position: relative;
}

.custom-badge-icon {
  font-size: 14px;
  line-height: 1;
}

/* Custom theme panel (Responsive wrap layout) */
.custom-theme-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(0, 0, 0, 0.04);
  border: 1px solid rgba(0, 0, 0, 0.06);
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  overflow: hidden;
}

.custom-theme-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 2px;
}

.custom-card-title {
  font-size: 12px;
  font-weight: 600;
  opacity: 0.65;
}

.custom-collapse-btn {
  background: transparent;
  border: none;
  font-size: 12px;
  color: var(--color-primary, #c97f3a);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border-radius: 4px;
  opacity: 0.85;
  transition: opacity 0.15s ease;
}

.custom-collapse-btn:hover {
  opacity: 1;
}

.custom-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.custom-row-label {
  font-size: 13px;
  font-weight: 500;
  opacity: 0.75;
  white-space: nowrap;
  flex-shrink: 0;
  padding-top: 4px;
}

.custom-row-options {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
}

.quick-color-pill {
  padding: 4px 8px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 500;
  border: 2px solid transparent;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  transition: all 0.15s ease;
  white-space: nowrap;
  flex-shrink: 0;
}

.quick-color-pill:hover {
  transform: translateY(-1px);
}

.quick-color-pill.selected {
  border-color: var(--color-primary, #c97f3a);
  font-weight: 700;
  box-shadow: 0 0 0 1px var(--color-primary, #c97f3a);
}

.quick-color-pill.font-pill {
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.quick-color-pill.font-pill.selected {
  border-color: var(--color-primary, #c97f3a);
  box-shadow: 0 0 0 2px var(--color-primary, #c97f3a);
}

.color-picker-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px;
  border-radius: 10px;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
  border: 1px solid rgba(0, 0, 0, 0.12);
  transition: transform 0.15s ease;
  position: relative;
  flex-shrink: 0;
  box-sizing: border-box;
}

.color-picker-btn:hover {
  transform: scale(1.04);
}

.native-color-input {
  position: absolute;
  opacity: 0;
  width: 100%;
  height: 100%;
  left: 0;
  top: 0;
  cursor: pointer;
}

.picker-hex-tag {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.3px;
  text-shadow: 0 0 2px rgba(0, 0, 0, 0.4);
}

.custom-theme-footer {
  display: flex;
  justify-content: flex-end;
  padding-top: 2px;
}

.custom-reset-btn {
  background: transparent;
  border: none;
  font-size: 12px;
  color: var(--color-primary, #c97f3a);
  cursor: pointer;
  padding: 2px 4px;
  opacity: 0.85;
  transition: opacity 0.15s;
}

.custom-reset-btn:hover {
  opacity: 1;
  text-decoration: underline;
}

/* Button groups */
.btn-group {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.opt-btn {
  padding: 6px 16px;
  border-radius: 20px;
  font-size: 13px;
  font-weight: 500;
  border: 1px solid rgba(0,0,0,0.12);
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}

.opt-btn:hover {
  border-color: var(--color-primary, #c97f3a);
}

.opt-btn:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.opt-btn.active {
  background: var(--color-primary, #c97f3a);
  color: white;
  border-color: var(--color-primary, #c97f3a);
}

/* Steppers */
.stepper {
  display: flex;
  align-items: center;
  border-radius: 20px;
  border: 1px solid rgba(0,0,0,0.12);
  overflow: hidden;
}

.step-btn {
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 600;
  color: inherit;
  background: transparent;
  cursor: pointer;
  transition: background 0.15s;
  border: none;
  min-width: 40px;
}

.step-btn:hover {
  background: rgba(0,0,0,0.06);
}

.step-btn:active {
  background: rgba(0,0,0,0.1);
}

.step-val {
  min-width: 50px;
  text-align: center;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  border-left: 1px solid rgba(0,0,0,0.08);
  border-right: 1px solid rgba(0,0,0,0.08);
  padding: 6px 0;
}

@media (max-width: 420px) {
  .read-settings {
    padding: 16px;
  }

  .settings-header {
    align-items: center;
    gap: 8px;
  }

  .settings-title {
    font-size: 18px;
  }

  .reset-btn {
    padding: 6px 12px;
    font-size: 12px;
  }

  .setting-row {
    align-items: center;
    gap: 12px;
  }

  .setting-row label {
    min-width: 60px;
    font-size: 13px;
  }

  .btn-group {
    gap: 6px;
    flex: 0 1 auto;
  }

  .stepper,
  .voice-select,
  .theme-swatches {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
  }

  .stepper {
    width: auto;
    display: inline-flex;
  }

  .opt-btn {
    padding: 6px 12px;
    font-size: 12px;
  }

  .step-btn {
    min-width: 36px;
    padding: 6px 10px;
  }

  .step-val {
    min-width: 42px;
    font-size: 13px;
  }

  .voice-select {
    width: 100%;
    max-width: 100%;
  }

  .setting-hint {
    padding-left: 0;
    margin-top: -12px;
  }

  .server-speech-note {
    margin-left: 0;
  }
}
</style>
