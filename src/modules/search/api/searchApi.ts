import { http } from '@/app/plugins/axios'
import { API_ENDPOINTS } from '@/app/config/api'
import { STUDENT_STATUSES } from '../types'
import type {
  AskAiAccess,
  AskAiAnswer,
  LookupOption,
  ParsedFilterKey,
  ParsedFilters,
  SearchMeta,
  SearchMode,
  SearchQueryInput,
  SearchResponse,
  SearchResult,
  StudentMatch,
  StudentStatus,
} from '../types'

/**
 * `POST /v1/search` — hybrid semantic + keyword search.
 *
 * Declared here rather than in `src/app/config/api.ts`: that file belongs to the
 * app shell, and this module owns its own endpoint until the integrator chooses
 * to lift it. See WIRING.md.
 *
 * Role note, verified live: `PipelinePolicy::search()` grants every role,
 * including `faculty_staff` — the service confines a faculty-only caller to
 * their own faculties rather than refusing them. That is why `/search` is the
 * one route in this module's neighbourhood with no `meta.roles` allowlist.
 */
const SEARCH_ENDPOINT = '/v1/search'

/** "Ask AI" — `AskArchiveController`. */
const ASK_ENDPOINT = '/v1/search/ask'
const ASK_ACCESS_ENDPOINT = '/v1/search/ask/access'
const SEARCH_EXPORT_ENDPOINT = '/v1/search/export'
const ASK_EXPORT_ENDPOINT = '/v1/search/ask/export'

interface AskAiCitationResource {
  label: string
  kind: string
  content_id: string | null
  student_document_id: string
  page_number: number | null
  student_id: string | null
  student_name: string | null
  student_number: string | null
  faculty_name: string | null
}

interface AskAiResponseBody {
  data: {
    answer: string
    citations: AskAiCitationResource[]
    pages_sent: number
    records_sent?: number
  }
  meta: { remaining: number; budget_reached?: boolean }
}

interface AskAccessResource {
  allowed: boolean
  remaining?: number
  budget_reached?: boolean
  month_spent_usd?: number
  monthly_budget_usd?: number
}

/**
 * Safety valve for the lookup loops below. The academic endpoints hard-code
 * `paginate(10)` and ignore `per_page`, so a full list has to be walked page by
 * page; 20 pages (200 rows) is far past any realistic faculty/program count and
 * stops a bad `last_page` from spinning the browser.
 */
const MAX_LOOKUP_PAGES = 20

// ── Wire shapes (snake_case, exactly as Laravel sends them) ─────────────────

/** `App\Http\Resources\Pipeline\SearchResultResource`. */
interface SearchResultResource {
  /**
   * `document_contents.id`, `student_documents.id` and `students.id` are all
   * `uuid` primary keys (see `create_document_contents_table`,
   * `create_student_documents_table`, `create_students_table`) — strings on the
   * wire, never integers. Coercing them with `Number()` yields `NaN`, which
   * would silently null out every student link on the results page.
   */
  content_id: string
  student_document_id: string
  content: string | null
  page_number: number | null
  file_number: string | null
  student_id: string | null
  student_name: string | null
  student_number: string | null
  faculty_name: string | null
  program_name: string | null
  /**
   * Always a JSON number — settled from the backend source, not from a live
   * response, because there cannot be one here.
   *
   * `POST /v1/search` cannot run against the development database at all.
   * `HybridSearchService` tries pgvector first and falls back to a PostgreSQL
   * `tsvector` query, and *both* halves are Postgres-only: the fallback SQL
   * uses `ts_rank(...)` and the `@@` operator, which sqlite rejects outright
   * (`unrecognized token: "@"`), so the endpoint answers 500 for every role on
   * the local stack. The request shape below *is* verified against
   * `SearchRequest` — a 2-char minimum, a 500-char maximum and
   * `filters.faculty_id` / `program_id` / `student_status` all bounce with the
   * expected 422 — but the *response* body has never been observed.
   *
   * The type does not need one. `SearchResultResource::toArray()` emits
   * `'similarity_score' => round($this->similarity_score, 4)`, and PHP's
   * `round()` returns `float` unconditionally — it coerces a numeric string on
   * the way in, and `round(null, 4)` is `0.0` — so a Postgres `numeric`
   * arriving through PDO as a string cannot reach the wire as one, and the
   * field can never be `null`.
   *
   * The scale is settled the same way: `SemanticSearchService` emits
   * `1 - (vector <=> vector)` (0..1) and `HybridSearchService` emits
   * `ts_rank(...)` (open scale) — which is what `SimilarityBar` already
   * assumes. What still needs a Postgres deployment is the *distribution* of
   * the value, not its type.
   */
  similarity_score: number
}

