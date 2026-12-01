<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Download, SearchX, Telescope } from 'lucide-vue-next'
import { readSessionRole } from '@/app/config/sessionRole'
import AppButton from '@/shared/components/AppButton.vue'
import AppEmptyState from '@/shared/components/AppEmptyState.vue'
import AppErrorState from '@/shared/components/AppErrorState.vue'
import { useToasts } from '@/shared/composables/useToasts'
import { getApiErrorMessage } from '@/shared/utils/apiError'
import SearchForm from '../components/SearchForm.vue'
import SearchFiltersBar from '../components/SearchFiltersBar.vue'
import SearchModeBadge from '../components/SearchModeBadge.vue'
import SearchResultGroupCard from '../components/SearchResultGroupCard.vue'
import ParsedFilterChips from '../components/ParsedFilterChips.vue'
import AiAnswerCard from '../components/AiAnswerCard.vue'
import SearchModeSwitch from '../components/SearchModeSwitch.vue'
import StudentMatchList from '../components/StudentMatchList.vue'
import { searchApi } from '../api/searchApi'
import { useAskAi } from '../composables/useAskAi'
import { useSearchStore } from '../stores/useSearchStore'
import type { ParsedFilterKey, SearchPageMode, StudentStatus } from '../types'

const { t } = useI18n()
const route = useRoute()
const toasts = useToasts()
const store = useSearchStore()
const ai = useAskAi()

/**
 * Search finds pages and students (instant, free); Ask AI writes an answer
 * from those pages (uses credit). The switch only appears for users allowed
 * to ask, and the last choice is remembered on this browser.
 */
const MODE_KEY = 'arch.search.mode'
const mode = ref<SearchPageMode>('search')

onMounted(async () => {
  void store.loadLookups()
  void applyQueryParam()
  await ai.loadAccess()
  if (ai.allowed.value && readSavedMode() === 'ai' && !route.query.q) mode.value = 'ai'
})

function readSavedMode(): string | null {
  try {
    return localStorage.getItem(MODE_KEY)
  } catch {
    return null
  }
}

watch(mode, (next) => {
  try {
    localStorage.setItem(MODE_KEY, next)
  } catch {
    // Private windows may refuse storage; the mode just is not remembered.
  }
})

/**
 * An export is a bulk copy of student records leaving the system, so only
 * archivists and super admins get the button — the same rule the API enforces
 * (PipelinePolicy::exportSearch). Faculty staff can still search.
 */
const role = readSessionRole()
const canExport = role === 'super_admin' || role === 'archivist'
const exporting = ref(false)

const hasResults = computed(() =>
  store.meta?.mode === 'filtered' ? store.students.length > 0 : store.results.length > 0,
)

async function runExport(download: () => Promise<void>): Promise<void> {
  if (exporting.value) return
  exporting.value = true
  try {
    await download()
    toasts.success(t('search.export.done'))
  } catch (err) {
    toasts.error(getApiErrorMessage(err, t('search.export.failed')))
  } finally {
    exporting.value = false
  }
}

function exportResults(): void {
  const input = store.lastInput
  if (input) void runExport(() => searchApi.exportResults(input))
}

function exportAnswer(): void {
  const result = ai.result.value
  if (result) void runExport(() => searchApi.exportAskAnswer(ai.askedQuestion.value, result))
}

function submit(): void {
  if (mode.value === 'ai') void ai.ask(store.query)
  else void runSearch()
}

function clearAll(): void {
  store.clear()
  ai.reset()
}

/** An example question fills the box and is asked straight away. */
function askExample(question: string): void {
  store.query = question
  void ai.ask(question)
}

/**
 * `?q=` is how the shell's header search box hands a query over — the box is on
 * every screen and had nowhere to send one before. Also makes a search
 * shareable as a URL. Re-running is guarded on the query actually changing, so
 * a filter navigation does not fire a second embedding call.
 */
async function applyQueryParam(): Promise<void> {
  const raw = Array.isArray(route.query.q) ? route.query.q[0] : route.query.q
  const incoming = (raw ?? '').trim()
  if (!incoming || incoming === store.query.trim()) return
  // The header box always means a plain search.
  mode.value = 'search'
  store.query = incoming
  if (store.isQueryValid) await runSearch()
}

watch(
  () => route.query.q,
  () => void applyQueryParam(),
)

/**
 * The query the results on screen belong to — not the box's current contents,
 * which may already have been edited. Snippet highlighting keys off this so it
 * never marks terms the user has not searched for yet.
 */
const submittedQuery = computed(() => store.meta?.query ?? '')

