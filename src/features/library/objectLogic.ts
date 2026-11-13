import {
  BUILT_IN_ARCHETYPE_IDS,
  MAX_IMPORT_BYTES,
  OBJECT_LIBRARY_FORMAT,
  OBJECT_LIBRARY_VERSION,
  OBJECT_NAME_MAX,
  OBJECT_TAGS_MAX,
  OBJECT_TAG_MAX,
  cloneWithNewIds,
  exceedsLimit,
  extractWorldElements,
  formatIssues,
  libraryObjectSchema,
  newId,
  objectLibraryFileSchema,
  walkElements,
} from '@/model'
import type { Asset, LibraryObject, MapElement, Project, Scene, TokenArchetype } from '@/model'
import { applyMerge, planMerge, summaryParts } from '@/lib/importMerge'
import type { ConflictResolution, ImportSummary, MergePlan } from '@/lib/importMerge'
import { fold } from '@/lib/text'
import { elementBBox, unionBBox, type Point } from '@/features/map/geometry'

/** Pure rules of the GM object library: build, insert, search, import / export. */

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6

export const DEFAULT_OBJECT_NAME = 'Obiekt'

/* ------------------------------------------------------------------ names and tags */

/** Name proposed in the „Dodaj do biblioteki” dialog: group name, else token / element label, else „Obiekt”. */
export function defaultObjectName(elements: readonly MapElement[]): string {
  if (elements.length !== 1) return DEFAULT_OBJECT_NAME
  const el = elements[0]
  let name = ''
  if (el.type === 'group' || el.type === 'compound') name = el.name
  else if (el.type === 'token' || el.type === 'area' || el.type === 'device' || el.type === 'accessPoint') name = el.label
  name = name.trim().slice(0, OBJECT_NAME_MAX)
  return name === '' ? DEFAULT_OBJECT_NAME : name
}

/** Tags from a free list (or comma-separated text): trimmed, clipped, case-insensitively unique, at most 20. */
export function normalizeTags(raw: string | readonly string[]): string[] {
  const parts = typeof raw === 'string' ? raw.split(',') : raw
  const seen = new Set<string>()
  const tags: string[] = []
  for (const part of parts) {
    const tag = part.trim().slice(0, OBJECT_TAG_MAX).trim()
    const key = tag.toLowerCase()
    if (tag === '' || seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
    if (tags.length >= OBJECT_TAGS_MAX) break
  }
  return tags
}

/** Name checked for the dialog: a Polish error or null. */
export function objectNameError(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed === '') return 'Podaj nazwę obiektu'
  if (trimmed.length > OBJECT_NAME_MAX) return `Nazwa jest za długa (maks. ${OBJECT_NAME_MAX} znaków)`
  return null
}

/* ------------------------------------------------------------------ building an object */

export interface BuildObjectOptions {
  name: string
  tags: readonly string[]
  thumbnail: Asset | null
  now?: string
}

/**
 * Turns elements of the scene (any depth; ids of elements below a picked group are ignored) into a
 * library object: world coordinates with group transforms baked in, moved so the union bounding box
 * starts at (0, 0), devices unlinked from the NET, plus the assets and custom archetypes they use.
 * Encounter state is not included. Null when nothing was picked or the result is not valid.
 */
export function buildLibraryObject(
  project: Project,
  scene: Scene,
  ids: readonly string[],
  options: BuildObjectOptions,
): LibraryObject | null {
  const elements = extractWorldElements(scene, new Set(ids))
  if (elements.length === 0) return null
  const box = unionBBox(elements.map((el) => elementBBox(el)))
  if (!box) return null
  for (const el of elements) {
    el.x = r6(el.x - box.minX)
    el.y = r6(el.y - box.minY)
  }
  const assets: Record<string, Asset> = {}
  const archetypeIds = new Set<string>()
  walkElements(elements, (el) => {
    if (el.type === 'device') el.nodeRef = null
    else if (el.type === 'image') {
      const asset = project.assets[el.assetId]
      if (asset) assets[el.assetId] = { mime: asset.mime, dataUrl: asset.dataUrl }
    } else if (el.type === 'token' && !BUILT_IN_ARCHETYPE_IDS.includes(el.archetypeId)) {
      archetypeIds.add(el.archetypeId)
    }
  })
  const archetypes = project.customArchetypes.filter((a) => archetypeIds.has(a.id)).map((a) => structuredClone(a))
  const now = options.now ?? new Date().toISOString()
  const parsed = libraryObjectSchema.safeParse({
    id: newId(),
    name: options.name,
    tags: normalizeTags(options.tags),
    elements,
    size: { w: r6(box.maxX - box.minX), h: r6(box.maxY - box.minY) },
    assets,
    archetypes,
    thumbnail: options.thumbnail,
    createdAt: now,
    updatedAt: now,
  })
  return parsed.success ? parsed.data : null
}

/* ------------------------------------------------------------------ inserting an object */

export interface InsertionPlan {
  /** Fresh ids at every depth, image assets remapped, moved by the requested offset. */
  elements: MapElement[]
  /** Assets the project does not have yet, under the ids the elements refer to. */
  assets: Record<string, Asset>
  /** Custom archetypes the project does not have yet. */
  archetypes: TokenArchetype[]
}

/**
 * What inserting `object` into `project` needs: cloned elements (moved by `offset`), the asset id
 * remap (an identical asset already in the project is reused; an id clash with different content
 * gets a new id) and the archetypes to add (an id the project already has keeps the project's one).
 * Pure: the caller applies it inside one project update.
 */