/** `ParsedSearchQuery::toArray()` — what the backend read out of the query. */
interface ParsedFiltersResource {
  academic_year: { from: number; to: number | null } | null
  faculty: { id: number; name: string | null } | null
  student_status: string | null
  remainder: string | null
}

/** The `additional(['meta' => …])` block on the search response. */
interface SearchMetaResource {
  search_mode: string
  query: string
  total_results: number
  fallback_reason: string | null
  parsed_filters?: ParsedFiltersResource | null
}

/** `AppHttpResourcesPipelineStudentMatchResource`. */
interface StudentMatchResource {
  student_id: string
  student_name: string | null
  student_number: string | null
  student_status: string | null
  ai_student_status: string | null
  faculty_name: string | null
  enrollment_year: number | null
  academic_year: string | null
  evidence: { student_document_id: string; page_number: number; reason: string } | null
}

interface SearchResponseBody {
  data: SearchResultResource[]
  /** Present on every response; filled only when `search_mode` is "filtered". */
  students?: StudentMatchResource[]
  meta: SearchMetaResource
}

/** Request body accepted by `SearchRequest`. */
interface SearchPayload {
  query: string
  limit?: number
  filters?: {
    faculty_id?: number
    program_id?: number
    student_status?: string
  }
  ignore_filters?: ParsedFilterKey[]
}

/** `FacultyResource` / `ProgramResource` — only the fields the selects need. */
interface AcademicResource {
  id: number
  name_ar: string | null
  name_en: string | null
  /** Programs only: eager-loaded on the index endpoint. */
  faculty?: { id: number } | null
}

interface PaginatedBody<T> {
  data: T[]
  meta?: { current_page?: number; last_page?: number }
}

// ── Mappers ────────────────────────────────────────────────────────────────

/**
 * Guards the one thing the wire types cannot: a `NaN`/`Infinity` that survived
 * `JSON.parse` (or a field the backend dropped entirely). No string branch —
 * both callers below are typed `number | null`, and the `round()` note on
 * `similarity_score` is why.
 */
function toNumberOrNull(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  return Number.isFinite(value) ? value : null
}

/** Narrows the wire string onto the `SearchMode` union. */
function toMode(raw: string): SearchMode {
  if (raw === 'keyword' || raw === 'student_number' || raw === 'filtered') return raw
  return 'semantic'
}

function toStatus(raw: string | null | undefined): StudentStatus | null {
  return STUDENT_STATUSES.find((status) => status === raw) ?? null
}

function toFilterKey(raw: string): ParsedFilterKey {
  return raw === 'student_status' || raw === 'faculty' ? raw : 'academic_year'
}

function parsedFromResource(
  resource: ParsedFiltersResource | null | undefined,
): ParsedFilters | null {
  if (!resource) return null
  return {
    academicYear: resource.academic_year ?? null,
    faculty: resource.faculty
      ? { id: resource.faculty.id, name: resource.faculty.name ?? '' }
      : null,
    studentStatus: toStatus(resource.student_status),
    remainder: resource.remainder ?? '',
  }
}

function studentFromResource(resource: StudentMatchResource): StudentMatch {
  return {
    studentId: resource.student_id,
    studentName: resource.student_name,
    studentNumber: resource.student_number,
    studentStatus: toStatus(resource.student_status),
    aiStudentStatus: toStatus(resource.ai_student_status),
    facultyName: resource.faculty_name,
    enrollmentYear: toNumberOrNull(resource.enrollment_year),
    academicYear: resource.academic_year,
    evidence: resource.evidence
      ? {
          studentDocumentId: resource.evidence.student_document_id,
          pageNumber: resource.evidence.page_number,
          reason: toFilterKey(resource.evidence.reason),
        }
      : null,
  }
}

