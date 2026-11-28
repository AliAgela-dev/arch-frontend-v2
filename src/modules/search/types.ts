// Types for the Search module.
// These are the camelCase shapes the UI works with — `api/searchApi.ts` maps
// them to/from the backend's snake_case wire format.

/**
 * Which engine answered the search.
 *
 * `semantic` is pgvector cosine similarity over document embeddings (the happy
 * path). `keyword` means the semantic search threw and `HybridSearchService`
 * fell back to a PostgreSQL `tsvector` query — recall drops sharply, so the UI
 * has to say so loudly. `student_number` means the query was a bare 4–6 digit
 * student number and the backend answered with an exact lookup: every result
 * is that student's own document, and the similarity of 1.0 is not a score.
 * `filtered` means the query was made only of facts the extractor stores (a
 * year, a faculty, a status): the backend filtered on them exactly and answered
 * with one row per student (`students`) instead of page hits.
 */
export type SearchMode = 'semantic' | 'keyword' | 'student_number' | 'filtered'

/** `App\Enums\StudentStatus` — the values the `student_status` filter accepts. */
export const STUDENT_STATUSES = [
  'draft',
  'active',
  'graduated',
  'transferred',
  'withdrawn',
  'suspended',
] as const

export type StudentStatus = (typeof STUDENT_STATUSES)[number]

/** One matching page of one document. */
export interface SearchResult {
  /** `document_contents.id` — unique per page, the row key. A UUID. */
  contentId: string
  /** `student_documents.id` — a UUID (`StudentDocument` uses `HasUuids`). */
  studentDocumentId: string
  /** Matching text, already truncated to 200 chars by the backend. */
  content: string
  pageNumber: number | null
  fileNumber: string | null
  /**
   * `students.id` — a UUID. Null when the document is not attached to a
   * student yet.
   */
  studentId: string | null
  studentName: string | null
  studentNumber: string | null
  /** Arabic faculty name (`faculties.name_ar`). */
  facultyName: string | null
  /** Arabic program name (`programs.name_ar`). */
  programName: string | null
  /**
   * `1 - cosine_distance` in semantic mode (0..1, higher is better) or
   * `ts_rank` in keyword mode — where the number is a relevance rank on an
   * open scale, NOT a percentage. `SearchModeBadge` / `SimilarityBar` label it
   * differently per mode for that reason.
   */
  similarityScore: number
}

/** The `meta` block the search endpoint attaches next to `data`. */
export interface SearchMeta {
  mode: SearchMode
  /** Echo of the query the backend actually ran. */
  query: string
  totalResults: number
  /** Exception message that forced the keyword fallback; null in semantic mode. */
  fallbackReason: string | null
  /** The filters read out of the query text; null when it held none. */
  parsedFilters: ParsedFilters | null
}

/** A filter read from the query that the user can switch off (`ignore_filters`). */
export type ParsedFilterKey = 'academic_year' | 'faculty' | 'student_status'

/** What the backend understood from the query text (`QueryFilterParser`). */
export interface ParsedFilters {
  /** "2022" is `{ from: 2022, to: null }`; "2022-2023" is `{ from: 2022, to: 2023 }`. */
  academicYear: { from: number; to: number | null } | null
  faculty: { id: number; name: string } | null
  studentStatus: StudentStatus | null
  /** The words left after the filters; searched by meaning when not empty. */
  remainder: string
}

/** One student matched by a filter-only search (`StudentMatchResource`). */
export interface StudentMatch {
  studentId: string
  studentName: string | null
  studentNumber: string | null
  studentStatus: StudentStatus | null
  /** What the AI read off the documents; stands in while the student is a draft. */
  aiStudentStatus: StudentStatus | null
  facultyName: string | null
  enrollmentYear: number | null
  /** As printed, e.g. "2022-2023" or "2023-2022". */
  academicYear: string | null
  /** The page that shows why the student matched; null when only the record did. */
  evidence: { studentDocumentId: string; pageNumber: number; reason: ParsedFilterKey } | null
}

export interface SearchResponse {
  results: SearchResult[]
  /** Filled only in `filtered` mode. */
  students: StudentMatch[]
  meta: SearchMeta
}

/** Optional narrowing sent as `filters` in the request body. */
export interface SearchFilters {
  facultyId: number | null
  programId: number | null
  studentStatus: StudentStatus | null
}

export interface SearchQueryInput {
  query: string
  /** Backend caps this at 100 and defaults to 20 when omitted. */
  limit?: number
  filters?: SearchFilters
  /** Filters read from the query text that the user switched off. */
  ignoreFilters?: ParsedFilterKey[]
}

/**
 * Hits collapsed by document: the API returns one row per matching *page*, and
 * a single file can match many times over. Grouping keeps a 40-page student
 * file from burying every other result.
 */
export interface SearchResultGroup {
  studentDocumentId: string
  fileNumber: string | null
  studentId: string | null
  studentName: string | null
  studentNumber: string | null
  facultyName: string | null
  programName: string | null
  /** Best score in the group — what the group list is ordered by. */
  topScore: number
  hits: SearchResult[]
}

/**
 * A faculty or program as the filter selects need it. Both names are carried so
 * the select can follow the UI locale without the api layer knowing about i18n.
 */
export interface LookupOption {
  id: number
  nameAr: string
  nameEn: string
  /** Programs only — lets the UI keep filtering client-side if needed. */
  facultyId?: number | null
}

/** Query validation bounds, mirrored from `SearchRequest::rules()`. */
/**
 * Changing this means editing `search.form.tooShort` in both locales.
 * `count` selects a plural form there, and the Arabic writes the numbers into
 * the forms themselves ("حرفًا واحدًا" / "حرفين") because Arabic uses a dual —
 * raising the minimum to 3 would silently leave the message saying "at least
 * two characters".
 */
export const QUERY_MIN_LENGTH = 2
export const QUERY_MAX_LENGTH = 500

/** Result-count choices offered in the UI; the backend allows 1..100. */
export const LIMIT_OPTIONS = [20, 50, 100] as const

export const DEFAULT_LIMIT = 20

/** One page the AI's answer cites; `label` is how the answer text refers to it ("P3"). */
export interface AskAiCitation {
  label: string
  /** "record": a student's extracted facts (S labels); "page": one scanned page (P labels). */
  kind: 'record' | 'page'
  contentId: string | null
  studentDocumentId: string
  pageNumber: number | null
  studentId: string | null
  studentName: string | null
  studentNumber: string | null
  facultyName: string | null
}

/** `POST /v1/search/ask`: an answer written only from the pages that were sent. */
export interface AskAiAnswer {
  /** Empty when no page matched, so nothing was sent to the AI. */
  answer: string
  citations: AskAiCitation[]
  pagesSent: number
  /** Student records sent alongside the pages. */
  recordsSent: number
  /** Questions left today. */
  remaining: number
  /** This month's Ask AI budget is used up, for everyone. */
  budgetReached: boolean
}

/** `GET /v1/search/ask/access`: whether to show the button at all. */
export interface AskAiAccess {
  allowed: boolean
  /** Questions left today. */
  remaining: number
  /** This month's Ask AI budget is used up, for everyone. */
  budgetReached: boolean
  /** Super admins only: what Ask AI has cost this month, and the cap (0 = none). */
  spend: AskAiSpend | null
}

export interface AskAiSpend {
  monthSpentUsd: number
  monthlyBudgetUsd: number
}

/** The search page's two modes: find pages and students, or ask the AI. */
export type SearchPageMode = 'search' | 'ai'
