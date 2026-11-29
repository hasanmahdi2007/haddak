import { Image, type ImageSourcePropType, type StyleProp, type ImageStyle } from 'react-native';

import type { ColorTokens } from '@/theme';

/**
 * The 3D pictures of the Fresh design (DESIGN.md, "Pictures"): Microsoft Fluent Emoji 3D,
 * MIT licence (assets/illustrations/LICENSE-fluentui-emoji.txt), resized to 192 px.
 * They are pictures, never controls on their own: whatever they sit in carries the label.
 */
const SOURCES = {
  alarmClock: require('../../assets/illustrations/alarm-clock.png'),
  apple: require('../../assets/illustrations/apple.png'),
  bell: require('../../assets/illustrations/bell.png'),
  biceps: require('../../assets/illustrations/biceps.png'),
  books: require('../../assets/illustrations/books.png'),
  briefcase: require('../../assets/illustrations/briefcase.png'),
  burger: require('../../assets/illustrations/burger.png'),
  camera: require('../../assets/illustrations/camera.png'),
  candy: require('../../assets/illustrations/candy.png'),
  car: require('../../assets/illustrations/car.png'),
  couch: require('../../assets/illustrations/couch.png'),
  dividers: require('../../assets/illustrations/dividers.png'),
  dog: require('../../assets/illustrations/dog.png'),
  dress: require('../../assets/illustrations/dress.png'),
  falafel: require('../../assets/illustrations/falafel.png'),
  gift: require('../../assets/illustrations/gift.png'),
  glowingStar: require('../../assets/illustrations/glowing-star.png'),
  guitar: require('../../assets/illustrations/guitar.png'),
  handshake: require('../../assets/illustrations/handshake.png'),
  heart: require('../../assets/illustrations/heart.png'),
  highVoltage: require('../../assets/illustrations/high-voltage.png'),
  laptop: require('../../assets/illustrations/laptop.png'),
  lock: require('../../assets/illustrations/lock.png'),
  magnifier: require('../../assets/illustrations/magnifier.png'),
  megaphone: require('../../assets/illustrations/megaphone.png'),
  moneyBag: require('../../assets/illustrations/money-bag.png'),
  palette: require('../../assets/illustrations/palette.png'),
  party: require('../../assets/illustrations/party.png'),
  phone: require('../../assets/illustrations/phone.png'),
  pin: require('../../assets/illustrations/pin.png'),
  rocket: require('../../assets/illustrations/rocket.png'),
  scissors: require('../../assets/illustrations/scissors.png'),
  shield: require('../../assets/illustrations/shield.png'),
  shop: require('../../assets/illustrations/shop.png'),
  sparkles: require('../../assets/illustrations/sparkles.png'),
  speech: require('../../assets/illustrations/speech.png'),
  star: require('../../assets/illustrations/star.png'),
  stethoscope: require('../../assets/illustrations/stethoscope.png'),
  tag: require('../../assets/illustrations/tag.png'),
  thread: require('../../assets/illustrations/thread.png'),
  toolbox: require('../../assets/illustrations/toolbox.png'),
  wrench: require('../../assets/illustrations/wrench.png'),
} satisfies Record<string, ImageSourcePropType>;

export type IllustrationName = keyof typeof SOURCES;

/**
 * Category group icon keys (from the API, `category.icon`) to their picture. Only the
 * 23 top-level groups and the app's "All categories" tile have one; child categories
 * keep their line icon (CategoryIcon). An unknown key gets no picture.
 */
const GROUP_PICTURES: Record<string, IllustrationName> = {
  devices: 'laptop',
  music: 'guitar',
  book: 'books',
  stethoscope: 'stethoscope',
  tools: 'toolbox',
  bolt: 'highVoltage',
  palette: 'palette',
  candy: 'candy',
  scissors: 'scissors',
  car: 'car',
  dumbbell: 'biceps',
  needle: 'thread',
  camera: 'camera',
  utensils: 'burger',
  cart: 'apple',
  shirt: 'dress',
  sofa: 'couch',
  paw: 'dog',
  briefcase: 'briefcase',
  smartphone: 'phone',
  party: 'party',
  gift: 'gift',
  'hand-heart': 'handshake',
  'all-categories': 'dividers',
};

/** The picture for a category group's icon key, or null when it has none. */
export function groupPicture(icon: string): IllustrationName | null {
  return GROUP_PICTURES[icon] ?? null;
}

/** The four soft tints behind pictures, in the order tiles and banners take them. */
export const TINTS = ['tintBlue', 'tintSun', 'tintPeach', 'tintRose'] as const satisfies readonly (keyof ColorTokens)[];

export type Tint = (typeof TINTS)[number];

/** The tint for the nth item, so neighbours in a row or a strip never match. */
export function tintAt(n: number): Tint {
  return TINTS[((n % TINTS.length) + TINTS.length) % TINTS.length];
}

interface Props {
  name: IllustrationName;
  /** Width and height in dp (the pictures are square). */
  size: number;
  style?: StyleProp<ImageStyle>;
}

/** One 3D picture. Decorative: screen readers skip it; the thing around it is labelled. */
export function Illustration({ name, size, style }: Props) {
  return (
    <Image
      source={SOURCES[name]}
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
