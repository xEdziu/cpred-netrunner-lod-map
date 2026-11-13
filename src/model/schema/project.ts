import { z } from 'zod'
import { BUILT_IN_ARCHETYPE_IDS } from '../archetypes'
import { archetypeOverrideSchema, cardSchema, tokenArchetypeSchema } from './cards'
import { compoundChildIssue } from './elements'
import type { MapElement, TokenElement } from './elements'
import { idSchema, isoDateSchema } from './primitives'
import { sceneSchema } from './scene'

export const PROJECT_FORMAT = 'cpred-netmap'
export const PROJECT_VERSION = 1

export const ASSET_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

export const assetSchema = z
  .strictObject({
    mime: z.enum(ASSET_MIMES),
    dataUrl: z.string(),
  })
  .superRefine((asset, ctx) => {
    if (!asset.dataUrl.startsWith(`data:${asset.mime};base64,`)) {
      ctx.addIssue({
        code: 'custom',
        path: ['dataUrl'],
        message: `dataUrl musi zaczynać się od "data:${asset.mime};base64," (niezgodność z typem MIME)`,
      })
    }
  })

const projectObjectSchema = z.strictObject({
  format: z.literal(PROJECT_FORMAT),
  version: z.literal(PROJECT_VERSION),
  id: idSchema,
  name: z.string().min(1).max(80),
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema,
  activeSceneId: idSchema,
  scenes: z.array(sceneSchema).min(1),
  assets: z.record(idSchema, assetSchema),
  cards: z.array(cardSchema),
  customArchetypes: z.array(tokenArchetypeSchema),
  /** Edits of built-in archetypes, keyed by built-in id. */
  archetypeOverrides: z.record(idSchema, archetypeOverrideSchema).default({}),
})

type Path = (string | number)[]
type ProjectData = z.infer<typeof projectObjectSchema>
type Report = (path: Path, message: string) => void

/** Reports every id that already appeared earlier in `entries`. */
function checkUnique(
  entries: { id: string; path: Path }[],
  what: string,
  report: Report,
): void {
  const seen = new Set<string>()
  for (const entry of entries) {
    if (seen.has(entry.id)) {
      report(entry.path, `powtórzony identyfikator "${entry.id}" (${what})`)
    }
    seen.add(entry.id)
  }
}

/** Visits every element of a layer (any depth) with its JSON path inside the project. */
function eachElement(
  elements: readonly MapElement[],
  path: Path,
  visit: (el: MapElement, elPath: Path) => void,
): void {
  elements.forEach((el, i) => {
    const elPath = [...path, i]
    visit(el, elPath)
    if (el.type === 'group' || el.type === 'compound') eachElement(el.children, [...elPath, 'children'], visit)
  })
}

