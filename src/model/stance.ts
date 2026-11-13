import type { Stance, TokenElement } from './schema/elements'

/** Eye / body height (metres) of the fixed stances. */
export const STANCE_HEIGHT_M: Record<Exclude<Stance, 'custom'>, number> = {
  standing: 1.7,
  crouching: 1,
  prone: 0.3,
}

/** Height of a token's eyes (and of its body, for being seen) in metres. */
export function tokenHeight(token: Pick<TokenElement, 'stance' | 'eyeHeightM'>): number {
  if (token.stance === 'custom') return token.eyeHeightM ?? STANCE_HEIGHT_M.standing
  return STANCE_HEIGHT_M[token.stance]
}
