/** Font stack of exported text: the registered PDF font / embedded @font-face first, then the app's web font. */
export const EXPORT_FONT_FAMILY = "Jost, 'Jost Variable', sans-serif"

/** Family name registered with jsPDF and used in the embedded @font-face. */
export const PDF_FONT_NAME = 'Jost'

/**
 * Baseline offset of a text line from its vertical middle, in em. Konva draws text with a
 * `middle` baseline; SVG needs the alphabetic one.
 */
export const BASELINE_FROM_MIDDLE_EM = 0.3

/** Base64 TTF data of the two Jost cuts (see fonts.ts), embedded into SVG as @font-face. */
export interface FontData {
  regular: string
  bold: string
}