/** Yardstick for the keyword-mode score bars; see `SimilarityBar`. */
const maxScore = computed(() =>
  store.results.reduce((best, result) => Math.max(best, result.similarityScore), 0),
)

async function runSearch(): Promise<void> {
  try {
    await store.search()
  } catch (err) {
    toasts.error(getApiErrorMessage(err, t('search.error.title')))
  }
}

/**
 * Filters re-run the last search on their own: they narrow a result set the
 * user is already looking at, so making them retype nothing and press the
 * button again would be busywork. The query itself still needs an explicit
 * submit — every search costs an embedding call.
 */
async function rerunIfSearched(): Promise<void> {
  if (store.hasSearched && store.isQueryValid) await runSearch()
}

async function onFaculty(facultyId: number | null): Promise<void> {
  store.setFacultyFilter(facultyId)
  await rerunIfSearched()
}

async function onProgram(programId: number | null): Promise<void> {
  store.setProgramFilter(programId)
  await rerunIfSearched()
}

async function onStatus(status: StudentStatus | null): Promise<void> {
  store.setStatusFilter(status)
  await rerunIfSearched()
}

async function onLimit(limit: number): Promise<void> {
  store.limit = limit
  await rerunIfSearched()
}

/** Removing a chip asks the same question without the filter it stood for. */
async function onRemoveParsed(key: ParsedFilterKey): Promise<void> {
  try {
    await store.ignoreParsedFilter(key)
  } catch (err) {
    toasts.error(getApiErrorMessage(err, t('search.error.title')))
  }
}

