<!-- src/modules/users/pages/UserDetailPage.vue -->
<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import axios from 'axios'
import { ArrowLeft, Pencil, Sparkles } from 'lucide-vue-next'
import AppErrorState from '@/shared/components/AppErrorState.vue'
import { formatDate } from '@/shared/utils/date'
import { useToasts } from '@/shared/composables/useToasts'
import { getApiErrorMessage } from '@/shared/utils/apiError'
import UserStatusBadge from '../components/UserStatusBadge.vue'
import CreateUserDialog from '../components/CreateUserDialog.vue'
import { useUsersStore } from '../stores/useUsersStore'
import { toUpdateInput, usersApi } from '../api/usersApi'
import type { User, UserInput } from '../types'

const store = useUsersStore()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const toasts = useToasts()

// Verified against the running API: `users.id` is a UUID string (`HasUuids` on
// the `User` model) — e.g. `01a03de0-775c-7004-b340-88a0f53663b5`, which
// `parseInt` would silently turn into `1`. Keep it a string end to end.
const userId = computed(() => {
  const raw = Array.isArray(route.params.id) ? route.params.id[0] : route.params.id
  return raw || null
})

const user = ref<User | null>(null)
const notFound = ref(false)
const loadError = ref<string | null>(null)

/**
 * A 404 and a dropped connection are different answers. `load` used to fold
 * every failure into `notFound`, so a 500 or a timeout told the operator the
 * record does not exist — and the only way to re-attempt was to navigate away
 * and back, because the not-found branch offers no retry.
 */
async function load() {
  if (!userId.value) return
  notFound.value = false
  loadError.value = null
  try {
    user.value = await store.fetchUser(userId.value)
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 404) {
      notFound.value = true
    } else {
      loadError.value = store.error ?? t('users.detail.loadError')
    }
  }
}

onMounted(load)

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

// Ask AI access
const aiSaving = ref(false)

async function toggleAiSearch() {
  if (!user.value || aiSaving.value) return
  const allowed = !user.value.canUseAiSearch
  aiSaving.value = true
  try {
    user.value = await usersApi.setAiSearch(user.value.id, allowed)
    toasts.success(t(allowed ? 'users.detail.aiSearch.granted' : 'users.detail.aiSearch.revoked'))
  } catch (err) {
    toasts.error(getApiErrorMessage(err, t('users.toast.saveFailed')))
  } finally {
    aiSaving.value = false
  }
}

// Edit dialog
const editOpen = ref(false)

async function handleSave(data: UserInput) {
  if (!user.value) return
  try {
    // `toUpdateInput` drops an email the operator did not change — the backend
    // re-validates `ends_with:@limu.edu.ly` on whatever is sent.
    user.value = await store.updateUser(user.value.id, toUpdateInput(data, user.value))
    toasts.success(t('users.toast.updated'))
    editOpen.value = false
  } catch (err) {
    toasts.error(getApiErrorMessage(err, t('users.toast.saveFailed')))
  }
}
</script>

