import {
  extractWorldElements,
  flattenElements,
  ICON_INITIALS,
  resolveArchetype,
  type AreaElement,
  type ArchetypeSource,
  type Layer,
  type MapElement,
  type Project,
  type Scene,
  type TokenElement,
} from '@/model'
import { HATCH_SPACING_M, hatchLines } from '@/features/map/areas'
import { compoundGeometry, ringToFlat } from '@/features/map/boolean/compoundGeometry'
import { isLightColor } from '@/features/map/canvasColors'
import {
  ACCESS_POINT_RADIUS,
  DEVICE_SIZE,
  elementBBox,
  PX_PER_METER,
  TEXT_LINE_HEIGHT,
  unionBBox,
  type BBox,
} from '@/features/map/geometry'
import { WOUND_YELLOW, woundState } from '@/features/encounter/encounter'
import {
  ACCESS_RING_STROKE_M,
  AREA_HATCH_STROKE_M,
  AREA_LABEL_GAP_M,
  AREA_LABEL_SIZE_M,
  AREA_STROKE_M,
  areaLocalBox,
  DEVICE_GLYPH_FRACTION,
  DEVICE_STROKE_M,
  lineDash,
  lowObstacleOpacity,
  MARKER_LABEL_GAP_M,
  MARKER_LABEL_SIZE_M,
  RANGE_DASH,
  TOKEN_BAR_GAP_M,
  TOKEN_BAR_HEIGHT_M,
  TOKEN_LABEL_GAP_M,
  TOKEN_LABEL_SIZE_M,
  TOKEN_LABEL_WIDTH_M,
  TOKEN_OUTLINE,
} from '@/features/map/renderStyle'
import { DEVICE_GLYPHS, iconNode } from '@/features/map/tokenIcons'
import {
  tokenFill,
  tokenInitials,
  tokenRingColor,
  tokenRingShape,
  tokenRingWidth,
  tokenShapePoints,
  visionWedgeRotation,
} from '@/features/map/tokens'
import { BASELINE_FROM_MIDDLE_EM, EXPORT_FONT_FAMILY, PDF_FONT_NAME, type FontData } from './constants'
import { glyphSvg } from './glyph'
import { mapPalette, resolveBackground, type BackgroundSetting, type MapPalette } from './palette'
import { attrs, esc, fillAttrs, num, poseAttr, pointsPath, ringsPath, strokeAttrs, truncate } from './xml'

/** The framed area: the box around the drawn content (plus padding) or a given world box (metres). */
export type MapBounds = 'content' | BBox

export interface MapSvgOptions {
  bounds: MapBounds
  /** Draw only these elements (ids, any depth; groups come with their children). */
  selection?: readonly string[]
  /** Layers to draw (default: the visible ones). */
  layerIds?: readonly string[]
  includeGrid: boolean
  background: BackgroundSetting
  /** Hide what the players must not see (hidden elements, hidden layers, GM-only HP). */
  playerSafe: boolean
  /** Size of the SVG in px per metre (the viewBox itself is in metres). */
  pxPerMetre: number
  /** Embed the Jost TTFs as @font-face (standalone SVG, PNG rasterising). */
  embedFont?: FontData | null
  /** Draw the vision cones of tokens. */
  showVision?: boolean
  /**
   * Hatching as an SVG `<pattern>` (default) or as plain lines clipped to the shape, like the canvas.
   * PDF uses the lines: svg2pdf scales tiling patterns differently from browsers.
   */
  hatch?: 'pattern' | 'lines'
  /** Space around the content (metres) for the `content` bounds. */
  padding?: number
}

type SceneSource = Pick<Scene, 'map' | 'encounter'>
type ProjectSource = Pick<Project, 'assets' | 'customArchetypes' | 'archetypeOverrides'>

const DEFAULT_PADDING_M = 2
const EMPTY_BOX: BBox = { minX: -5, minY: -5, maxX: 5, maxY: 5 }

// ------------------------------------------------------------------ content selection