function validateScene(
  project: ProjectData,
  scene: ProjectData['scenes'][number],
  basePath: Path,
  customArchetypeIds: Set<string>,
  report: Report,
): void {
  const cardsById = new Map(project.cards.map((card) => [card.id, card]))

  // --- unique ids (layers + elements across the scene) ---
  const mapIds: { id: string; path: Path }[] = []
  scene.map.layers.forEach((layer, li) => {
    const layerPath = [...basePath, 'map', 'layers', li]
    mapIds.push({ id: layer.id, path: [...layerPath, 'id'] })
    eachElement(layer.elements, [...layerPath, 'elements'], (el, elPath) => {
      mapIds.push({ id: el.id, path: [...elPath, 'id'] })
      const childIssue = compoundChildIssue(el)
      if (childIssue) report([...elPath, 'children'], childIssue)
    })
  })
  checkUnique(mapIds, 'warstwy i elementy mapy', report)

  // --- floors ---
  const floorsPath = [...basePath, 'net', 'floors']
  const { floors } = scene.net
  checkUnique(
    floors.map((f, i) => ({ id: f.id, path: [...floorsPath, i, 'id'] })),
    'piętra',
    report,
  )
  const contentIds: { id: string; path: Path }[] = []
  floors.forEach((floor, fi) => {
    floor.contents.forEach((c, ci) => {
      contentIds.push({ id: c.id, path: [...floorsPath, fi, 'contents', ci, 'id'] })
    })
  })
  checkUnique(contentIds, 'zawartość pięter', report)

  const floorById = new Map(floors.map((f) => [f.id, f]))
  let rootSeen = false
  floors.forEach((floor, fi) => {
    const parentPath = [...floorsPath, fi, 'parentId']
    if (floor.parentId === null) {
      if (rootSeen) {
        report(parentPath, 'może istnieć tylko jedno piętro główne (parentId = null)')
      }
      rootSeen = true
      return
    }
    if (!floorById.has(floor.parentId)) {
      report(parentPath, `nie istnieje piętro nadrzędne "${floor.parentId}"`)
      return
    }
    // walk up; a revisit means a cycle
    const visited = new Set<string>([floor.id])
    let current: string | null = floor.parentId
    while (current !== null) {
      if (visited.has(current)) {
        report(parentPath, 'cykl w drzewie pięter (piętro jest własnym przodkiem)')
        break
      }
      visited.add(current)
      current = floorById.get(current)?.parentId ?? null
    }
  })

  // --- floor contents -> cards ---
  floors.forEach((floor, fi) => {
    floor.contents.forEach((content, ci) => {
      if (content.type !== 'blackIce' && content.type !== 'demon') return
      const path = [...floorsPath, fi, 'contents', ci, 'cardId']
      const card = cardsById.get(content.cardId)
      if (!card) {
        report(path, `nie istnieje karta "${content.cardId}"`)
      } else if (card.type !== content.type) {
        report(
          path,
          `karta "${card.name}" ma typ "${card.type}", a zawartość wymaga typu "${content.type}"`,
        )
      }
    })
  })

  // --- map elements ---
  const tokenIds = new Set<string>()
  scene.map.layers.forEach((layer, li) => {
    eachElement(layer.elements, [...basePath, 'map', 'layers', li, 'elements'], (el, path) => {
      if (el.type === 'image' && !(el.assetId in project.assets)) {
        report([...path, 'assetId'], `nie istnieje zasób "${el.assetId}"`)
      } else if (el.type === 'token') {
        tokenIds.add(el.id)
        const token: TokenElement = el
        if (
          !BUILT_IN_ARCHETYPE_IDS.includes(token.archetypeId) &&
          !customArchetypeIds.has(token.archetypeId)
        ) {
          report([...path, 'archetypeId'], `nieznany archetyp żetonu "${token.archetypeId}"`)
        }
      } else if (el.type === 'device' && el.nodeRef) {
        const nodePath = [...path, 'nodeRef']
        const floor = floorById.get(el.nodeRef.floorId)
        if (!floor) {
          report([...nodePath, 'floorId'], `nie istnieje piętro "${el.nodeRef.floorId}"`)
        } else {
          const content = floor.contents.find((c) => c.id === el.nodeRef?.contentId)
          if (!content) {
            report(
              [...nodePath, 'contentId'],
              `na piętrze nie ma zawartości "${el.nodeRef.contentId}"`,
            )
          } else if (content.type !== 'controlNode') {
            report(
              [...nodePath, 'contentId'],
              `urządzenie może być powiązane tylko z węzłem kontrolnym, a nie z typem "${content.type}"`,
            )
          }
        }
      }
    })
  })

  // --- reveal ---
  scene.reveal.floorIds.forEach((floorId, i) => {
    if (!floorById.has(floorId)) {
      report([...basePath, 'reveal', 'floorIds', i], `nie istnieje piętro "${floorId}"`)
    }
  })

  scene.reveal.fog.sightTokenIds?.forEach((tokenId, i) => {
    if (!tokenIds.has(tokenId)) {
      report(
        [...basePath, 'reveal', 'fog', 'sightTokenIds', i],
        `na mapie sceny nie ma żetonu "${tokenId}"`,
      )
    }
  })

  // --- encounter ---
  const entriesPath = [...basePath, 'encounter', 'entries']
  const { entries } = scene.encounter
  checkUnique(
    entries.map((e, i) => ({ id: e.id, path: [...entriesPath, i, 'id'] })),
    'wpisy starcia',
    report,
  )
  entries.forEach((entry, i) => {
    const refPath = [...entriesPath, i, 'ref']
    if (entry.ref.kind === 'token') {
      if (!tokenIds.has(entry.ref.tokenId)) {
        report([...refPath, 'tokenId'], `na mapie sceny nie ma żetonu "${entry.ref.tokenId}"`)
      }
    } else {
      const floor = floorById.get(entry.ref.floorId)
      if (!floor) {
        report([...refPath, 'floorId'], `nie istnieje piętro "${entry.ref.floorId}"`)
      } else {
        const contentId = entry.ref.contentId
        if (!floor.contents.some((c) => c.id === contentId)) {
          report([...refPath, 'contentId'], `na piętrze nie ma zawartości "${contentId}"`)
        }
      }
    }
  })
  const { activeEntryId } = scene.encounter
  if (activeEntryId !== null && !entries.some((e) => e.id === activeEntryId)) {
    report(
      [...basePath, 'encounter', 'activeEntryId'],
      `nie istnieje wpis starcia "${activeEntryId}"`,
    )
  }
}

export const projectSchema = projectObjectSchema.superRefine((project, ctx) => {
  const report: Report = (path, message) => ctx.addIssue({ code: 'custom', path, message })

  checkUnique(
    project.scenes.map((s, i) => ({ id: s.id, path: ['scenes', i, 'id'] })),
    'sceny',
    report,
  )
  checkUnique(
    project.cards.map((c, i) => ({ id: c.id, path: ['cards', i, 'id'] })),
    'karty',
    report,
  )
  checkUnique(
    project.customArchetypes.map((a, i) => ({ id: a.id, path: ['customArchetypes', i, 'id'] })),
    'archetypy',
    report,
  )

  if (!project.scenes.some((s) => s.id === project.activeSceneId)) {
    report(['activeSceneId'], `nie istnieje scena "${project.activeSceneId}"`)
  }

  project.cards.forEach((card, i) => {
    if (card.imageAssetId !== null && !(card.imageAssetId in project.assets)) {
      report(['cards', i, 'imageAssetId'], `nie istnieje zasób "${card.imageAssetId}"`)
    }
  })

  for (const key of Object.keys(project.archetypeOverrides)) {
    if (!BUILT_IN_ARCHETYPE_IDS.includes(key)) {
      report(['archetypeOverrides', key], `"${key}" nie jest wbudowanym archetypem`)
    }
  }
  const customIds = new Set(project.customArchetypes.map((a) => a.id))
  project.scenes.forEach((scene, i) => validateScene(project, scene, ['scenes', i], customIds, report))
})

export type Asset = z.infer<typeof assetSchema>
export type Project = z.infer<typeof projectSchema>
