<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { FileSearch, User } from 'lucide-vue-next'
import { roleAllowed } from '@/app/config/sessionRole'
import { documentPath, studentPath } from '../utils/resultLinks'
import type { StudentMatch } from '../types'

/**
 * The answer to a filter-only search: one row per student, each with the page
 * that shows why it matched ("Open page 7" → the scan, opened at that page).
 *
 * Both destinations are archive-only routes, so — as in SearchResultGroupCard —
 * the router is asked whether this user may open them, and a plain label is
 * shown instead of a link that would bounce.
 */
const props = defineProps<{
  students: StudentMatch[]
}>()

const { t } = useI18n()
const router = useRouter()

function allowed(path: string): boolean {
  const resolved = router.resolve(path)
  return resolved.name !== 'not-found' && roleAllowed(resolved.meta.roles)
}

const canOpenStudents = computed(() => props.students.length > 0 && allowed(studentPath('x')))
const canOpenDocuments = computed(() => props.students.length > 0 && allowed(documentPath('x')))

function evidenceTarget(student: StudentMatch): string | null {
  if (!student.evidence) return null
  return `${documentPath(student.evidence.studentDocumentId)}?page=${student.evidence.pageNumber}`
}

/** A draft's own status says nothing yet; the AI's reading is what matched. */
function statusLabel(student: StudentMatch): string | null {
  if (student.studentStatus === 'draft' && student.aiStudentStatus) {
    return t('search.students.aiStatus', { status: t(`search.status.${student.aiStudentStatus}`) })
  }
  return student.studentStatus ? t(`search.status.${student.studentStatus}`) : null
}
</script>

<template>
  <ul
    class="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface-card"
  >
    <li
      v-for="student in props.students"
      :key="student.studentId"
      class="flex flex-wrap items-center justify-between gap-3 p-4"
    >
      <div class="flex min-w-0 items-start gap-3">
        <span
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
        >
          <User class="h-4 w-4" />
        </span>
        <div class="flex min-w-0 flex-col gap-1">
          <component
            :is="canOpenStudents ? RouterLink : 'span'"
            :to="canOpenStudents ? studentPath(student.studentId) : undefined"
            class="truncate font-display text-sm font-semibold text-text-primary"
            :class="canOpenStudents ? 'hover:text-primary hover:underline' : ''"
            dir="auto"
          >
            {{ student.studentName ?? t('search.results.unassigned') }}
          </component>
          <p class="flex flex-wrap gap-x-3 gap-y-1 font-sans text-xs text-text-secondary">
            <span v-if="student.studentNumber" dir="ltr">#{{ student.studentNumber }}</span>
            <span v-if="student.facultyName" dir="auto">{{ student.facultyName }}</span>
            <span v-if="student.academicYear">
              {{ t('search.students.academicYear', { year: student.academicYear }) }}
            </span>
            <span v-if="student.enrollmentYear">
              {{ t('search.students.enrollmentYear', { year: student.enrollmentYear }) }}
            </span>
            <span v-if="statusLabel(student)">{{ statusLabel(student) }}</span>
          </p>
        </div>
      </div>

      <component
        :is="canOpenDocuments && evidenceTarget(student) ? RouterLink : 'span'"
        v-if="student.evidence"
        :to="canOpenDocuments ? (evidenceTarget(student) ?? undefined) : undefined"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 font-sans text-xs font-medium"
        :class="canOpenDocuments ? 'text-primary hover:bg-surface-input' : 'text-text-secondary'"
      >
        <FileSearch class="h-3.5 w-3.5" />
        {{
          t(`search.students.evidence.${student.evidence.reason}`, {
            page: student.evidence.pageNumber,
          })
        }}
      </component>
      <span v-else class="font-sans text-xs text-text-secondary">
        {{ t('search.students.fromRecord') }}
      </span>
    </li>
  </ul>
</template>
