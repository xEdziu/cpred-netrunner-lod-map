import type { CardStats, CardType, LibraryCard } from '@/model'

/** Bump when the seed list changes; stored in the DB meta store once the library was seeded. */
export const SEED_VERSION = '1'

const NONE: CardStats = {
  per: null,
  spd: null,
  atk: null,
  def: null,
  rez: null,
  interface: null,
  netActions: null,
  combatValue: null,
}

const SEED_TIME = '2026-01-01T00:00:00.000Z'

function card(
  slug: string,
  type: CardType,
  name: string,
  subtype: string,
  stats: Partial<CardStats>,
  effect: string,
  price: string,
): LibraryCard {
  return {
    id: `book:${slug}`,
    type,
    name,
    subtype,
    stats: { ...NONE, ...stats },
    effect,
    price,
    imageAssetId: null,
    image: null,
    hidden: false,
    source: 'book',
    updatedAt: SEED_TIME,
  }
}

const ANTI_PERSONNEL = 'Przeciwbiałkowy'
const ANTI_PROGRAM = 'Przeciwprogramowy'

function ice(
  slug: string,
  name: string,
  subtype: string,
  [per, spd, atk, def, rez]: [number, number, number, number, number],
  effect: string,
  price: string,
): LibraryCard {
  return card(slug, 'blackIce', name, subtype, { per, spd, atk, def, rez }, effect, price)
}

function demon(slug: string, name: string, [rez, iface, netActions, combatValue]: [number, number, number, number], price: string): LibraryCard {
  return card(
    slug,
    'demon',
    name,
    '',
    { rez, interface: iface, netActions, combatValue },
    'Obsługuje węzły kontrolne i broni Architektury; zna położenie intruzów, hasła go nie zatrzymują.',
    price,
  )
}

function program(
  slug: string,
  name: string,
  subtype: string,
  [atk, def, rez]: [number, number, number],
  effect: string,
  price: string,
): LibraryCard {
  return card(slug, 'program', name, subtype, { atk, def, rez }, effect, price)
}