function resultFromResource(resource: SearchResultResource): SearchResult {
  return {
    contentId: resource.content_id,
    studentDocumentId: resource.student_document_id,
    content: resource.content ?? '',
    pageNumber: toNumberOrNull(resource.page_number),
    fileNumber: resource.file_number,
    // Passed through, not coerced — see the note on `SearchResultResource`.
    studentId: resource.student_id,
    studentName: resource.student_name,
    studentNumber: resource.student_number,
    facultyName: resource.faculty_name,
    programName: resource.program_name,
    similarityScore: toNumberOrNull(resource.similarity_score) ?? 0,
  }
}

function metaFromResource(
  resource: SearchMetaResource | undefined,
  fallbackCount: number,
): SearchMeta {
  return {
    mode: toMode(resource?.search_mode ?? 'semantic'),
    query: resource?.query ?? '',
    totalResults: resource?.total_results ?? fallbackCount,
    fallbackReason: resource?.fallback_reason ?? null,
    parsedFilters: parsedFromResource(resource?.parsed_filters),
  }
}

/** camelCase UI model -> snake_case request body. Empty filters are dropped. */
function toPayload(input: SearchQueryInput): SearchPayload {
  const payload: SearchPayload = { query: input.query.trim() }

  if (input.limit !== undefined) payload.limit = input.limit

  const filters: NonNullable<SearchPayload['filters']> = {}
  if (input.filters?.facultyId != null) filters.faculty_id = input.filters.facultyId
  if (input.filters?.programId != null) filters.program_id = input.filters.programId
  if (input.filters?.studentStatus) filters.student_status = input.filters.studentStatus

  // `filters` is `sometimes|array` server-side — omit it entirely rather than
  // sending an empty object, so the query reads the same in the API logs.
  if (Object.keys(filters).length > 0) payload.filters = filters
  if (input.ignoreFilters && input.ignoreFilters.length > 0)
    payload.ignore_filters = input.ignoreFilters

  return payload
}

function lookupFromResource(resource: AcademicResource): LookupOption {
  const nameAr = resource.name_ar ?? resource.name_en ?? String(resource.id)
  const nameEn = resource.name_en ?? nameAr
  return {
    id: resource.id,
    nameAr,
    nameEn,
    facultyId: resource.faculty?.id ?? null,
  }
}

/**
 * Walks every page of a Laravel-paginated index. Used only for the two small
 * lookup lists that feed the filter selects — never for result sets, which stay
 * bounded by the search `limit`.
 */
async function fetchAllPages(
  url: string,
  params: Record<string, string | number> = {},
): Promise<AcademicResource[]> {
  const rows: AcademicResource[] = []
  let page = 1
  let lastPage = 1

  do {
    const { data } = await http.get<PaginatedBody<AcademicResource>>(url, {
      params: { ...params, page },
    })
    rows.push(...(data.data ?? []))
    lastPage = data.meta?.last_page ?? 1
    page += 1
  } while (page <= lastPage && page <= MAX_LOOKUP_PAGES)

  return rows
}

/**
 * POSTs `body` and saves the response as a file. The server names the file in
 * Content-Disposition; `fallback` is used only when that header is unreadable.
 */
async function downloadFile(url: string, body: unknown, fallback: string): Promise<void> {
  const response = await http.post<Blob>(url, body, { responseType: 'blob' })
  const disposition = String(response.headers['content-disposition'] ?? '')
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)
  const name = match?.[1] ? decodeURIComponent(match[1]) : fallback

  const href = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = href
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(href)
}

// ── Public API ─────────────────────────────────────────────────────────────

