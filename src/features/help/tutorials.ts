/** PDF tutorials served from public/poradniki (regenerated with `npm run docs:tutorials`). */
export interface TutorialLink {
  id: 'gm' | 'player'
  label: string
  href: string
}

const base = import.meta.env.BASE_URL

export const TUTORIAL_GM: TutorialLink = {
  id: 'gm',
  label: 'Poradnik MG (PDF)',
  href: `${base}poradniki/poradnik-mg.pdf`,
}

export const TUTORIAL_PLAYER: TutorialLink = {
  id: 'player',
  label: 'Poradnik gracza (PDF)',
  href: `${base}poradniki/poradnik-gracza.pdf`,
}

export const TUTORIAL_LINKS: readonly TutorialLink[] = [TUTORIAL_GM, TUTORIAL_PLAYER]
