<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from 'lucide-vue-next'
import type { ParsedFilterKey, ParsedFilters } from '../types'

/**
 * Shows how the backend read the question: one chip per filter it pulled out
 * of the text ("Year: 2022", "Faculty: الصيدلة"), and the words it still
 * searched by meaning. Removing a chip asks the same question without that
 * filter, so a misread is one click to undo.
 */
const props = defineProps<{
  parsed: ParsedFilters
  disabled?: boolean
}>()

const emit = defineEmits<{
  remove: [key: ParsedFilterKey]
}>()

const { t } = useI18n()

const chips = computed(() => {
  const list: Array<{ key: ParsedFilterKey; label: string }> = []
  const year = props.parsed.academicYear
  if (year) {
    const value = year.to === null ? String(year.from) : `${year.from}–${year.to}`
    list.push({ key: 'academic_year', label: t('search.parsed.year', { year: value }) })
  }
  if (props.parsed.faculty) {
    list.push({
      key: 'faculty',
      label: t('search.parsed.faculty', { faculty: props.parsed.faculty.name }),
    })
  }
  if (props.parsed.studentStatus) {
    list.push({
      key: 'student_status',
      label: t('search.parsed.status', {
        status: t(`search.status.${props.parsed.studentStatus}`),
      }),
    })
  }
  return list
})
</script>

<template>
  <div v-if="chips.length > 0" class="flex flex-wrap items-center gap-2 font-sans text-xs">
    <span class="text-text-secondary">{{ t('search.parsed.label') }}</span>
    <span
      v-for="chip in chips"
      :key="chip.key"
      class="inline-flex items-center gap-1 rounded-full bg-highlight py-1 ps-2.5 pe-1 font-medium text-primary-dark"
    >
      <span dir="auto">{{ chip.label }}</span>
      <button
        type="button"
        class="flex h-5 w-5 items-center justify-center rounded-full hover:bg-primary/10 disabled:opacity-50"
        :aria-label="t('search.parsed.remove', { filter: chip.label })"
        :title="t('search.parsed.remove', { filter: chip.label })"
        :disabled="props.disabled"
        @click="emit('remove', chip.key)"
      >
        <X class="h-3.5 w-3.5" />
      </button>
    </span>
    <span v-if="props.parsed.remainder" class="text-text-secondary">
      {{ t('search.parsed.remainder') }}
      <span class="font-medium text-text-primary" dir="auto">“{{ props.parsed.remainder }}”</span>
    </span>
  </div>
</template>
