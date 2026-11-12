import { PROJECT_FORMAT, PROJECT_VERSION } from './schema/project'

export type MigrateResult = { ok: true; value: unknown } | { ok: false; error: string }

export const FOREIGN_FILE_MESSAGE = 'To nie jest plik projektu CPRED Netmap.'

/**
 * Brings a raw (parsed JSON) project up to the current version.
 * v1 is the only version so far and passes through unchanged.
 */
export function migrate(raw: unknown): MigrateResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: FOREIGN_FILE_MESSAGE }
  }
  const record = raw as Record<string, unknown>
  if (record.format !== PROJECT_FORMAT) {
    return { ok: false, error: FOREIGN_FILE_MESSAGE }
  }
  const { version } = record
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'Brak lub nieprawidłowy numer wersji pliku.' }
  }
  if (version > PROJECT_VERSION) {
    return {
      ok: false,
      error: `Plik pochodzi z nowszej wersji aplikacji (wersja ${version}).`,
    }
  }
  return { ok: true, value: record }
}
