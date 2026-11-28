<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowUp, LoaderCircle, Search, Sparkles, X } from 'lucide-vue-next'
import { QUERY_MAX_LENGTH, QUERY_MIN_LENGTH, type AskAiSpend, type SearchPageMode } from '../types'

/**
 * The query box, in two looks so the mode is obvious without reading:
 *
 * - search: a clear liquid-glass pill in the app's blue.
 * - ai: the same pill inside a slowly turning multicolour edge with a soft
 *   glow, an "Ask anything…" prompt and a send button.
 *
 * Submission is explicit — Enter or the button — because every search is an
 * embedding call and every AI question costs credit.
 */
const props = defineProps<{
  modelValue: string
  loading: boolean
  /** Whether the trimmed query is within the length the backend accepts. */
  valid: boolean
  mode: SearchPageMode
  /** AI questions left today (AI mode only). */
  remaining?: number
  /** This month's Ask AI budget is used up (AI mode only). */
  budgetReached?: boolean
  /** Super admins only: this month's spend and cap. */
  spend?: AskAiSpend | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  submit: []
  clear: []
}>()

const { t } = useI18n()

const length = computed(() => props.modelValue.trim().length)
const isAi = computed(() => props.mode === 'ai')
const outOfQuestions = computed(
  () => isAi.value && (props.budgetReached || (props.remaining ?? 0) <= 0),
)

/** "Questions left today", or why none can be asked, plus the spend for super admins. */
const usageText = computed(() => {
  const count = props.remaining ?? 0
  const main = props.budgetReached
    ? t('search.ai.budgetReached')
    : t('search.ai.remaining', { count }, count)
  if (!props.spend) return main
  const spent = formatUsd(props.spend.monthSpentUsd)
  const spendText =
    props.spend.monthlyBudgetUsd > 0
      ? t('search.ai.spendOfBudget', { spent, budget: formatUsd(props.spend.monthlyBudgetUsd) })
      : t('search.ai.spendNoCap', { spent })
  return `${main} · ${spendText}`
})

function formatUsd(value: number): string {
  return '$' + value.toFixed(value < 10 ? 2 : 0)
}

/**
 * Only complain once there is something to complain about.
 *
 * The minimum is passed as `count` rather than `min` on purpose: vue-i18n reads
 * a named `count` as the plural index, which is what lets Arabic answer with the
 * dual ("حرفين") instead of a numeral glued to a plural noun.
 */
const hint = computed(() => {
  if (length.value === 0) return null
  if (length.value < QUERY_MIN_LENGTH) return t('search.form.tooShort', { count: QUERY_MIN_LENGTH })
  if (length.value > QUERY_MAX_LENGTH) return t('search.form.tooLong', { max: QUERY_MAX_LENGTH })
  return null
})

/**
 * The text's own direction: right-to-left for Arabic and while empty (the
 * normal case, so the caret starts on the right), left-to-right once the
 * query starts with a Latin letter — otherwise "Which…?" shows as "?Which…".
 */