/** Drops elements hidden from the players (a hidden group takes its children along). */
function pruneHidden(elements: readonly MapElement[]): MapElement[] {
  const out: MapElement[] = []
  for (const el of elements) {
    if (el.hiddenFromPlayers) continue
    if (el.type === 'group' || el.type === 'compound') {
      const children = pruneHidden(el.children)
      if (children.length === 0) continue
      out.push(children.length === el.children.length ? el : { ...el, children })
    } else {
      out.push(el)
    }
  }
  return out
}

/** The layers to draw, with the elements of each that make it into the image. */
export function exportLayers(
  scene: SceneSource,
  options: Pick<MapSvgOptions, 'selection' | 'layerIds' | 'playerSafe'>,
): { layer: Layer; elements: MapElement[] }[] {
  const wanted = options.layerIds ? new Set(options.layerIds) : null
  const selection = options.selection ? new Set(options.selection) : null
  const result: { layer: Layer; elements: MapElement[] }[] = []
  for (const layer of scene.map.layers) {
    if (wanted ? !wanted.has(layer.id) : !layer.visible) continue
    if (options.playerSafe && !layer.visible) continue
    let elements: MapElement[] = layer.elements
    if (selection) {
      const own = new Set(flattenElements({ layers: [layer] }).map((f) => f.el.id).filter((id) => selection.has(id)))
      elements = own.size > 0 ? extractWorldElements({ layers: [layer] }, own) : []
    }
    if (options.playerSafe) elements = pruneHidden(elements)
    result.push({ layer, elements })
  }
  return result
}

/** World box (metres) of the exported part of the map. */
export function resolveMapBounds(
  scene: SceneSource,
  options: Pick<MapSvgOptions, 'bounds' | 'selection' | 'layerIds' | 'playerSafe' | 'padding'>,
): BBox {
  if (options.bounds !== 'content') return options.bounds
  const boxes: BBox[] = []
  for (const { elements } of exportLayers(scene, options)) for (const el of elements) boxes.push(elementBBox(el))
  const union = unionBBox(boxes)
  if (!union) return EMPTY_BOX
  const pad = options.padding ?? DEFAULT_PADDING_M
  return { minX: union.minX - pad, minY: union.minY - pad, maxX: union.maxX + pad, maxY: union.maxY + pad }
}

// ------------------------------------------------------------------ rendering

interface Ctx {
  assets: ProjectSource['assets']
  archetypes: ArchetypeSource
  pal: MapPalette
  playerSafe: boolean
  showVision: boolean
  inCombat: ReadonlySet<string>
  activeToken: string | null
  /** Hatch pattern id per colour (defined once in <defs>). */
  patterns: Map<string, string>
  hatch: 'pattern' | 'lines'
  /** Counter for the ids of clip paths. */
  clips: { n: number }
}

/** One text line's alphabetic baseline for a box whose top is `top` and whose lines are `lineHeight` × size tall. */
const baselineY = (top: number, size: number, lineHeight: number): number =>
  top + (lineHeight * size) / 2 + BASELINE_FROM_MIDDLE_EM * size

interface TextOptions {
  size: number
  color: string
  anchor?: 'start' | 'middle'
  bold?: boolean
  lineHeight?: number
}

/** Text lines (split on newlines) whose first line's box top is (x, top). */
function textSvg(text: string, x: number, top: number, o: TextOptions): string {
  const lineHeight = o.lineHeight ?? 1
  return text
    .split('\n')
    .map((line, i) => {
      if (line === '') return ''
      return (
        `<text${attrs({
          x,
          y: baselineY(top + i * lineHeight * o.size, o.size, lineHeight),
          'font-size': o.size,
          'font-weight': o.bold ? 700 : undefined,
          'text-anchor': o.anchor === 'middle' ? 'middle' : undefined,
          fill: o.color,
        })}>` + `${esc(line)}</text>`
      )
    })
    .join('')
}

