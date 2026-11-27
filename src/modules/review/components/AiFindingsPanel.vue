<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight, CircleCheck, FileText, GraduationCap, TriangleAlert } from 'lucide-vue-next'
import type { AiFindings } from '../ai-findings'

/**
 * The extractor's own notes on one scanned folder: what a reviewer should
 * double-check (`review_concerns`), the student's status with the document
 * that decided it, a faculty transfer, and a previous university. Read-only —
 * the same values stay editable as raw JSON in the additional-fields editor.
 */
const props = defineProps<{ findings: AiFindings }>()

const { t } = useI18n()

const statusTone = computed(() => {
  switch (props.findings.status) {
    case 'active':
      return 'bg-success-bg text-success-text'
    case 'graduated':
      return 'bg-highlight text-primary-dark'
    case 'withdrawn':
      return 'bg-danger/10 text-danger'
    default:
      return 'bg-warning/20 text-text-primary'
  }
})

function approvalLabel(approved: boolean | null): string {
  if (approved === true) return t('review.ai.approved')
  if (approved === false) return t('review.ai.notApproved')
  return t('review.ai.approvalUnknown')
}

function creditLabel(credited: boolean | null): string | null {
  if (credited === true) return t('review.ai.credited')
  if (credited === false) return t('review.ai.notCredited')
  return null
}
</script>

<template>
  <section class="flex flex-col gap-3 rounded-xl border border-border bg-white p-4">
    <h3 class="font-display text-sm font-semibold text-text-primary">
      {{ t('review.ai.title') }}
    </h3>

    <!-- What to check comes first: it is the reason this panel exists. -->
    <ul v-if="findings.concerns.length > 0" class="flex flex-col gap-2">
      <li
        v-for="(concern, index) in findings.concerns"
        :key="index"
        class="flex items-start gap-2 rounded-lg bg-warning/20 px-3 py-2 font-sans text-sm text-text-primary"
      >
        <TriangleAlert class="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span dir="auto">{{ concern }}</span>
      </li>
    </ul>
    <p
      v-else
      class="flex items-center gap-2 rounded-lg bg-success-bg px-3 py-2 font-sans text-sm text-success-text"
    >
      <CircleCheck class="h-4 w-4 shrink-0" />
      {{ t('review.ai.noConcerns') }}
    </p>

    <dl class="grid gap-3 font-sans text-sm sm:grid-cols-2">
      <div v-if="findings.uploadScope" class="flex flex-col gap-1">
        <dt class="text-xs text-text-secondary">{{ t('review.ai.uploadScope') }}</dt>
        <dd>
          <span
            class="inline-flex w-fit rounded-full px-2 py-0.5 text-xs font-medium"
            :class="
              findings.uploadScope === 'partial'
                ? 'bg-warning/20 text-text-primary'
                : 'bg-highlight text-primary-dark'
            "
          >
            {{ t(`review.ai.scopes.${findings.uploadScope}`) }}
          </span>
        </dd>
      </div>

      <!-- A partial upload without a status document says nothing about the status. -->
      <div
        v-if="!findings.status && findings.uploadScope === 'partial'"
        class="flex flex-col gap-1"
      >
        <dt class="text-xs text-text-secondary">{{ t('review.ai.status') }}</dt>
        <dd class="text-xs text-text-secondary">{{ t('review.ai.statusNotInUpload') }}</dd>
      </div>

      <div v-if="findings.status" class="flex flex-col gap-1">
        <dt class="text-xs text-text-secondary">{{ t('review.ai.status') }}</dt>
        <dd class="flex flex-col gap-1">
          <span
            class="inline-flex w-fit rounded-full px-2 py-0.5 text-xs font-medium"
            :class="statusTone"
          >
            {{ t(`review.ai.statuses.${findings.status}`) }}
          </span>
          <span v-if="findings.statusEvidence" class="text-xs text-text-secondary" dir="auto">
            {{ findings.statusEvidence }}
          </span>
        </dd>
      </div>

      <div v-if="findings.facultyTransfer" class="flex flex-col gap-1">
        <dt class="text-xs text-text-secondary">{{ t('review.ai.facultyTransfer') }}</dt>
        <dd class="flex flex-col gap-1 text-text-primary">
          <span class="inline-flex flex-wrap items-center gap-1.5" dir="auto">
            <span>{{ findings.facultyTransfer.fromCollege ?? t('review.ai.unknown') }}</span>
            <ArrowRight class="h-3.5 w-3.5 text-text-secondary rtl:rotate-180" />
            <span>{{ findings.facultyTransfer.toCollege ?? t('review.ai.unknown') }}</span>
          </span>
          <span class="text-xs text-text-secondary">
            <template v-if="findings.facultyTransfer.date">
              {{ t('review.ai.dated', { date: findings.facultyTransfer.date }) }} ·
            </template>
            {{ approvalLabel(findings.facultyTransfer.approved) }}
          </span>
        </dd>
      </div>

      <div v-if="findings.previousUniversity" class="flex flex-col gap-1">
        <dt class="text-xs text-text-secondary">{{ t('review.ai.previousUniversity') }}</dt>
        <dd class="flex flex-col gap-1 text-text-primary">
          <span class="inline-flex items-center gap-1.5" dir="auto">
            <GraduationCap class="h-3.5 w-3.5 shrink-0 text-text-secondary" />
            {{ findings.previousUniversity.name }}
            <template v-if="findings.previousUniversity.country">
              ({{ findings.previousUniversity.country }})
            </template>
          </span>
          <span
            v-if="findings.previousUniversity.facultyOrProgram"
            class="text-xs text-text-secondary"
            dir="auto"
          >
            {{ findings.previousUniversity.facultyOrProgram }}
          </span>
          <span
            v-if="creditLabel(findings.previousUniversity.creditedCourses)"
            class="text-xs text-text-secondary"
          >
            {{ creditLabel(findings.previousUniversity.creditedCourses) }}
          </span>
        </dd>
      </div>

      <div v-if="findings.numberFromFileName" class="flex flex-col gap-1">
        <dt class="text-xs text-text-secondary">{{ t('review.ai.numberSourceLabel') }}</dt>
        <dd class="inline-flex items-center gap-1.5 text-text-primary">
          <FileText class="h-3.5 w-3.5 shrink-0 text-text-secondary" />
          {{ t('review.ai.numberFromFileName') }}
        </dd>
      </div>
    </dl>
  </section>
</template>
