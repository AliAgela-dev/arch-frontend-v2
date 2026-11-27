<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ArrowUpRight, Sparkles, TriangleAlert } from 'lucide-vue-next'
import { roleAllowed } from '@/app/config/sessionRole'
import { documentPath, studentPath } from '../utils/resultLinks'
import type { AskAiAnswer, AskAiCitation } from '../types'

/**
 * What AI mode shows under the bar: example questions before the first ask,
 * a shimmer while the AI reads, then the answer on a glass card with a link
 * to every page it used. "[P3]" in the answer becomes a chip that opens that
 * page; the page list underneath says whose file each one is.
 */
const props = defineProps<{
  loading: boolean
  error: string | null
  result: AskAiAnswer | null
  question: string
}>()

const emit = defineEmits<{
  example: [question: string]
}>()

const { t } = useI18n()
const router = useRouter()

const examples = computed(() => [
  t('search.ai.examples.transferred'),
  t('search.ai.examples.suspended'),
  t('search.ai.examples.missing'),
])

function allowed(path: string): boolean {
  const resolved = router.resolve(path)
  return resolved.name !== 'not-found' && roleAllowed(resolved.meta.roles)
}

/** Both destinations are archive-only routes; asked of the router, not hardcoded. */
const canOpenDocuments = computed(() => allowed(documentPath('x')) && allowed(studentPath('x')))

/** Sources the AI read: "12 student records · 10 pages". */
const readSummary = computed(() => {
  const result = props.result
  if (!result) return ''
  const parts: string[] = []
  if (result.recordsSent > 0)
    parts.push(t('search.ai.readRecords', { count: result.recordsSent }, result.recordsSent))
  if (result.pagesSent > 0)
    parts.push(t('search.ai.readPages', { count: result.pagesSent }, result.pagesSent))
  return parts.join(' · ')
})

const sentNothing = computed(
  () => props.result !== null && props.result.pagesSent + props.result.recordsSent === 0,
)

const byLabel = computed(
  () => new Map((props.result?.citations ?? []).map((citation) => [citation.label, citation])),
)

/** The answer split into text and "[S3]" / "[P3]" references, so each reference can be a link. */
const segments = computed(() =>
  (props.result?.answer ?? '')
    .split(/(\[[PS]\d+\])/)
    .filter((part) => part !== '')
    .map((part) => {
      const label = /^\[([PS]\d+)\]$/.exec(part)?.[1]
      const citation = label ? byLabel.value.get(label) : undefined
      return citation ? { citation, text: '' } : { citation: null, text: part }
    }),
)

/** A student record opens the student; a page opens the scan at that page. */
function pageTarget(citation: AskAiCitation): string {
  if (citation.kind === 'record' && citation.studentId) return studentPath(citation.studentId)
  const base = documentPath(citation.studentDocumentId)
  return citation.pageNumber === null ? base : `${base}?page=${citation.pageNumber}`
}
</script>