/** Konva `tension` spline of a polyline as an SVG path (the freehand look). */
function splinePath(p: readonly number[], tension: number): string {
  if (p.length < 6) return pointsPath(p, false)
  const tp: number[] = []
  for (let n = 2; n < p.length - 2; n += 2) {
    const [x0, y0, x1, y1, x2, y2] = [p[n - 2], p[n - 1], p[n], p[n + 1], p[n + 2], p[n + 3]]
    const d01 = Math.hypot(x1 - x0, y1 - y0)
    const d12 = Math.hypot(x2 - x1, y2 - y1)
    const fa = (tension * d01) / (d01 + d12)
    const fb = (tension * d12) / (d01 + d12)
    const c = [x1 - fa * (x2 - x0), y1 - fa * (y2 - y0), x1 + fb * (x2 - x0), y1 + fb * (y2 - y0)]
    if (c.some((v) => Number.isNaN(v))) continue
    tp.push(c[0], c[1], p[n], p[n + 1], c[2], c[3])
  }
  if (tp.length === 0) return pointsPath(p, false)
  let d = `M${num(p[0])} ${num(p[1])}Q${num(tp[0])} ${num(tp[1])} ${num(p[2])} ${num(p[3])}`
  for (let n = 2; n < tp.length - 2; n += 6) {
    d += `C${num(tp[n])} ${num(tp[n + 1])} ${num(tp[n + 2])} ${num(tp[n + 3])} ${num(tp[n + 4])} ${num(tp[n + 5])}`
  }
  const last = tp.length
  d += `Q${num(tp[last - 2])} ${num(tp[last - 1])} ${num(p[p.length - 2])} ${num(p[p.length - 1])}`
  return d
}

function areaShape(g: AreaElement['geometry'], extra: string): string {
  if (g.shape === 'rect') return `<rect${attrs({ width: g.width, height: g.height })}${extra}/>`
  if (g.shape === 'circle') return `<circle${attrs({ r: g.radius })}${extra}/>`
  return `<path d="${pointsPath(g.points, true)}"${extra}/>`
}

function hatchPatternId(ctx: Ctx, color: string): string {
  let id = ctx.patterns.get(color)
  if (!id) {
    id = `hatch-${ctx.patterns.size + 1}`
    ctx.patterns.set(color, id)
  }
  return id
}

function areaSvg(el: AreaElement, ctx: Ctx): string {
  const g = el.geometry
  const { color, pattern } = el
  const filled = pattern !== 'outline'
  const box = areaLocalBox(g)
  let inner = ''
  if (filled) {
    inner += areaShape(g, `${fillAttrs(color, pattern === 'solid' ? 0.2 : 0.08)} stroke="none"`)
    const lines = pattern === 'hatched' ? hatchLines(box) : []
    if (lines.length > 0 && ctx.hatch === 'pattern') {
      inner += areaShape(g, ` fill="url(#${hatchPatternId(ctx, color)})" stroke="none"`)
    } else if (lines.length > 0) {
      const id = `clip-${++ctx.clips.n}`
      const d = lines.map((l) => `M${num(l.x1)} ${num(l.y1)}L${num(l.x2)} ${num(l.y2)}`).join('')
      inner +=
        `<clipPath id="${id}">${areaShape(g, '')}</clipPath>` +
        `<g clip-path="url(#${id})"><path d="${d}" fill="none"${strokeAttrs(color, AREA_HATCH_STROKE_M, { alpha: 0.8, round: false })}/></g>`
    }
  }
  inner += areaShape(
    g,
    ` fill="none"${strokeAttrs(color, AREA_STROKE_M, { dash: el.kind === 'range' ? RANGE_DASH : undefined })}`,
  )
  if (el.label) {
    inner += textSvg(el.label, box.minX, box.minY - AREA_LABEL_GAP_M - AREA_LABEL_SIZE_M * TEXT_LINE_HEIGHT, {
      size: AREA_LABEL_SIZE_M,
      color: ctx.pal.ink,
    })
  }
  return `<g${poseAttr(el.x, el.y, el.rotation)}>${inner}</g>`
}