<template>
  <!-- Loading -->
  <div v-if="!user && store.loading" class="flex items-center justify-center py-24">
    <p class="text-text-secondary font-sans">{{ t('users.detail.loading') }}</p>
  </div>

  <!-- Load failed for any reason other than "gone" — retryable -->
  <AppErrorState
    v-else-if="loadError"
    :title="t('users.detail.loadError')"
    :description="loadError"
    @retry="load"
  />

  <!-- Genuinely not there -->
  <div v-else-if="!user || notFound" class="flex flex-col items-center justify-center py-24 gap-4">
    <p class="text-text-secondary font-sans">{{ t('users.detail.notFound') }}</p>
    <button
      class="px-4 py-2 bg-primary text-white rounded-lg text-sm font-display"
      @click="router.push('/users')"
    >
      {{ t('users.detail.backToUsers') }}
    </button>
  </div>

  <div v-else class="flex flex-col gap-6">
    <!-- Profile header -->
    <div class="bg-primary-dark rounded-[10px] px-8 py-6 flex items-center gap-5">
      <div class="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center shrink-0">
        <span class="text-xl font-display font-semibold text-white">{{ initials(user.name) }}</span>
      </div>
      <div>
        <div class="flex items-center gap-3 mb-1">
          <h1 class="text-xl font-display font-semibold text-white">{{ user.name }}</h1>
          <UserStatusBadge :status="user.status" />
        </div>
        <p class="text-sm text-white/70 font-sans">{{ user.email }}</p>
      </div>
    </div>

    <!-- Info blocks -->
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
      <div class="bg-white rounded-[10px] border border-border p-5 shadow-sm">
        <p class="text-xs text-text-muted font-display mb-1">{{ t('users.detail.role') }}</p>
        <p class="text-base font-display font-semibold text-text-primary">
          {{ t(`common.roles.${user.role}`) }}
        </p>
      </div>
      <div class="bg-white rounded-[10px] border border-border p-5 shadow-sm">
        <p class="text-xs text-text-muted font-display mb-1">{{ t('users.detail.faculties') }}</p>
        <p class="text-base font-display font-semibold text-text-primary">
          {{ user.faculties.length ? user.faculties.map((f) => f.nameEN).join(', ') : '-' }}
        </p>
      </div>
      <div class="bg-white rounded-[10px] border border-border p-5 shadow-sm">
        <p class="text-xs text-text-muted font-display mb-1">{{ t('users.detail.createdAt') }}</p>
        <p class="text-base font-display font-semibold text-text-primary">
          {{ formatDate(user.createdAt) }}
        </p>
      </div>
    </div>

    <!-- Ask AI: every question costs money, so a super admin decides who may ask. -->
    <div
      class="bg-white rounded-[10px] border border-border p-5 shadow-sm flex flex-wrap items-center justify-between gap-4"
    >
      <div class="flex items-start gap-3 min-w-0">
        <Sparkles class="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <div class="min-w-0">
          <p class="text-base font-display font-semibold text-text-primary">
            {{ t('users.detail.aiSearch.title') }}
          </p>
          <p class="text-sm font-sans text-text-secondary">
            {{
              user.role === 'super_admin'
                ? t('users.detail.aiSearch.alwaysOn')
                : t('users.detail.aiSearch.description')
            }}
          </p>
        </div>
      </div>
      <button
        v-if="user.role !== 'super_admin'"
        type="button"
        role="switch"
        :aria-checked="user.canUseAiSearch"
        :aria-label="t('users.detail.aiSearch.title')"
        :disabled="aiSaving"
        class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50"
        :class="user.canUseAiSearch ? 'bg-primary' : 'bg-border'"
        @click="toggleAiSearch"
      >
        <span
          class="inline-block h-5 w-5 rounded-full bg-white shadow transition-transform"
          :class="
            user.canUseAiSearch
              ? 'translate-x-[22px] rtl:-translate-x-[22px]'
              : 'translate-x-0.5 rtl:-translate-x-0.5'
          "
        />
      </button>
    </div>

    <!-- Permissions and activity are not shown: the backend exposes no
         endpoints for them yet. -->

    <!-- Bottom actions -->
    <div class="flex items-center justify-end gap-3 pt-2">
      <button
        class="flex items-center gap-2 px-5 py-2 rounded-lg border border-border text-sm font-display font-medium text-text-secondary hover:bg-surface transition-colors"
        @click="router.push('/users')"
      >
        <ArrowLeft class="w-4 h-4 rtl:-scale-x-100" />
        {{ t('users.detail.back') }}
      </button>
      <button
        class="flex items-center gap-2 px-5 py-2 rounded-lg bg-primary text-white text-sm font-display font-medium hover:bg-primary-mid transition-colors"
        @click="editOpen = true"
      >
        <Pencil class="w-4 h-4" />
        {{ t('users.detail.edit') }}
      </button>
    </div>
  </div>

  <!-- Edit dialog -->
  <CreateUserDialog
    :open="editOpen"
    :user="user"
    :loading="store.loading"
    :error="store.error"
    @close="editOpen = false"
    @save="handleSave"
  />
</template>
