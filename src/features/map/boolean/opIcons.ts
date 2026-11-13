import { Blend, Combine, Diff, SquareMinus, type LucideIcon } from 'lucide-react'
import type { CompoundOp } from '@/model'

/** Icon of each boolean operation (layers panel). */
export const COMPOUND_OP_ICONS: Record<CompoundOp, LucideIcon> = {
  union: Combine,
  subtract: SquareMinus,
  intersect: Blend,
  exclude: Diff,
}