export function planInsertion(project: Project, object: LibraryObject, offset: Point = { x: 0, y: 0 }): InsertionPlan {
  const added: Record<string, Asset> = {}
  const remap = new Map<string, string>()
  const findSame = (record: Record<string, Asset>, asset: Asset): string | undefined =>
    Object.entries(record).find(([, a]) => a.mime === asset.mime && a.dataUrl === asset.dataUrl)?.[0]

  const resolveAsset = (oldId: string): string => {
    const known = remap.get(oldId)
    if (known !== undefined) return known
    const asset = object.assets[oldId]
    let id = findSame(project.assets, asset) ?? findSame(added, asset)
    if (id === undefined) {
      id = oldId in project.assets || oldId in added ? newId() : oldId
      added[id] = { mime: asset.mime, dataUrl: asset.dataUrl }
    }
    remap.set(oldId, id)
    return id
  }

  const wantedArchetypes = new Set<string>()
  const elements = object.elements.map((source) => {
    const copy = cloneWithNewIds(source)
    walkElements([copy], (el) => {
      if (el.type === 'image') el.assetId = resolveAsset(el.assetId)
      else if (el.type === 'token') wantedArchetypes.add(el.archetypeId)
    })
    copy.x = r6(copy.x + offset.x)
    copy.y = r6(copy.y + offset.y)
    return copy
  })

  const have = new Set(project.customArchetypes.map((a) => a.id))
  const archetypes = object.archetypes
    .filter((a) => wantedArchetypes.has(a.id) && !have.has(a.id))
    .map((a) => structuredClone(a))
  return { elements, assets: added, archetypes }
}

/* ------------------------------------------------------------------ search and filter */

export interface ObjectFilter {
  query: string
  /** Chosen tag chips (all must match, ignoring case and diacritics). */
  tags: readonly string[]
}

export const DEFAULT_OBJECT_FILTER: ObjectFilter = { query: '', tags: [] }

export function matchesObjectFilter(object: LibraryObject, filter: ObjectFilter): boolean {
  if (filter.tags.length > 0) {
    const have = new Set(object.tags.map((t) => fold(t)))
    if (!filter.tags.every((t) => have.has(fold(t)))) return false
  }
  const query = fold(filter.query.trim())
  if (query === '') return true
  return fold(`${object.name} ${object.tags.join(' ')}`).includes(query)
}

export function compareObjects(a: LibraryObject, b: LibraryObject): number {
  return a.name.localeCompare(b.name, 'pl')
}

export function filterObjects(objects: readonly LibraryObject[], filter: ObjectFilter): LibraryObject[] {
  return objects.filter((o) => matchesObjectFilter(o, filter)).sort(compareObjects)
}

/** Every tag used in the library (first spelling wins), sorted. */
export function allObjectTags(objects: readonly LibraryObject[]): string[] {
  const byKey = new Map<string, string>()
  for (const o of objects) for (const t of o.tags) if (!byKey.has(fold(t))) byKey.set(fold(t), t)
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'pl'))
}

/** „2,4 × 1,6 m” */
export function formatObjectSize(size: { w: number; h: number }): string {
  const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString('pl-PL', { maximumFractionDigits: 1 })
  return `${fmt(size.w)} × ${fmt(size.h)} m`
}

/* ------------------------------------------------------------------ import / export */

export function buildObjectExportText(objects: readonly LibraryObject[], exportedAt: string): string {
  return JSON.stringify({ format: OBJECT_LIBRARY_FORMAT, version: OBJECT_LIBRARY_VERSION, exportedAt, objects }, null, 2)
}

export type ParsedObjectImport = { ok: true; objects: LibraryObject[] } | { ok: false; errors: string[] }

/** Size guard, JSON syntax, schema and duplicate ids; errors are Polish lines for the error dialog. */
export function parseObjectLibraryText(text: string): ParsedObjectImport {
  if (exceedsLimit(text)) {
    return { ok: false, errors: [`Plik jest za duży (limit ${MAX_IMPORT_BYTES / 1024 / 1024} MB).`] }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['Plik nie jest poprawnym JSON-em.'] }
  }
  const result = objectLibraryFileSchema.safeParse(raw)
  if (!result.success) return { ok: false, errors: formatIssues(result.error.issues) }
  const seen = new Set<string>()
  const errors: string[] = []
  result.data.objects.forEach((object, i) => {
    if (seen.has(object.id)) errors.push(`objects[${i}].id: powtórzony identyfikator "${object.id}"`)
    seen.add(object.id)
  })
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, objects: result.data.objects }
}

/** Everything but the bookkeeping `updatedAt`. */
export function sameObjectContent(a: LibraryObject, b: LibraryObject): boolean {
  const key = (o: LibraryObject) => JSON.stringify({ ...o, updatedAt: '' })
  return key(a) === key(b)
}

export type ObjectImportPlan = MergePlan<LibraryObject>

export function planObjectImport(existing: readonly LibraryObject[], incoming: readonly LibraryObject[]): ObjectImportPlan {
  return planMerge(existing, incoming, sameObjectContent)
}

export function applyObjectImportPlan(
  plan: ObjectImportPlan,
  resolution: ConflictResolution,
  now: string,
): { toStore: LibraryObject[]; summary: ImportSummary } {
  return applyMerge(plan, resolution, (object) => ({
    ...structuredClone(object),
    id: newId(),
    name: `${object.name} (kopia)`.slice(0, OBJECT_NAME_MAX),
    createdAt: now,
    updatedAt: now,
  }))
}

export function describeObjectImportSummary(s: ImportSummary): string {
  const parts = summaryParts(s)
  return parts.length > 0 ? `Import obiektów: ${parts.join(', ')}.` : 'Plik nie zawiera obiektów.'
}
