import boldInline from '@/assets/fonts/Jost-700-Bold.ttf?inline'
import regularInline from '@/assets/fonts/Jost-400-Book.ttf?inline'
import type { FontData } from './svg/constants'

/** The real Jost TTFs as base64 for tests (the app loads them with fetch). */
export const TEST_FONTS: FontData = {
  regular: regularInline.slice(regularInline.indexOf('base64,') + 7),
  bold: boldInline.slice(boldInline.indexOf('base64,') + 7),
}
