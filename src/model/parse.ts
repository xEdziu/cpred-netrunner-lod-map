import type { z } from 'zod'
import { migrate } from './migrate'
import { projectSchema } from './schema/project'
import type { Project } from './schema/project'

export type ParseResult = { ok: true; project: Project } | { ok: false; errors: string[] }

/** Imported files larger than this are rejected before parsing. */
export const MAX_IMPORT_BYTES = 50 * 1024 * 1024
export const MAX_ERROR_LINES = 20

const TYPE_NAMES: Record<string, string> = {
  string: 'tekst',
  number: 'liczba',
  int: 'liczba całkowita',
  boolean: 'wartość logiczna',
  array: 'lista',
  object: 'obiekt',
  null: 'null',
  undefined: 'brak wartości',
}

function formatPath(path: readonly PropertyKey[]): string {
  let out = ''
  for (const segment of path) {
    if (typeof segment === 'number') out += `[${segment}]`
    else out += out ? `.${String(segment)}` : String(segment)
  }
  return out || '(plik)'
}

function describeIssue(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case 'invalid_type':
      return `nieprawidłowy typ (oczekiwano: ${TYPE_NAMES[issue.expected] ?? issue.expected})`
    case 'too_small': {
      const min = String(issue.minimum)
      if (issue.origin === 'string') return `tekst za krótki (min. ${min} znaków)`
      if (issue.origin === 'array') return `za mało elementów (min. ${min})`
      return issue.inclusive
        ? `wartość za mała (min. ${min})`
        : `wartość musi być większa niż ${min}`
    }
    case 'too_big': {
      const max = String(issue.maximum)
      if (issue.origin === 'string') return `tekst za długi (max. ${max} znaków)`
      if (issue.origin === 'array') return `za dużo elementów (max. ${max})`
      return issue.inclusive
        ? `wartość za duża (max. ${max})`
        : `wartość musi być mniejsza niż ${max}`
    }
    case 'invalid_value':
      return `niedozwolona wartość (dozwolone: ${issue.values.map((v) => JSON.stringify(v)).join(', ')})`
    case 'unrecognized_keys':
      return `nieznane pola: ${issue.keys.join(', ')}`
    case 'invalid_union':
      return 'nieznany wariant (brak dopasowania)'
    case 'invalid_key':
      return 'nieprawidłowy klucz'
    case 'invalid_element':
      return 'nieprawidłowy element'
    case 'not_multiple_of':
      return 'nieprawidłowa wielokrotność'
    default:
      // custom issues and regex/format issues carry Polish messages from the schema
      return issue.message
  }
}

export function formatIssues(issues: readonly z.core.$ZodIssue[]): string[] {
  const lines = issues.map((issue) => `${formatPath(issue.path)}: ${describeIssue(issue)}`)
  if (lines.length <= MAX_ERROR_LINES) return lines
  return [...lines.slice(0, MAX_ERROR_LINES), `…i ${lines.length - MAX_ERROR_LINES} więcej`]
}

/** Migrates and validates a raw (already JSON-parsed) project. */
export function parseProject(raw: unknown): ParseResult {
  const migrated = migrate(raw)
  if (!migrated.ok) return { ok: false, errors: [migrated.error] }
  const result = projectSchema.safeParse(migrated.value)
  if (!result.success) return { ok: false, errors: formatIssues(result.error.issues) }
  return { ok: true, project: result.data }
}

export function exceedsLimit(text: string): boolean {
  // UTF-8 uses 1..3 bytes per UTF-16 unit, so only borderline sizes need an exact count.
  if (text.length > MAX_IMPORT_BYTES) return true
  if (text.length * 3 <= MAX_IMPORT_BYTES) return false
  return new Blob([text]).size > MAX_IMPORT_BYTES
}

/** Import entry point: size guard, JSON syntax, then {@link parseProject}. */
export function parseProjectText(text: string): ParseResult {
  if (exceedsLimit(text)) {
    return {
      ok: false,
      errors: [`Plik jest za duży (limit ${MAX_IMPORT_BYTES / 1024 / 1024} MB).`],
    }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['Plik nie jest poprawnym JSON-em.'] }
  }
  return parseProject(raw)
}