<template>
  <!-- Reading -->
  <div v-if="props.loading" class="ai-card rounded-3xl p-6" aria-busy="true">
    <div class="flex items-center gap-3">
      <span class="ai-badge flex h-9 w-9 items-center justify-center rounded-full">
        <Sparkles class="h-4 w-4 animate-pulse text-white" />
      </span>
      <p class="font-display text-sm font-semibold text-text-primary">
        {{ t('search.ai.reading') }}
      </p>
    </div>
    <div class="mt-5 flex flex-col gap-3">
      <div class="shimmer h-3.5 w-11/12 rounded-full" />
      <div class="shimmer h-3.5 w-9/12 rounded-full" />
      <div class="shimmer h-3.5 w-10/12 rounded-full" />
      <div class="shimmer h-3.5 w-6/12 rounded-full" />
    </div>
  </div>

  <!-- Failed -->
  <div v-else-if="props.error" class="ai-card flex items-start gap-3 rounded-3xl p-6" role="alert">
    <TriangleAlert class="mt-0.5 h-5 w-5 shrink-0 text-danger" />
    <p class="font-sans text-sm text-text-primary">{{ props.error }}</p>
  </div>

  <!-- Answer -->
  <article v-else-if="props.result" class="ai-card flex flex-col gap-5 rounded-3xl p-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <span class="ai-badge flex h-9 w-9 items-center justify-center rounded-full">
          <Sparkles class="h-4 w-4 text-white" />
        </span>
        <div class="min-w-0">
          <p class="font-display text-sm font-semibold text-text-primary">
            {{ t('search.ai.answerTitle') }}
          </p>
          <p class="truncate font-sans text-xs text-text-secondary" dir="auto">
            “{{ props.question }}”
          </p>
        </div>
      </div>
      <span
        v-if="readSummary"
        class="glass-chip rounded-full px-3 py-1 font-sans text-xs text-text-secondary"
      >
        {{ readSummary }}
      </span>
    </header>

    <p v-if="sentNothing" class="font-sans text-sm text-text-secondary">
      {{ t('search.ai.noPages') }}
    </p>

    <template v-else>
      <p class="whitespace-pre-line font-sans text-[15px] leading-8 text-text-primary" dir="auto">
        <template v-for="(segment, index) in segments" :key="index">
          <component
            :is="canOpenDocuments ? RouterLink : 'span'"
            v-if="segment.citation"
            :to="canOpenDocuments ? pageTarget(segment.citation) : undefined"
            class="cite mx-0.5 inline-flex items-center rounded-full px-2 align-middle font-sans text-[11px] font-semibold leading-5"
            :title="
              t('search.ai.pageOf', {
                page: segment.citation.pageNumber ?? '?',
                student: segment.citation.studentName ?? '',
              })
            "
            >{{ segment.citation.label }}</component
          ><template v-else>{{ segment.text }}</template>
        </template>
      </p>

      <section v-if="props.result.citations.length > 0" class="flex flex-col gap-2">
        <h3 class="font-display text-xs font-semibold uppercase tracking-wide text-text-secondary">
          {{ t('search.ai.sources') }}
        </h3>
        <div class="grid gap-2 sm:grid-cols-2">
          <component
            :is="canOpenDocuments ? RouterLink : 'div'"
            v-for="citation in props.result.citations"
            :key="citation.label"
            :to="canOpenDocuments ? pageTarget(citation) : undefined"
            class="glass-chip group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition"
            :class="canOpenDocuments ? 'hover:-translate-y-0.5 hover:shadow-md' : ''"
          >
            <span class="cite rounded-full px-2 font-sans text-[11px] font-semibold leading-5">
              {{ citation.label }}
            </span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate font-sans text-sm font-medium text-text-primary" dir="auto">
                {{ citation.studentName ?? t('search.results.unassigned') }}
                <span v-if="citation.studentNumber" class="text-text-secondary" dir="ltr">
                  #{{ citation.studentNumber }}
                </span>
              </span>
              <span class="truncate font-sans text-xs text-text-secondary" dir="auto">
                {{
                  citation.kind === 'record'
                    ? t('search.ai.studentRecord')
                    : citation.pageNumber === null
                      ? t('search.results.pageUnknown')
                      : t('search.results.page', { page: citation.pageNumber })
                }}
                <template v-if="citation.facultyName"> · {{ citation.facultyName }}</template>
              </span>
            </span>
            <ArrowUpRight
              v-if="canOpenDocuments"
              class="h-4 w-4 shrink-0 text-text-secondary transition group-hover:text-primary rtl:-scale-x-100"
            />
          </component>
        </div>
      </section>

      <p class="font-sans text-xs text-text-secondary">{{ t('search.ai.disclaimer') }}</p>
    </template>
  </article>

  <!-- Nothing asked yet -->
  <div v-else class="flex flex-col items-center gap-3 py-6 text-center">
    <p class="font-sans text-sm text-text-secondary">{{ t('search.ai.tryAsking') }}</p>
    <div class="flex flex-wrap justify-center gap-2">
      <button
        v-for="example in examples"
        :key="example"
        type="button"
        class="glass-chip rounded-full px-4 py-2 font-sans text-sm text-text-primary transition hover:-translate-y-0.5 hover:shadow-md"
        dir="auto"
        @click="emit('example', example)"
      >
        {{ example }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Glass card with a soft gradient hairline (static: only the bar moves). */
.ai-card {
  border: 1.5px solid transparent;
  background:
    linear-gradient(160deg, #ffffff, #fbfaff) padding-box,
    linear-gradient(120deg, #fbbc05, #ea4335, #7c5cff, #3974d5, #22b8cf, #34a853) border-box;
  box-shadow:
    0 20px 50px rgb(124 92 255 / 0.12),
    0 8px 20px rgb(48 71 109 / 0.08);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
}

.ai-badge {
  background: linear-gradient(120deg, #7c5cff, #3974d5 60%, #22b8cf);
  box-shadow: 0 4px 14px rgb(124 92 255 / 0.4);
}

.glass-chip {
  background: rgb(255 255 255 / 0.7);
  border: 1px solid rgb(255 255 255 / 0.9);
  box-shadow:
    0 4px 14px rgb(48 71 109 / 0.08),
    inset 0 1px 0 rgb(255 255 255 / 0.9);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.cite {
  color: #4b3bcc;
  background: linear-gradient(120deg, rgb(124 92 255 / 0.14), rgb(34 184 207 / 0.16));
  border: 1px solid rgb(124 92 255 / 0.25);
}

a.cite:hover {
  background: linear-gradient(120deg, rgb(124 92 255 / 0.25), rgb(34 184 207 / 0.28));
}

.shimmer {
  background: linear-gradient(
    90deg,
    rgb(124 92 255 / 0.1) 0%,
    rgb(57 116 213 / 0.28) 40%,
    rgb(34 184 207 / 0.12) 80%
  );
  background-size: 200% 100%;
  animation: shimmer 1.6s ease-in-out infinite;
}

@keyframes shimmer {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: -100% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .shimmer {
    animation: none;
  }
}
</style>
