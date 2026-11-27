<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Search, Sparkles } from 'lucide-vue-next'
import type { SearchPageMode } from '../types'

/**
 * The two ways to look for something, side by side so the difference is the
 * first thing anyone reads: "Search" finds pages and students (instant,
 * free); "Ask AI" writes an answer from those pages, with sources (uses
 * credit). A liquid-glass pill whose thumb slides to the chosen side.
 */
const props = defineProps<{
  modelValue: SearchPageMode
}>()

const emit = defineEmits<{
  'update:modelValue': [value: SearchPageMode]
}>()

const { t } = useI18n()

const tabs = [
  {
    mode: 'search',
    icon: Search,
    title: 'search.modes.search.title',
    note: 'search.modes.search.note',
  },
  { mode: 'ai', icon: Sparkles, title: 'search.modes.ai.title', note: 'search.modes.ai.note' },
] as const
</script>

<template>
  <div
    role="tablist"
    :aria-label="t('search.modes.label')"
    class="glass-pill relative grid w-full max-w-xl grid-cols-2 rounded-full p-1"
  >
    <!-- The sliding thumb. -->
    <span
      aria-hidden="true"
      class="thumb pointer-events-none absolute inset-y-1 start-1 w-[calc(50%-4px)] rounded-full transition-transform duration-500"
      :class="
        props.modelValue === 'ai'
          ? 'thumb-ai translate-x-full rtl:-translate-x-full'
          : 'thumb-search'
      "
    />

    <button
      v-for="tab in tabs"
      :key="tab.mode"
      type="button"
      role="tab"
      :aria-selected="props.modelValue === tab.mode"
      class="relative z-10 flex items-center justify-center gap-2 rounded-full px-3 py-2 transition-colors duration-300"
      :class="
        props.modelValue === tab.mode ? 'text-white' : 'text-text-secondary hover:text-text-primary'
      "
      @click="emit('update:modelValue', tab.mode)"
    >
      <component :is="tab.icon" class="h-4 w-4 shrink-0" />
      <span class="flex flex-col items-start leading-tight">
        <span class="font-display text-sm font-semibold">{{ t(tab.title) }}</span>
        <span
          class="hidden font-sans text-[11px] sm:block"
          :class="props.modelValue === tab.mode ? 'text-white/80' : 'text-text-secondary'"
        >
          {{ t(tab.note) }}
        </span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.glass-pill {
  background: rgb(255 255 255 / 0.55);
  border: 1px solid rgb(255 255 255 / 0.8);
  box-shadow:
    0 8px 30px rgb(48 71 109 / 0.12),
    inset 0 1px 0 rgb(255 255 255 / 0.9);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
}

.thumb {
  transition-timing-function: cubic-bezier(0.34, 1.4, 0.64, 1);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.45),
    0 6px 18px rgb(47 111 178 / 0.35);
}

.thumb-search {
  background: linear-gradient(135deg, #3974d5 0%, #2f6fb2 60%, #30476d 100%);
}

.thumb-ai {
  background: linear-gradient(120deg, #7c5cff 0%, #3974d5 55%, #22b8cf 100%);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.45),
    0 6px 22px rgb(124 92 255 / 0.45);
}

@media (prefers-reduced-motion: reduce) {
  .thumb {
    transition: none;
  }
}
</style>
