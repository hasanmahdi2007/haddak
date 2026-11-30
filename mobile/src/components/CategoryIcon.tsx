import {
  Activity,
  AirVent,
  Anvil,
  AppWindow,
  Apple,
  Armchair,
  Atom,
  Baby,
  Banknote,
  BatteryCharging,
  Beef,
  Blinds,
  Blocks,
  BookOpen,
  Briefcase,
  Brush,
  Bug,
  Building,
  Cake,
  Calculator,
  Camera,
  Candy,
  Car,
  ChefHat,
  CircleDot,
  Coffee,
  Cog,
  Container,
  Cookie,
  Cpu,
  Croissant,
  Droplet,
  Droplets,
  Dumbbell,
  Feather,
  Flame,
  FlaskConical,
  Flower2,
  Footprints,
  Fuel,
  Gem,
  Gift,
  Glasses,
  GraduationCap,
  Grid3x3,
  Guitar,
  Hamburger,
  Hammer,
  Hand,
  HandHeart,
  Handbag,
  Heart,
  Hospital,
  IceCreamCone,
  Key,
  KeyRound,
  KeyboardMusic,
  Lamp,
  Landmark,
  Languages,
  Laptop,
  LayoutGrid,
  type LucideIcon,
  Monitor,
  MonitorSmartphone,
  Music,
  Nut,
  PaintBucket,
  PaintRoller,
  Palette,
  PartyPopper,
  PawPrint,
  Pencil,
  PenTool,
  PersonStanding,
  Piano,
  Plane,
  Plug,
  Printer,
  Refrigerator,
  Ruler,
  Sandwich,
  Scale,
  ScanFace,
  Scissors,
  Shield,
  ShipWheel,
  Shirt,
  ShoppingCart,
  Smartphone,
  Smile,
  Snowflake,
  Sofa,
  Soup,
  Sparkles,
  SprayCan,
  Stethoscope,
  Store,
  Swords,
  Trophy,
  Truck,
  Tv,
  Users,
  Utensils,
  Video,
  WashingMachine,
  Waves,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react-native';

import type { Category } from '@/api';
import { categoryArt } from '@/lib/art.generated';
import { homeGroups, useCategories, type CategoryNode } from '@/lib/categories';
import { hueAt, hues, size } from '@/theme';

/**
 * Icon keys sent by the API (`category.icon`) mapped to line icons.
 * An unknown key falls back to a generic shop icon, so a new category added
 * on the backend never breaks the app.
 */
const ICONS: Record<string, LucideIcon> = {
  tech: Wrench,
  phone: Smartphone,
  laptop: Laptop,
  appliance: WashingMachine,
  home: Hammer,
  plumber: Droplets,
  electrician: Zap,
  painter: PaintRoller,
  ac: AirVent,
  music: Music,
  saxophone: Wind,
  piano: Piano,
  oud: KeyboardMusic,
  guitar: Guitar,
  tutoring: GraduationCap,
  math: Calculator,
  languages: Languages,
  science: FlaskConical,
  doctor: Stethoscope,
  dermatologist: ScanFace,
  dentist: Smile,
  pediatrician: Baby,
  art: Palette,
  drawing: Brush,
  calligraphy: Feather,
  sweets: Cookie,
  'arabic-sweets': Croissant,
  cake: Cake,
  beauty: Scissors,
  barber: Scissors,
  salon: Sparkles,
  car: Car,
  mechanic: Cog,
  'car-electric': BatteryCharging,
  tailor: Shirt,
  alterations: Scissors,
  tailoring: Ruler,
  cleaning: SprayCan,
  'house-cleaning': SprayCan,
  carpet: Sofa,
  fitness: Dumbbell,
  trainer: Dumbbell,
  swimming: Waves,

  // Keys used by the backend seed data.
  devices: MonitorSmartphone,
  tv: Tv,
  book: BookOpen,
  calculator: Calculator,
  atom: Atom,
  language: Languages,
  stethoscope: Stethoscope,
  skin: ScanFace,
  tooth: Smile,
  baby: Baby,
  tools: Hammer,
  pipe: Droplets,
  bolt: Zap,
  hammer: Hammer,
  snowflake: Snowflake,
  'paint-roller': PaintRoller,
  palette: Palette,
  pencil: Pencil,
  brush: Brush,
  pen: PenTool,
  candy: Candy,
  baklava: Croissant,
  scissors: Scissors,
  'hair-dryer': Sparkles,
  'nail-polish': Hand,
  wrench: Wrench,
  'car-battery': BatteryCharging,
  water: Droplet,
  dumbbell: Dumbbell,
  yoga: PersonStanding,
  karate: Swords,
  needle: Shirt,
  shoe: Footprints,
  camera: Camera,
  video: Video,

  // Category tree v2 (docs/SCHEMA.md, migration 0017). Where Lucide has no exact
  // icon, the closest one stands in (noted on the line).
  glasses: Glasses,
  flask: FlaskConical,
  activity: Activity,
  hospital: Hospital,
  key: Key,
  sparkles: Sparkles,
  truck: Truck,
  bug: Bug,
  container: Container,
  window: AppWindow, // no plain window icon: a framed window
  grid: Grid3x3,
  anvil: Anvil,
  armchair: Armchair,
  tyre: CircleDot, // no tyre icon: a ring with a hub
  cog: Cog,
  steering: ShipWheel, // no steering-wheel icon: the closest wheel
  fuel: Fuel,
  'car-key': KeyRound, // no car key: a plain key
  'tow-truck': Truck, // no tow truck: a truck
  trophy: Trophy,
  flower: Flower2,
  utensils: Utensils,
  sandwich: Sandwich,
  burger: Hamburger,
  coffee: Coffee,
  croissant: Croissant,
  'ice-cream': IceCreamCone,
  'chef-hat': ChefHat,
  cart: ShoppingCart,
  store: Store,
  apple: Apple,
  beef: Beef,
  nut: Nut,
  droplets: Droplets,
  shirt: Shirt,
  bag: Handbag,
  gem: Gem,
  spray: SprayCan,
  sofa: Sofa,
  fridge: Refrigerator,
  plug: Plug,
  'paint-bucket': PaintBucket,
  lamp: Lamp,
  blinds: Blinds,
  flame: Flame,
  paw: PawPrint,
  briefcase: Briefcase,
  'washing-machine': WashingMachine,
  printer: Printer,
  banknote: Banknote,
  building: Building,
  plane: Plane,
  scale: Scale,
  shield: Shield,
  smartphone: Smartphone,
  monitor: Monitor,
  cpu: Cpu,
  party: PartyPopper, // the group and "party supplies" share the popper
  heart: Heart,
  'party-popper': PartyPopper,
  venue: Landmark, // no venue icon: a hall with columns
  gift: Gift,
  blocks: Blocks,
  'hand-heart': HandHeart,
  users: Users,
  soup: Soup,

  // App-only key: the "All categories" tile on Home.
  'all-categories': LayoutGrid,
};

interface Props {
  icon: string;
  color: string;
  size?: number;
}

export function CategoryIcon({ icon, color, size: iconSize = size.tileIcon }: Props) {
  const Icon = ICONS[icon] ?? Store;
  return <Icon color={color} size={iconSize} strokeWidth={size.stroke} />;
}

// ---------------------------------------------------------------------------
// The colour of a category's group
// ---------------------------------------------------------------------------

/** All categories lays the groups out two to a row; neighbours there must differ too. */
const GRID_COLUMNS = 2;

const hueCache = new WeakMap<CategoryNode[], Map<number, number>>();

/**
 * Which hue (an index for `hueAt`) each group takes. The everyday groups keep their place
 * on Home (0 to 7), so a group has the same colour everywhere. The other groups take the
 * next hues in turn, skipping any hue a neighbour on All categories already has (left,
 * right, above, below). Worked out once per category list.
 */
export function groupHueIndexes(tree: CategoryNode[]): Map<number, number> {
  const known = hueCache.get(tree);
  if (known) return known;
  const result = new Map<number, number>();
  homeGroups(tree).forEach((group, i) => result.set(group.id, i));
  let next = result.size;
  tree.forEach((group, p) => {
    if (result.has(group.id)) return;
    const neighbours = [
      p % GRID_COLUMNS === 0 ? -1 : p - 1,
      (p + 1) % GRID_COLUMNS === 0 ? -1 : p + 1,
      p - GRID_COLUMNS,
      p + GRID_COLUMNS,
    ];
    const taken = neighbours
      .map((q) => (q >= 0 && q < tree.length ? result.get(tree[q].id) : undefined))
      .filter((i): i is number => i !== undefined)
      .map((i) => i % hues.length);
    let pick = next;
    while (taken.includes(pick % hues.length) && pick < next + hues.length) pick += 1;
    result.set(group.id, pick);
    next = pick + 1;
  });
  hueCache.set(tree, result);
  return result;
}

const iconCache = new WeakMap<Map<number, Category>, Map<string, Category>>();

/** The first category drawn with this icon (for a saved provider, which keeps only the icon). */
function byIcon(byId: Map<number, Category>, icon: string): Category | undefined {
  let map = iconCache.get(byId);
  if (!map) {
    map = new Map();
    for (const category of byId.values()) if (!map.has(category.icon)) map.set(category.icon, category);
    iconCache.set(byId, map);
  }
  return map.get(icon);
}

/**
 * The solid colour of a category's group (its square on Home and on All categories),
 * found by the category's id or, failing that, by its icon. Null when the group is not
 * known (the list has not arrived): the caller draws a neutral square instead.
 */
/**
 * The category's picture (assets/art, `categoryArt`): its own when it has one, else its
 * group's, so a plumber with no photo shows the home-repair picture. Undefined when the set
 * has neither (the line icon on colour is used then).
 */
export function useCategoryArt(icon: string, categoryId?: number): number | undefined {
  const { byId } = useCategories();
  const category = (categoryId !== undefined ? byId.get(categoryId) : undefined) ?? byIcon(byId, icon);
  if (!category) return undefined;
  const parent = category.parent_id !== null ? byId.get(category.parent_id) : undefined;
  return categoryArt[category.slug] ?? (parent ? categoryArt[parent.slug] : undefined);
}

export function useCategoryHue(icon: string, categoryId?: number): string | null {
  const { tree, byId } = useCategories();
  const category = (categoryId !== undefined ? byId.get(categoryId) : undefined) ?? byIcon(byId, icon);
  if (!category) return null;
  const index = groupHueIndexes(tree).get(category.parent_id ?? category.id);
  return index === undefined ? null : hueAt(index);
}