/** Stats from the Polish core rulebook; effects are our own short paraphrases. */
export const BOOK_CARDS: readonly LibraryCard[] = [
  ice('zmija', 'Żmija', ANTI_PERSONNEL, [4, 6, 2, 2, 15], 'Niszczy losowy program na decku celu.', '100 eb'),
  ice('olbrzym', 'Olbrzym', ANTI_PERSONNEL, [2, 2, 8, 4, 25], '3k6 w mózg i wyrzuca z Sieci bez bezpiecznego rozłączenia (działają spotkane LOD-y).', '1000 eb'),
  ice('piekielny-ogar', 'Piekielny ogar', ANTI_PERSONNEL, [6, 6, 6, 2, 20], '2k6 w mózg i podpala deck/ubranie: 2 obrażenia na koniec tury, aż ktoś ugasi.', '500 eb'),
  ice('kraken', 'Kraken', ANTI_PERSONNEL, [6, 2, 8, 4, 30], '3k6 w mózg; do końca następnej tury cel nie zejdzie niżej ani nie rozłączy się bezpiecznie.', '1000 eb'),
  ice('lisz', 'Lisz', ANTI_PERSONNEL, [8, 2, 6, 2, 25], 'Na godzinę −1k6 do INT, REF i ZW celu (min. 1).', '500 eb'),
  ice('kruk', 'Kruk', ANTI_PERSONNEL, [6, 4, 4, 2, 15], 'Derezuje losowy program obronny, potem 1k6 w mózg.', '50 eb'),
  ice('skorpion', 'Skorpion', ANTI_PERSONNEL, [2, 6, 2, 2, 15], 'Na godzinę −1k6 do RUCH celu (min. 1).', '100 eb'),
  ice('skunks', 'Skunks', ANTI_PERSONNEL, [2, 4, 4, 2, 10], 'Dopóki działa: −2 do testów Ślizgu celu (kumuluje się między Skunksami).', '500 eb'),
  ice('bledny-ognik', 'Błędny ognik', ANTI_PERSONNEL, [4, 4, 4, 2, 15], '1k6 w mózg i −1 Akcja Sieciowa w następnej turze (min. 2).', '50 eb'),
  ice('smok', 'Smok', ANTI_PROGRAM, [6, 4, 6, 6, 30], '6k6 obrażeń programowi; zderezowany zamiast tego zostaje zniszczony.', '1000 eb'),
  ice('zabojca', 'Zabójca', ANTI_PROGRAM, [4, 8, 6, 2, 20], '4k6 obrażeń programowi; zderezowany zostaje zniszczony.', '500 eb'),
  ice('szablozab', 'Szabloząb', ANTI_PROGRAM, [8, 6, 6, 2, 25], '6k6 obrażeń programowi; zderezowany zostaje zniszczony.', '1000 eb'),

  demon('diablik', 'Diablik', [15, 3, 2, 14], '1000 eb'),
  demon('ifryt', 'Ifryt', [25, 4, 3, 14], '5000 eb'),
  demon('balron', 'Balron', [30, 7, 4, 14], '10 000 eb'),

  program('gumka', 'Gumka', 'Dopalacz', [0, 0, 7], '+2 do Maskowania, gdy działa.', '20 eb'),
  program('mam-cie', 'Mam cię!', 'Dopalacz', [0, 0, 7], '+2 do Zwiadu, gdy działa.', '20 eb'),
  program('szybki-bil', 'Szybki Bil', 'Dopalacz', [0, 0, 7], '+2 do Prędkości, gdy działa.', '100 eb'),
  program('robak', 'Robak', 'Dopalacz', [0, 0, 7], '+2 do Backdooru, gdy działa.', '50 eb'),
  program('pancerz', 'Pancerz', 'Obrońca', [0, 0, 7], '−4 do obrażeń zadanych mózgowi; raz na wejście, jedna kopia naraz.', '50 eb'),
  program('powloka', 'Powłoka', 'Obrońca', [0, 0, 7], 'Zeruje ATK atakujących programów (nie LOD-ów); raz na wejście.', '50 eb'),
  program('tarcza', 'Tarcza', 'Obrońca', [0, 0, 7], 'Blokuje pierwszy udany atak programu (nie LOD-a), potem się derezuje.', '20 eb'),
  program('mlot-na-wroga', 'Młot na wroga', 'Agresor przeciwprogramowy', [1, 0, 0], '3k6 programom, 2k6 Czarnym LOD-om.', '50 eb'),
  program('miecz', 'Miecz', 'Agresor przeciwprogramowy', [1, 0, 0], '3k6 Czarnym LOD-om, 2k6 innym programom.', '50 eb'),
  program('dekkrash', 'DekKRASH', 'Agresor przeciwbiałkowy', [0, 0, 0], 'Wyrzuca wrogiego netrunnera z Sieci bez bezpiecznego rozłączenia.', '100 eb'),
  program('piekielny-pocisk', 'Piekielny pocisk', 'Agresor przeciwbiałkowy', [2, 0, 0], '2k6 w mózg i podpala deck/ubranie celu.', '100 eb'),
  program('nerwosol', 'Nerwosol', 'Agresor przeciwbiałkowy', [0, 0, 0], 'Na godzinę −1k6 do INT, REF i ZW celu.', '100 eb'),
  program('trujacy-zgon', 'Trujący zgon', 'Agresor przeciwbiałkowy', [0, 0, 0], 'Niszczy losowy program (nie LOD) na decku celu.', '100 eb'),
  program('superklej', 'Superklej', 'Agresor przeciwbiałkowy', [2, 0, 0], 'Przez 1k6 rund cel nie zejdzie niżej ani nie rozłączy się bezpiecznie; raz na wejście.', '100 eb'),
  program('mozgoklep', 'Mózgoklep', 'Agresor przeciwbiałkowy', [1, 0, 0], '1k6 w mózg i −1 Akcja Sieciowa w następnej turze.', '50 eb'),
]

export const BOOK_CARD_IDS: ReadonlySet<string> = new Set(BOOK_CARDS.map((c) => c.id))

/** Fresh copies (callers may store them). */
export function seedCards(now: string): LibraryCard[] {
  return BOOK_CARDS.map((c) => structuredClone({ ...c, updatedAt: now }))
}