function markerLabel(text: string, y: number, ctx: Ctx): string {
  return text ? textSvg(text, 0, y, { size: MARKER_LABEL_SIZE_M, color: ctx.pal.ink, anchor: 'middle' }) : ''
}

function visionSvg(el: TokenElement, color: string): string {
  const v = el.vision
  if (!v) return ''
  const paint = `${fillAttrs(color, 0.14)}${strokeAttrs(color, 0.05, { alpha: 0.55 })}`
  if (v.angleDeg >= 360) return `<circle${attrs({ r: v.rangeM })}${paint}/>`
  const a0 = (visionWedgeRotation(v.angleDeg) * Math.PI) / 180
  const a1 = a0 + (v.angleDeg * Math.PI) / 180
  const p = (a: number) => `${num(v.rangeM * Math.cos(a))} ${num(v.rangeM * Math.sin(a))}`
  const large = v.angleDeg > 180 ? 1 : 0
  return `<path d="M0 0L${p(a0)}A${num(v.rangeM)} ${num(v.rangeM)} 0 ${large} 1 ${p(a1)}Z"${paint}/>`
}

function tokenSvg(el: TokenElement, ctx: Ctx, frameRotation: number): string {
  const archetype = resolveArchetype(ctx.archetypes, el.archetypeId)
  const r = el.size / 2
  const fill = tokenFill(el.side, el.color, { primary: ctx.pal.primary })
  const ink = isLightColor(fill) ? TOKEN_OUTLINE : '#FFFFFF'
  const points = tokenShapePoints(archetype.shape, r)
  const ringW = Math.max(0.05, r * 0.09)
  const initials = archetype.icon === ICON_INITIALS ? tokenInitials(el.label) : ''
  const glyph = archetype.icon && archetype.icon !== ICON_INITIALS ? iconNode(archetype.icon) : null
  const glyphSize = archetype.shape === 'triangle' ? r * 0.85 : archetype.shape === 'ring' ? r * 0.8 : r * 1.05
  const showNotch = el.rotation % 360 !== 0 || el.vision !== null
  const rimW = tokenRingWidth(el.size)
  const rimColor = tokenRingColor(ctx.archetypes, el.archetypeId)
  const rim = tokenRingShape(archetype.shape, r, rimW)

  const upright = -(el.rotation + frameRotation)
  const rad = (upright * Math.PI) / 180
  const labelD = r + rimW + TOKEN_LABEL_GAP_M
  const inCombat = ctx.inCombat.has(el.id)
  let showBar = inCombat || el.hp.current < el.hp.max
  if (ctx.playerSafe) showBar = showBar && (el.side === 'player' || el.showHpToPlayers)
  const wound = woundState(el.hp)
  const barW = Math.max(el.size * 1.1, 0.8)
  const barFill = wound === 'mortallyWounded' ? ctx.pal.primary : wound === 'seriouslyWounded' ? WOUND_YELLOW : ctx.pal.ink
  const barFraction = Math.min(Math.max(el.hp.current / el.hp.max, 0), 1)
  const barD = r + rimW + TOKEN_BAR_GAP_M + TOKEN_BAR_HEIGHT_M / 2

  let s = ''
  const cone = ctx.showVision && el.vision && (!ctx.playerSafe || el.side === 'player')
  if (cone) s += visionSvg(el, fill)
  if (ctx.activeToken === el.id) {
    s += `<circle${attrs({ r: r + rimW + Math.max(0.1, r * 0.1) })} fill="none"${strokeAttrs(ctx.pal.primary, Math.max(0.14, r * 0.14))}/>`
  }
  // rim: dark separator under the archetype colour
  const rimShape = (stroke: string, width: number): string =>
    rim.kind === 'circle'
      ? `<circle${attrs({ r: rim.radius })} fill="none"${strokeAttrs(stroke, width)}/>`
      : `<path d="${pointsPath(rim.points, true)}" fill="none"${strokeAttrs(stroke, width)}/>`
  s += rimShape(TOKEN_OUTLINE, rimW + 0.06) + rimShape(rimColor, rimW)
  s += points
    ? `<path d="${pointsPath(points, true)}"${fillAttrs(fill)}${strokeAttrs(TOKEN_OUTLINE, 0.05)}/>`
    : `<circle${attrs({ r })}${fillAttrs(fill)}${strokeAttrs(TOKEN_OUTLINE, archetype.shape === 'ring' ? 0.08 : 0.05)}/>`
  if (archetype.shape === 'ring') {
    s += `<circle${attrs({ r: r * 0.84 })} fill="none"${strokeAttrs(ink, ringW)}/>`
    s += `<circle${attrs({ r: r * 0.66 })} fill="none"${strokeAttrs(ink, ringW)}/>`
  }
  if (glyph) s += glyphSvg(glyph, -glyphSize / 2, -glyphSize / 2, glyphSize, ink)
  if (initials) {
    const size = r * (initials.length > 1 ? 0.95 : 1.2)
    s += textSvg(initials, 0, -size / 2, { size, color: ink, anchor: 'middle', bold: true })
  }
  if (showNotch) {
    s += `<path d="${pointsPath([r * 0.98, 0, r * 0.68, -r * 0.2, r * 0.68, r * 0.2], true)}"${fillAttrs(ink)}${strokeAttrs(TOKEN_OUTLINE, 0.03)}/>`
  }
  if (showBar) {
    const bar =
      `<rect${attrs({ x: -barW / 2, y: -TOKEN_BAR_HEIGHT_M / 2, width: barW, height: TOKEN_BAR_HEIGHT_M })}${fillAttrs(ctx.pal.ink, 0.3)}${strokeAttrs(TOKEN_OUTLINE, 0.04)}/>` +
      (barFraction > 0
        ? `<rect${attrs({ x: -barW / 2, y: -TOKEN_BAR_HEIGHT_M / 2, width: barW * barFraction, height: TOKEN_BAR_HEIGHT_M })}${fillAttrs(barFill)} stroke="none"/>`
        : '')
    s += `<g${poseAttr(barD * Math.sin(rad), -barD * Math.cos(rad), upright)}>${bar}</g>`
  }
  if (el.label) {
    const maxChars = Math.floor(TOKEN_LABEL_WIDTH_M / (TOKEN_LABEL_SIZE_M * 0.5))
    s += `<g${poseAttr(-labelD * Math.sin(rad), labelD * Math.cos(rad), upright)}>${textSvg(truncate(el.label, maxChars), 0, 0, { size: TOKEN_LABEL_SIZE_M, color: ctx.pal.ink, anchor: 'middle' })}</g>`
  }
  return `<g${poseAttr(el.x, el.y, el.rotation)}>${s}</g>`
}