export const searchApi = {
  /**
   * Downloads every result of a search as an Excel file. The server re-runs
   * the search, so the file holds every match, not only the rows on screen;
   * the page `limit` is dropped because it does not apply to an export.
   * Archivists and super admins only.
   */
  exportResults: async (input: SearchQueryInput): Promise<void> => {
    await downloadFile(
      SEARCH_EXPORT_ENDPOINT,
      toPayload({ ...input, limit: undefined }),
      'search-results.xlsx',
    )
  },

  /**
   * Downloads the sources an Ask AI answer cited. Nothing is asked again: only
   * the citations' ids are sent, and the server reads every name back itself.
   */
  exportAskAnswer: async (question: string, answer: AskAiAnswer): Promise<void> => {
    await downloadFile(
      ASK_EXPORT_ENDPOINT,
      {
        question: question.trim(),
        answer: answer.answer,
        citations: answer.citations.map((c) => ({
          label: c.label,
          kind: c.kind,
          student_id: c.studentId ?? null,
          student_document_id: c.studentDocumentId ?? null,
          page_number: c.pageNumber,
        })),
      },
      'ask-ai-sources.xlsx',
    )
  },

  /**
   * Runs a search. Never paginated: the endpoint returns at most `limit` rows
   * (default 20, max 100) in one shot, so there is no `page`/`per_page` to hand
   * to `useServerTable`.
   */
  search: async (input: SearchQueryInput): Promise<SearchResponse> => {
    const { data } = await http.post<SearchResponseBody>(SEARCH_ENDPOINT, toPayload(input))
    const results = (data.data ?? []).map(resultFromResource)
    const students = (data.students ?? []).map(studentFromResource)
    return { results, students, meta: metaFromResource(data.meta, results.length) }
  },

  /** Whether this user may use "Ask AI", and how many questions are left today. */
  askAccess: async (): Promise<AskAiAccess> => {
    const { data } = await http.get<{ data: AskAccessResource }>(ASK_ACCESS_ENDPOINT)
    const raw = data.data
    return {
      allowed: raw.allowed === true,
      remaining: raw.remaining ?? 0,
      budgetReached: raw.budget_reached === true,
      // Sent to super admins only.
      spend:
        raw.month_spent_usd === undefined
          ? null
          : {
              monthSpentUsd: Number(raw.month_spent_usd) || 0,
              monthlyBudgetUsd: Number(raw.monthly_budget_usd) || 0,
            },
    }
  },

  /** Sends the best-matching pages and the question to the AI. Costs money on every call. */
  ask: async (question: string): Promise<AskAiAnswer> => {
    const { data } = await http.post<AskAiResponseBody>(ASK_ENDPOINT, { question: question.trim() })
    return {
      answer: data.data.answer ?? '',
      pagesSent: data.data.pages_sent ?? 0,
      recordsSent: data.data.records_sent ?? 0,
      remaining: data.meta?.remaining ?? 0,
      budgetReached: data.meta?.budget_reached === true,
      citations: (data.data.citations ?? []).map((c) => ({
        label: c.label,
        kind: c.kind === 'record' ? 'record' : 'page',
        contentId: c.content_id,
        studentDocumentId: c.student_document_id,
        pageNumber: toNumberOrNull(c.page_number),
        studentId: c.student_id,
        studentName: c.student_name,
        studentNumber: c.student_number,
        facultyName: c.faculty_name,
      })),
    }
  },

  /** Faculties for the filter select. */
  faculties: async (): Promise<LookupOption[]> => {
    const rows = await fetchAllPages(API_ENDPOINTS.faculties.list)
    return rows.map(lookupFromResource)
  },

  /**
   * Programs for the filter select, optionally narrowed to one faculty.
   * `ProgramController` allows an exact `faculty_id` filter through
   * spatie/laravel-query-builder, hence the `filter[…]` parameter spelling.
   */
  programs: async (facultyId?: number | null): Promise<LookupOption[]> => {
    const params: Record<string, string | number> = {}
    if (facultyId != null) params['filter[faculty_id]'] = facultyId
    const rows = await fetchAllPages(API_ENDPOINTS.programs.list, params)
    return rows.map(lookupFromResource)
  },
}