const textDir = computed(() => {
  const firstLetter = /[A-Za-z؀-ۿ]/.exec(props.modelValue)?.[0]
  return firstLetter !== undefined && /[A-Za-z]/.test(firstLetter) ? 'ltr' : 'rtl'
})

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <form class="flex flex-col gap-2" @submit.prevent="emit('submit')">
    <!--
      The frame is the coloured edge: a thin glass rim in search mode, a turning
      gradient with a glow behind it in AI mode.
    -->
    <div class="frame relative rounded-full" :class="isAi ? 'frame-ai' : 'frame-search'">
      <!--
        The box is deliberately right-to-left whatever the UI language is: the
        archive holds Arabic documents, so an Arabic query is the normal case and
        typing one into an LTR field puts the caret and punctuation in the wrong
        place. `start-*`/`ps-*` resolve against this wrapper's own direction.
      -->
      <div class="glass relative flex h-[60px] items-center gap-2 rounded-full pe-2 ps-5" dir="rtl">
        <component
          :is="isAi ? Sparkles : Search"
          class="pointer-events-none h-5 w-5 shrink-0"
          :class="isAi ? 'text-[#7c5cff]' : 'text-primary'"
        />
        <input
          :value="props.modelValue"
          :dir="textDir"
          type="search"
          :aria-label="isAi ? t('search.ai.placeholder') : t('search.form.label')"
          :placeholder="isAi ? t('search.ai.placeholder') : t('search.form.placeholder')"
          :maxlength="QUERY_MAX_LENGTH"
          class="h-full min-w-0 flex-1 bg-transparent text-start font-sans text-base text-text-primary placeholder:text-text-placeholder focus:outline-none"
          @input="onInput"
        />
        <button
          v-if="props.modelValue.length > 0"
          type="button"
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-black/5"
          :aria-label="t('search.form.clear')"
          :title="t('search.form.clear')"
          @click="emit('clear')"
        >
          <X class="h-4 w-4" />
        </button>
        <button
          type="submit"
          class="send flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 font-display text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40"
          :class="isAi ? 'send-ai' : 'send-search'"
          :disabled="!props.valid || props.loading || outOfQuestions"
          :aria-label="isAi ? t('search.ai.ask') : t('search.form.submit')"
        >
          <LoaderCircle v-if="props.loading" class="h-4 w-4 animate-spin" />
          <ArrowUp v-else-if="isAi" class="h-4 w-4" />
          <Search v-else class="h-4 w-4" />
          <span class="hidden sm:inline">
            {{ isAi ? t('search.ai.ask') : t('search.form.submit') }}
          </span>
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2 px-4">
      <p class="font-sans text-xs" :class="hint ? 'text-danger' : 'text-text-secondary'">
        {{ hint ?? (isAi ? t('search.ai.hint') : t('search.form.hint')) }}
      </p>
      <p
        v-if="isAi"
        class="font-sans text-xs"
        :class="outOfQuestions ? 'text-danger' : 'text-text-secondary'"
      >
        {{ usageText }}
      </p>
      <p v-else-if="length > QUERY_MAX_LENGTH * 0.8" class="font-sans text-xs text-text-muted">
        {{ length }} / {{ QUERY_MAX_LENGTH }}
      </p>
    </div>
  </form>
</template>

<style scoped>
/* Lets the AI edge turn: an animatable angle for the conic gradient. */
@property --edge-angle {
  syntax: '<angle>';
  initial-value: 0deg;
  inherits: false;
}

.frame {
  padding: 1.5px;
  transition:
    box-shadow 0.4s ease,
    background 0.4s ease;
}

.frame-search {
  background: linear-gradient(135deg, rgb(255 255 255 / 0.95), rgb(181 210 247 / 0.9));
  box-shadow: 0 10px 30px rgb(48 71 109 / 0.12);
}

.frame-search:focus-within {
  background: linear-gradient(135deg, #3974d5, #22b8cf);
  box-shadow:
    0 10px 30px rgb(48 71 109 / 0.12),
    0 0 0 4px rgb(57 116 213 / 0.15);
}

.frame-ai {
  padding: 2px;
  background: conic-gradient(
    from var(--edge-angle),
    #fbbc05,
    #ea4335,
    #7c5cff,
    #3974d5,
    #22b8cf,
    #34a853,
    #fbbc05
  );
  animation: edge-turn 6s linear infinite;
}

/* The glow: the same gradient, blurred, behind the bar. */
.frame-ai::before {
  content: '';
  position: absolute;
  inset: -6px;
  z-index: -1;
  border-radius: inherit;
  background: inherit;
  filter: blur(18px);
  opacity: 0.55;
}

.frame-ai:focus-within::before {
  opacity: 0.8;
}

.glass {
  background: rgb(255 255 255 / 0.95);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.95);
  backdrop-filter: blur(16px) saturate(160%);
  -webkit-backdrop-filter: blur(16px) saturate(160%);
}

.send-search {
  background: linear-gradient(135deg, #3974d5, #2f6fb2);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.35),
    0 4px 14px rgb(47 111 178 / 0.35);
}

.send-ai {
  background: linear-gradient(120deg, #7c5cff, #3974d5 60%, #22b8cf);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.35),
    0 4px 16px rgb(124 92 255 / 0.4);
}

.send:not(:disabled):hover {
  filter: brightness(1.08);
}

@keyframes edge-turn {
  to {
    --edge-angle: 360deg;
  }
}

@media (prefers-reduced-motion: reduce) {
  .frame-ai {
    animation: none;
  }
}
</style>