function elementSvg(el: MapElement, ctx: Ctx, frameRotation: number): string {
  const pose = poseAttr(el.x, el.y, el.rotation)
  switch (el.type) {
    case 'group':
      return `<g${pose}>${el.children.map((c) => elementSvg(c, ctx, frameRotation + el.rotation)).join('')}</g>`
    case 'compound': {
      const rings = compoundGeometry(el).flatMap((polygon) => polygon.map(ringToFlat))
      if (rings.length === 0) return ''
      return `<path d="${ringsPath(rings)}" fill-rule="evenodd"${pose}${fillAttrs(el.fill)}${strokeAttrs(el.stroke, el.strokeWidth)}${opacityAttr(el)}/>`
    }
    case 'rect':
      return `<rect${attrs({ width: el.width, height: el.height })}${pose}${fillAttrs(el.fill)}${strokeAttrs(el.stroke, el.strokeWidth)}${opacityAttr(el)}/>`
    case 'ellipse':
      return `<ellipse${attrs({ rx: el.radiusX, ry: el.radiusY })}${pose}${fillAttrs(el.fill)}${strokeAttrs(el.stroke, el.strokeWidth)}${opacityAttr(el)}/>`
    case 'line': {
      const stroke = strokeAttrs(el.stroke, el.strokeWidth, { dash: el.dashed ? lineDash(el.strokeWidth) : undefined })
      if (el.closed && el.holes && el.holes.length > 0) {
        return `<path d="${ringsPath([el.points, ...el.holes])}" fill-rule="evenodd"${pose}${fillAttrs(el.fill)}${stroke}${opacityAttr(el)}/>`
      }
      return `<path d="${pointsPath(el.points, el.closed)}"${pose}${el.closed ? fillAttrs(el.fill) : ' fill="none"'}${stroke}${opacityAttr(el)}/>`
    }
    case 'freehand':
      return `<path d="${splinePath(el.points, 0.4)}"${pose} fill="none"${strokeAttrs(el.stroke, el.strokeWidth)} stroke-linecap="round"/>`
    case 'text':
      return `<g${pose}>${textSvg(el.text, 0, 0, { size: el.fontSize, color: el.color, lineHeight: TEXT_LINE_HEIGHT })}</g>`
    case 'image': {
      const asset = ctx.assets[el.assetId]
      if (!asset) return ''
      return `<image${attrs({ href: asset.dataUrl, width: el.width, height: el.height, preserveAspectRatio: 'none' })}${pose}/>`
    }
    case 'token':
      return tokenSvg(el, ctx, frameRotation)
    case 'area':
      return areaSvg(el, ctx)
    case 'device': {
      const rect = `<rect${attrs({ x: -DEVICE_SIZE / 2, y: -DEVICE_SIZE / 2, width: DEVICE_SIZE, height: DEVICE_SIZE })}${fillAttrs(ctx.pal.background)}${strokeAttrs(ctx.pal.ink, DEVICE_STROKE_M)}/>`
      const g = DEVICE_SIZE * DEVICE_GLYPH_FRACTION
      const glyph = glyphSvg(DEVICE_GLYPHS[el.kind], -g / 2, -g / 2, g, ctx.pal.ink)
      return `<g${pose}>${rect}${glyph}${markerLabel(el.label, DEVICE_SIZE / 2 + MARKER_LABEL_GAP_M, ctx)}</g>`
    }
    case 'accessPoint': {
      const ring = `<circle${attrs({ r: el.rangeM })} fill="none"${strokeAttrs(ctx.pal.net, ACCESS_RING_STROKE_M, { dash: RANGE_DASH })}/>`
      const dot = `<circle${attrs({ r: ACCESS_POINT_RADIUS })}${fillAttrs(ctx.pal.net)} stroke="none"/>`
      return `<g${pose}>${ring}${dot}${markerLabel(el.label, ACCESS_POINT_RADIUS + MARKER_LABEL_GAP_M, ctx)}</g>`
    }
  }
}

