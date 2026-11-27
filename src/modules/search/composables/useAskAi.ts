import { ref } from 'vue'
import { i18n } from '@/app/plugins/i18n'
import { getApiErrorMessage } from '@/shared/utils/apiError'
import { searchApi } from '../api/searchApi'
import type { AskAiAnswer } from '../types'

/**
 * State for "Ask AI". Every question costs money, so nothing here runs on its
 * own: `loadAccess()` only asks whether the user may use it, and `ask()` runs
 * only when the user submits in AI mode.
 */
export function useAskAi() {
  /** Super admins, or anyone a super admin has granted it to. */
  const allowed = ref(false)
  /** Questions left this hour. */
  const remaining = ref(0)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const result = ref<AskAiAnswer | null>(null)
  /** The question the answer on screen belongs to. */
  const askedQuestion = ref('')

  async function loadAccess(): Promise<void> {
    try {
      const access = await searchApi.askAccess()
      allowed.value = access.allowed
      remaining.value = access.remaining
    } catch {
      // No access check, no AI mode: plain search still works.
      allowed.value = false
    }
  }

  async function ask(question: string): Promise<void> {
    const trimmed = question.trim()
    if (!allowed.value || loading.value || remaining.value <= 0 || trimmed === '') return
    loading.value = true
    error.value = null
    askedQuestion.value = trimmed
    try {
      result.value = await searchApi.ask(trimmed)
      remaining.value = result.value.remaining
    } catch (err) {
      result.value = null
      error.value = getApiErrorMessage(err, i18n.global.t('search.ai.failed'))
    } finally {
      loading.value = false
    }
  }

  function reset(): void {
    result.value = null
    error.value = null
    askedQuestion.value = ''
  }

  return { allowed, remaining, loading, error, result, askedQuestion, loadAccess, ask, reset }
}
