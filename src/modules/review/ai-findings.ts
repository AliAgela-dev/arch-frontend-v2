/**
 * What the vision extractor reported beyond the six identity fields.
 *
 * The backend keeps these inside `additional_fields` (see `RefinementData` in
 * arch-backend), so they arrive as untyped JSON. This narrows the keys the
 * extractor is known to write; anything malformed is dropped rather than
 * rendered half-formed. The raw values stay editable in `AdditionalFieldsEditor`.
 */

/** `student_status` values the extractor may return (a subset of the student enum). */
export const AI_STUDENT_STATUSES = ['active', 'suspended', 'withdrawn', 'graduated'] as const

export type AiStudentStatus = (typeof AI_STUDENT_STATUSES)[number]

/** Whether the upload was the student's whole folder or only part of it. */
export const AI_UPLOAD_SCOPES = ['full_folder', 'partial'] as const

export type AiUploadScope = (typeof AI_UPLOAD_SCOPES)[number]

export interface AiFacultyTransfer {
  fromCollege: string | null
  toCollege: string | null
  /** `YYYY-MM-DD` as read off the form, or null. */
  date: string | null
  /** null when the form does not say. */
  approved: boolean | null
}

export interface AiPreviousUniversity {
  name: string
  country: string | null
  facultyOrProgram: string | null
  transferDate: string | null
  creditedCourses: boolean | null
}

export interface AiFindings {
  /** Short notes for the reviewer; empty when the extractor had none. */
  concerns: string[]
  uploadScope: AiUploadScope | null
  /** null for a partial upload with no status document, or when not reported. */
  status: AiStudentStatus | null
  statusEvidence: string | null
  facultyTransfer: AiFacultyTransfer | null
  previousUniversity: AiPreviousUniversity | null
  /** True when the student number came from the scan's file name. */
  numberFromFileName: boolean
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function flag(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function concernsFrom(value: unknown): string[] {
  if (typeof value === 'string') return text(value) ? [value.trim()] : []
  if (!Array.isArray(value)) return []
  return value.map(text).filter((item): item is string => item !== null)
}

function statusFrom(value: unknown): AiStudentStatus | null {
  return AI_STUDENT_STATUSES.find((status) => status === value) ?? null
}

function scopeFrom(value: unknown): AiUploadScope | null {
  return AI_UPLOAD_SCOPES.find((scope) => scope === value) ?? null
}

function transferFrom(value: unknown): AiFacultyTransfer | null {
  const raw = record(value)
  if (!raw) return null
  const transfer: AiFacultyTransfer = {
    fromCollege: text(raw.from_college),
    toCollege: text(raw.to_college),
    date: text(raw.date),
    approved: flag(raw.approved),
  }
  return transfer.fromCollege || transfer.toCollege ? transfer : null
}

function previousUniversityFrom(value: unknown): AiPreviousUniversity | null {
  const raw = record(value)
  const name = raw ? text(raw.name) : null
  if (!raw || !name) return null
  return {
    name,
    country: text(raw.country),
    facultyOrProgram: text(raw.faculty_or_program),
    transferDate: text(raw.transfer_date),
    creditedCourses: flag(raw.credited_courses),
  }
}

export function aiFindingsFrom(fields: Record<string, unknown> | null | undefined): AiFindings {
  const source = fields ?? {}
  return {
    concerns: concernsFrom(source.review_concerns),
    uploadScope: scopeFrom(source.upload_scope),
    status: statusFrom(source.student_status),
    statusEvidence: text(source.status_evidence),
    facultyTransfer: transferFrom(source.faculty_transfer),
    previousUniversity: previousUniversityFrom(source.previous_university),
    numberFromFileName: source.student_number_source === 'file_name',
  }
}

/** True when there is anything worth a panel at all. */
export function hasAiFindings(findings: AiFindings): boolean {
  return (
    findings.concerns.length > 0 ||
    findings.uploadScope !== null ||
    findings.status !== null ||
    findings.facultyTransfer !== null ||
    findings.previousUniversity !== null ||
    findings.numberFromFileName
  )
}