const opacityAttr = (el: { occluder?: { heightM: number | null } | null }): string =>
  attrs({ opacity: lowObstacleOpacity(el) })

/** Grid lines over `box` like the canvas (every 5th line stronger); thinned when there would be too many. */
function gridSvg(map: Scene['map'], box: BBox, pal: MapPalette): string {
  const cell = map.grid.metersPerCell
  const cols = (box.maxX - box.minX) / cell
  const rows = (box.maxY - box.minY) / cell
  const MAX_LINES = 2000
  if (cols + rows > MAX_LINES * 5) return ''
  const strongOnly = cols + rows > MAX_LINES
  const strong = (n: number) => ((n % 5) + 5) % 5 === 0
  const firstI = Math.floor(box.minX / cell)
  const lastI = Math.ceil(box.maxX / cell)
  const firstJ = Math.floor(box.minY / cell)
  const lastJ = Math.ceil(box.maxY / cell)
  const width = 1 / PX_PER_METER
  let out = ''
  for (const pass of [false, true]) {
    if (!pass && strongOnly) continue
    let d = ''
    for (let i = firstI; i <= lastI; i++) {
      if (strong(i) === pass) d += `M${num(i * cell)} ${num(box.minY)}V${num(box.maxY)}`
    }
    for (let j = firstJ; j <= lastJ; j++) {
      if (strong(j) === pass) d += `M${num(box.minX)} ${num(j * cell)}H${num(box.maxX)}`
    }
    const { color, alpha } = pass ? pal.gridStrong : pal.gridMinor
    if (d) out += `<path d="${d}" fill="none"${strokeAttrs(color, width, { alpha, round: false })}/>`
  }
  return `<g>${out}</g>`
}

