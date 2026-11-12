import {
  Biohazard,
  Bike,
  Bomb,
  Bot,
  Briefcase,
  Camera,
  Car,
  Cpu,
  Cross,
  Crown,
  Dog,
  Dumbbell,
  Eye,
  Flame,
  Gem,
  Ghost,
  Hammer,
  Key,
  Lock,
  Network,
  Radio,
  Server,
  Shield,
  Siren,
  Skull,
  Swords,
  Syringe,
  User,
  Wifi,
  Wrench,
  Zap,
  Crosshair,
} from 'lucide'

/** Raw lucide icon data: [tag, attributes][] on a 24x24 grid, stroke based. */
export type IconNode = readonly (readonly [string, Record<string, string | number | undefined>])[]

/** Curated glyphs (kebab-case lucide names) for token archetypes. */
export const TOKEN_ICONS: Readonly<Record<string, IconNode>> = {
  user: User as IconNode,
  shield: Shield as IconNode,
  crosshair: Crosshair as IconNode,
  network: Network as IconNode,
  swords: Swords as IconNode,
  cross: Cross as IconNode,
  bot: Bot as IconNode,
  skull: Skull as IconNode,
  car: Car as IconNode,
  bike: Bike as IconNode,
  dog: Dog as IconNode,
  eye: Eye as IconNode,
  radio: Radio as IconNode,
  cpu: Cpu as IconNode,
  zap: Zap as IconNode,
  flame: Flame as IconNode,
  bomb: Bomb as IconNode,
  briefcase: Briefcase as IconNode,
  gem: Gem as IconNode,
  crown: Crown as IconNode,
  ghost: Ghost as IconNode,
  siren: Siren as IconNode,
  wrench: Wrench as IconNode,
  syringe: Syringe as IconNode,
  lock: Lock as IconNode,
  key: Key as IconNode,
  camera: Camera as IconNode,
  server: Server as IconNode,
  wifi: Wifi as IconNode,
  biohazard: Biohazard as IconNode,
  dumbbell: Dumbbell as IconNode,
  hammer: Hammer as IconNode,
}

/** Glyphs offered in the archetype editor (the order of the grid). */
export const PICKABLE_ICONS: readonly string[] = Object.keys(TOKEN_ICONS)

export function iconNode(name: string): IconNode | null {
  return TOKEN_ICONS[name] ?? null
}