async function onResetFilters(): Promise<void> {
  store.resetFilters()
  await rerunIfSearched()
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <!--
      The stage: soft colour behind frosted glass. Blue and teal for search;
      violet, amber and blue for AI, so the mode change is felt at a glance.
    -->
    <section
      class="stage relative isolate overflow-hidden rounded-[28px] px-4 py-8 sm:px-10 sm:py-10"
      :class="mode === 'ai' ? 'stage-ai' : 'stage-search'"
    >
      <span aria-hidden="true" class="blob blob-1" />
      <span aria-hidden="true" class="blob blob-2" />
      <span aria-hidden="true" class="blob blob-3" />

      <div class="mx-auto flex max-w-3xl flex-col items-center gap-5">
        <header class="text-center">
          <h1 class="font-display text-2xl font-semibold text-text-primary sm:text-3xl">
            {{ mode === 'ai' ? t('search.modes.ai.heading') : t('search.title') }}
          </h1>
          <p class="mt-1 font-sans text-sm text-text-secondary">
            {{ mode === 'ai' ? t('search.modes.ai.subtitle') : t('search.subtitle') }}
          </p>
        </header>

        <SearchModeSwitch v-if="ai.allowed.value" v-model="mode" />

        <SearchForm
          v-model="store.query"
          class="w-full"
          :mode="mode"
          :remaining="ai.remaining.value"
          :budget-reached="ai.budgetReached.value"
          :spend="ai.spend.value"
          :loading="mode === 'ai' ? ai.loading.value : store.loading"
          :valid="store.isQueryValid"
          @submit="submit"
          @clear="clearAll"
        />
      </div>
    </section>

    <template v-if="mode === 'ai'">
      <AiAnswerCard
        :loading="ai.loading.value"
        :error="ai.error.value"
        :result="ai.result.value"
        :question="ai.askedQuestion.value"
        @example="askExample"
      />

      <div
        v-if="
          canExport && !ai.loading.value && ai.result.value && ai.result.value.citations.length > 0
        "
        class="flex justify-end"
      >
        <AppButton variant="ghost" size="sm" :loading="exporting" @click="exportAnswer">
          <Download class="w-4 h-4" />
          {{ t('search.export.sources') }}
        </AppButton>
      </div>
    </template>

    <template v-else>
      <SearchFiltersBar
        :filters="store.filters"
        :limit="store.limit"
        :faculties="store.faculties"
        :programs="store.programs"
        :loading="store.lookupsLoading"
        :error="store.lookupsError"
        @update:faculty="onFaculty"
        @update:program="onProgram"
        @update:status="onStatus"
        @update:limit="onLimit"
        @reset="onResetFilters"
        @retry-lookups="store.loadLookups"
      />

      <!-- Results header: count on one side, which engine answered on the other. -->
      <section v-if="store.meta && !store.loading && !store.error" class="flex flex-col gap-3">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <p class="font-sans text-sm text-text-secondary">
            {{
              store.meta.mode === 'filtered'
                ? t(
                    'search.students.summary',
                    { count: store.students.length },
                    store.students.length,
                  )
                : t('search.results.summary', {
                    results: store.results.length,
                    documents: store.groups.length,
                  })
            }}
          </p>
          <div class="flex flex-wrap items-center gap-2">
            <AppButton
              v-if="canExport && hasResults"
              variant="ghost"
              size="sm"
              :loading="exporting"
              :title="t('search.export.hint')"
              @click="exportResults"
            >
              <Download class="w-4 h-4" />
              {{ t('search.export.button') }}
            </AppButton>
            <SearchModeBadge :mode="store.meta.mode" :fallback-reason="store.meta.fallbackReason" />
          </div>
        </div>
        <ParsedFilterChips
          v-if="store.meta.parsedFilters"
          :parsed="store.meta.parsedFilters"
          :disabled="store.loading"
          @remove="onRemoveParsed"
        />
      </section>

      <!-- Loading -->
      <div v-if="store.loading" class="flex flex-col gap-4" aria-busy="true">
        <div
          v-for="skeleton in 3"
          :key="skeleton"
          class="animate-pulse rounded-xl border border-border bg-surface-card"
        >
          <div class="flex items-center gap-3 border-b border-border bg-surface p-4">
            <div class="h-9 w-9 rounded-full bg-surface-input" />
            <div class="flex flex-col gap-2">
              <div class="h-3 w-40 rounded bg-surface-input" />
              <div class="h-2.5 w-64 rounded bg-surface-input" />
            </div>
          </div>
          <div class="flex flex-col gap-2 p-4">
            <div class="h-14 rounded-lg bg-surface-input" />
            <div class="h-14 rounded-lg bg-surface-input" />
          </div>
        </div>
      </div>

      <!-- Failed -->
      <AppErrorState
        v-else-if="store.error"
        :title="t('search.error.title')"
        :description="store.error"
        :retry-label="t('search.error.retry')"
        @retry="runSearch"
      />

      <!-- Searched, nothing matched -->
      <AppEmptyState
        v-else-if="store.isEmpty"
        :icon="SearchX"
        :title="t('search.empty.title')"
        :description="t('search.empty.description', { query: submittedQuery })"
      />

      <!-- Exact filters: one row per student -->
      <StudentMatchList
        v-else-if="store.meta?.mode === 'filtered' && store.students.length > 0"
        :students="store.students"
      />

      <!-- Results -->
      <div v-else-if="store.groups.length > 0" class="flex flex-col gap-4">
        <SearchResultGroupCard
          v-for="group in store.groups"
          :key="group.studentDocumentId"
          :group="group"
          :mode="store.meta?.mode ?? 'semantic'"
          :max-score="maxScore"
          :query="submittedQuery"
        />
      </div>

      <!-- Nothing searched yet -->
      <AppEmptyState
        v-else
        :icon="Telescope"
        :title="t('search.idle.title')"
        :description="t('search.idle.description')"
      />
    </template>
  </div>
</template>

<style scoped>
.stage {
  background: linear-gradient(160deg, rgb(255 255 255 / 0.9), rgb(245 248 252 / 0.9));
  border: 1px solid rgb(255 255 255 / 0.9);
  box-shadow:
    0 24px 60px rgb(48 71 109 / 0.1),
    inset 0 1px 0 rgb(255 255 255 / 0.95);
}

.blob {
  position: absolute;
  z-index: -1;
  border-radius: 9999px;
  filter: blur(60px);
  opacity: 0.55;
  transition:
    background-color 0.8s ease,
    transform 1.2s cubic-bezier(0.34, 1.2, 0.64, 1);
}

.blob-1 {
  width: 320px;
  height: 320px;
  top: -140px;
  inset-inline-start: -80px;
}

.blob-2 {
  width: 280px;
  height: 280px;
  bottom: -150px;
  inset-inline-end: -60px;
}

.blob-3 {
  width: 220px;
  height: 220px;
  top: 30%;
  inset-inline-start: 45%;
  opacity: 0.35;
}

.stage-search .blob-1 {
  background-color: #b5d2f7;
}

.stage-search .blob-2 {
  background-color: #d1f3f6;
}

.stage-search .blob-3 {
  background-color: #c7dbf5;
}

.stage-ai .blob-1 {
  background-color: #c9b8ff;
  transform: translate(30px, 20px) scale(1.1);
}

.stage-ai .blob-2 {
  background-color: #ffd89b;
  transform: translate(-30px, -10px) scale(1.15);
}

.stage-ai .blob-3 {
  background-color: #a8d8ff;
  transform: scale(1.2);
}

@media (prefers-reduced-motion: reduce) {
  .blob {
    transition: none;
  }
}
</style>