/** `@font-face` rules embedding both Jost cuts as data URLs. */
export function fontFaceCss(font: FontData): string {
  const face = (weight: number, data: string) =>
    `@font-face{font-family:'${PDF_FONT_NAME}';font-weight:${weight};font-style:normal;src:url(data:font/ttf;base64,${data}) format('truetype');}`
  return face(400, font.regular) + face(700, font.bold)
}

/** Root `<svg>` of the given inner markup; the viewBox is the world box, width/height are in px. */
export function svgDocument(
  box: BBox,
  pxPerMetre: number,
  inner: string,
  options: { embedFont?: FontData | null; defs?: string; background?: string | null } = {},
): string {
  const w = box.maxX - box.minX
  const h = box.maxY - box.minY
  const style = options.embedFont ? `<style>${fontFaceCss(options.embedFont)}</style>` : ''
  const defs = style || options.defs ? `<defs>${style}${options.defs ?? ''}</defs>` : ''
  const bg = options.background
    ? `<rect${attrs({ x: box.minX, y: box.minY, width: w, height: h, fill: options.background })}/>`
    : ''
  return (
    '<svg xmlns="http://www.w3.org/2000/svg"' +
    attrs({
      width: Math.max(1, Math.round(w * pxPerMetre)),
      height: Math.max(1, Math.round(h * pxPerMetre)),
      viewBox: `${num(box.minX)} ${num(box.minY)} ${num(w)} ${num(h)}`,
      'font-family': EXPORT_FONT_FAMILY,
    }) +
    `>${defs}${bg}${inner}</svg>`
  )
}

/**
 * The map of a scene as a standalone SVG string (viewBox in metres). Built from the project
 * model, not from the canvas, so SVG, PNG and PDF all show the same drawing.
 */
export function mapToSvg(scene: SceneSource, project: ProjectSource, options: MapSvgOptions): string {
  const box = resolveMapBounds(scene, options)
  const bg = resolveBackground(options.background, scene)
  const pal = mapPalette(bg.base)
  const tokenIds = scene.encounter.entries.flatMap((e) => (e.ref.kind === 'token' ? [e.ref.tokenId] : []))
  const activeEntry = scene.encounter.entries.find((e) => e.id === scene.encounter.activeEntryId)
  const ctx: Ctx = {
    assets: project.assets,
    archetypes: project,
    pal,
    playerSafe: options.playerSafe,
    showVision: options.showVision ?? false,
    inCombat: new Set(tokenIds),
    activeToken: activeEntry?.ref.kind === 'token' ? activeEntry.ref.tokenId : null,
    patterns: new Map(),
    hatch: options.hatch ?? 'pattern',
    clips: { n: 0 },
  }
  let layersSvg = ''
  for (const { elements } of exportLayers(scene, options)) {
    const body = elements.map((el) => elementSvg(el, ctx, 0)).join('')
    if (body) layersSvg += `<g>${body}</g>`
  }
  const grid = options.includeGrid ? gridSvg(scene.map, box, pal) : ''
  const defs = [...ctx.patterns].map(([color, id]) => hatchPattern(id, color)).join('')
  return svgDocument(box, options.pxPerMetre, grid + layersSvg, { embedFont: options.embedFont, defs, background: bg.fill })
}

/** SVG pattern of diagonal hatching (the area hatching of the canvas, in the area's own frame). */
function hatchPattern(id: string, color: string): string {
  const spacing = HATCH_SPACING_M
  return (
    `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${spacing}" height="${spacing}" patternTransform="rotate(45)">` +
    `<line x1="0" y1="0" x2="0" y2="${spacing}"${strokeAttrs(color, AREA_HATCH_STROKE_M, { alpha: 0.8, round: false })}/>` +
    '</pattern>'
  )
}
