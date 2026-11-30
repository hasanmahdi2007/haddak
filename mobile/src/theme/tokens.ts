/**
 * Haddak design tokens. This file mirrors DESIGN.md; change them together.
 * Screens and components never use a raw colour or size: they read from here.
 */

export interface ColorTokens {
  /** Page ground. */
  background: string;
  /** White: every card, tile and block that sits on the ground (with `elevation.card`). */
  surface: string;
  /** Faint neutral inset inside a white card: the facts strip, stat tiles, today's hours. */
  surfaceInset: string;
  /** Soft grey: cards, tiles, fields, control tracks. */
  surfaceTint: string;
  /** Stronger grey: pressed surfaces. */
  surfaceTintStrong: string;

  /** Eerie black: filled buttons, the selected chip or segment, round arrow buttons. (Near white in the dark theme.) */
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  /** Text and icons that sit on a grey surface as a quiet action. */
  onPrimarySoft: string;
  /** Alice blue for positive marks: confirmed hires, "Hired through Haddak", icon squares. */
  primarySoft: string;

  /**
   * Trust: the Verified mark. A small solid black pill (and map disc) with a white
   * check and white words (`onTrust`). Never a large block.
   */
  trust: string;
  onTrust: string;

  /**
   * Signal: Haddak's electric blue. Verified, links, focus, the search go button on the dark
   * hero, the active banner progress, and Haddak's own moments. Ink stays the main action colour.
   */
  signal: string;
  signalPressed: string;
  onSignal: string;
  /** The same blue made light enough for lines and glows on the ink hero. */
  signalOnInk: string;

  /** Alice blue: the main tinted block. Featured, the sponsored card, info panels, done notices. Only ever a fill, with `onAccent` on it. */
  accent: string;
  accentSoft: string;
  onAccent: string;
  /** Slate blue for lines that must be seen on a map: the search circle. */
  accentStrong: string;
  /** See-through slate: the inside of the search circle. */
  accentWash: string;

  /**
   * Glow amber, the signature highlight. It marks Haddak's special moments only:
   * the Jarak AI mark, Sponsored, offers and their figure, "Available now".
   * Always a fill with dark words on it, never a text or line colour (too pale on white).
   */
  signature: string;
  /** Vanilla pressed. */
  signaturePressed: string;
  /**
   * A deep olive-yellow for thin lines and icons that sit on white, the ground or vanilla
   * (the story ring): 3:1 or more on all three.
   */
  signatureStrong: string;
  /** A pale vanilla wash: the claim card on an unclaimed profile. */
  signatureSoft: string;
  /** Dark ink for words and icons on a `signature` fill (AA on it). */
  onSignature: string;
  /**
   * Gold: the logo's warm glow as a small detail on light grounds (the rule under a section
   * heading, the banner progress, the Founding medal, the ring round Jarak's sparkle). Never
   * text, never a fill, never the only carrier of a meaning.
   */
  gold: string;

  /**
   * Aqua, the brightest colour of the palette (the lit "d" of the logo) as a fill: Jarak AI's
   * floating button and its marks. Always midnight words on it (`onAqua`, 8.8:1).
   */
  aqua: string;
  /** Aqua light: the far end of the Jarak button's sheen, pale aqua banners and washes. */
  aquaSoft: string;
  onAqua: string;

  /** The alice-blue block at the top of Home and behind a written update. */
  hero: string;
  /** Where the hero's midnight runs to: deep teal, the logo's own ink gradient. */
  heroDeep: string;
  /** A step lighter than `hero`: a block inside the dark hero card. */
  heroRaised: string;
  /** Black words and icons on `hero`. */
  onHero: string;
  /** Grey for supporting words on `hero` (AA on it). */
  onHeroMuted: string;
  /** Soft white for quiet controls inside the hero block (location, search by name), and while pressed. */
  heroControl: string;
  heroControlPressed: string;
  /** The fine signal rings drawn on the hero, and on the other banner grounds. */
  heroLine: string;
  lineOnSignal: string;
  lineOnSignature: string;
  lineOnSurface: string;

  text: string;
  textMuted: string;
  /** Captions and quiet icons. */
  textSubtle: string;

  /** Light grey line: outlined pills and chips. */
  border: string;
  /** Hairlines inside a white card (between the facts, between reviews). */
  divider: string;
  /** Control boundaries (3:1 against the ground). */
  outline: string;

  /** Rating stars. */
  rating: string;

  /** Errors only, and the emergency numbers in the assistant. */
  danger: string;
  dangerPressed: string;
  /** Text on a solid `danger` fill (the emergency Call buttons). */
  onDanger: string;
  dangerSoft: string;
  onDangerSoft: string;

  /** WhatsApp's own green, used only on the WhatsApp action. */
  whatsapp: string;
  whatsappPressed: string;
  onWhatsapp: string;

  /** Behind controls that sit on photos. */
  scrim: string;
  onScrim: string;
  /** The soft shadow under the one thing that floats: the card docked over the map. */
  shadow: string;

  /** The share sticker: pure white paper and dark ink in both themes, so a printed or
   *  shown QR code always scans (dark on light, never inverted). */
  qrPaper: string;
  qrInk: string;
}

/**
 * Light theme, "Midnight Glow" (founder, 2026-11-29: the palette of his reference logo,
 * clean, modern and professional, a brand colour we can claim). White and a faint cool
 * ground; midnight (a deep blue-teal ink) for words, main buttons, the chosen state and
 * the hero card; deep teal for trust, links and focus; aqua as the light on midnight
 * (rings, the lit "d" of the logo); a warm glow for Haddak's own moments (offers,
 * Sponsored, Available now, Jarak AI). Checked against Toters, Careem, Deliveroo and
 * the Taste Engine corpus: the midnight + aqua + warm glow combination is ours.
 * Contrast (checked 2026-11-29): text 15:1 or more on white and the ground; textMuted
 * 7:1 on the ground; white on primary 16:1; white on signal 6.2:1 (8.2:1 pressed);
 * signal as text 5.7:1 on the ground and 5.4:1 on pale teal; aqua 7.3:1 or more on
 * midnight; ink on glow 10.1:1 (the glow retuned 2026-11-30 from a pale peach to a living
 * amber, founder: "the yellow is kind of dead"); white on heroDeep 10.5:1 and onHeroMuted
 * 5:1 on it; midnight on aqua 8.8:1; outline 3.3:1 on the ground.
 */
export const lightColors: ColorTokens = {
  background: '#F3F6F7',
  surface: '#FFFFFF',
  surfaceInset: '#F3F6F7',
  surfaceTint: '#ECF0F2',
  surfaceTintStrong: '#DEE5E8',

  primary: '#0F1F2B',
  primaryPressed: '#223442',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#0F1F2B',
  primarySoft: '#E4F3F1',

  trust: '#1D6B70',
  onTrust: '#FFFFFF',

  signal: '#1D6B70',
  signalPressed: '#16575B',
  onSignal: '#FFFFFF',
  signalOnInk: '#4CCFC0',

  accent: '#E4F3F1',
  accentSoft: '#ECF0F2',
  onAccent: '#0F1F2B',
  accentStrong: '#1D6B70',
  accentWash: 'rgba(29, 107, 112, 0.10)',

  signature: '#FFBD59',
  signaturePressed: '#F7A93A',
  signatureStrong: '#8F5310',
  signatureSoft: '#FFF1D9',
  onSignature: '#0F1F2B',
  gold: '#E2A43C',

  aqua: '#4CCFC0',
  aquaSoft: '#C9F1EB',
  onAqua: '#0F1F2B',

  hero: '#0F1F2B',
  heroDeep: '#174550',
  heroRaised: '#1A2E3C',
  onHero: '#FFFFFF',
  onHeroMuted: '#A7B4BF',
  heroControl: 'rgba(255, 255, 255, 0.10)',
  heroControlPressed: 'rgba(255, 255, 255, 0.18)',
  heroLine: 'rgba(76, 207, 192, 0.30)',
  lineOnSignal: 'rgba(255, 255, 255, 0.26)',
  lineOnSignature: 'rgba(15, 31, 43, 0.14)',
  lineOnSurface: 'rgba(29, 107, 112, 0.16)',

  text: '#0F1F2B',
  textMuted: '#4A5560',
  textSubtle: '#56616C',

  border: '#E2E7EA',
  divider: '#ECF0F2',
  outline: '#7D8892',

  rating: '#F2A93B',

  danger: '#D92D20',
  dangerPressed: '#B42318',
  onDanger: '#FFFFFF',
  dangerSoft: '#FEE4E2',
  onDangerSoft: '#7A1A12',

  whatsapp: '#25D366',
  whatsappPressed: '#1EB958',
  onWhatsapp: '#062E17',

  scrim: 'rgba(15, 31, 43, 0.60)',
  onScrim: '#FFFFFF',
  shadow: 'rgba(15, 31, 43, 0.14)',

  qrPaper: '#FFFFFF',
  qrInk: '#0F1F2B',
};

/**
 * The logo's colours, for the few places that draw the brand itself (the wordmark,
 * the glow behind the hero rings). Screens use the colour roles above, not these.
 */
export const brand = {
  midnight: '#0F1F2B',
  deepTeal: '#173F4B',
  teal: '#1E6F74',
  aqua: '#4CCFC0',
  glow: '#FFD8A0',
  ground: '#F4F5F6',
} as const;

/** Dark theme: ink ground, lighter ink blocks, the same lavender (still with dark text on it). */
export const darkColors: ColorTokens = {
  background: '#12131F',
  surface: '#2A2C44',
  surfaceInset: '#232539',
  surfaceTint: '#1D1E32',
  surfaceTintStrong: '#3A3C57',

  primary: '#FAFEFF',
  primaryPressed: '#D0D2CF',
  onPrimary: '#1B1C2F',
  onPrimarySoft: '#FAFEFF',
  primarySoft: '#35325A',

  trust: '#FAFEFF',
  onTrust: '#1B1C2F',

  signal: '#8FA2FF',
  signalPressed: '#7C93FF',
  onSignal: '#0B1020',
  signalOnInk: '#8FA2FF',

  accent: '#B2A1FF',
  accentSoft: '#C0C4FF',
  onAccent: '#1B1C2F',
  accentStrong: '#B2A1FF',
  accentWash: 'rgba(178, 161, 255, 0.20)',

  signature: '#FF7A45',
  signaturePressed: '#F2622A',
  signatureStrong: '#FF7A45',
  signatureSoft: '#4A2A1C',
  onSignature: '#2A1306',
  gold: '#F2BE4A',

  aqua: '#4CCFC0',
  aquaSoft: '#1E4A4A',
  onAqua: '#0F1F2B',

  hero: '#2A2C44',
  heroDeep: '#1F3B48',
  heroRaised: '#34365A',
  onHero: '#FFFFFF',
  onHeroMuted: '#C9CBDA',
  heroControl: 'rgba(255, 255, 255, 0.10)',
  heroControlPressed: 'rgba(255, 255, 255, 0.18)',
  heroLine: 'rgba(143, 162, 255, 0.28)',
  lineOnSignal: 'rgba(255, 255, 255, 0.26)',
  lineOnSignature: 'rgba(11, 16, 32, 0.14)',
  lineOnSurface: 'rgba(143, 162, 255, 0.20)',

  text: '#F3F5F4',
  textMuted: '#BBBDCB',
  textSubtle: '#9C9EB0',

  border: '#34364D',
  divider: '#34364D',
  outline: '#7F8198',

  rating: '#F2BE4A',

  danger: '#FFB4AB',
  dangerPressed: '#FF8A7E',
  onDanger: '#3B0906',
  dangerSoft: '#5C1612',
  onDangerSoft: '#FFDAD5',

  whatsapp: '#25D366',
  whatsappPressed: '#1EB958',
  onWhatsapp: '#062E17',

  scrim: 'rgba(10, 11, 20, 0.72)',
  onScrim: '#FFFFFF',
  shadow: 'rgba(0, 0, 0, 0.50)',

  qrPaper: '#FFFFFF',
  qrInk: '#1B1C2F',
};

/**
 * One solid hue per category group, like app icons: a rounded square in the hue with a
 * white line icon. Muted, earthy hues that sit with midnight and teal; white on each is
 * 4.7:1 or more.
 * Groups take them in order (`hueAt`), so neighbours differ.
 */
export const hues = [
  '#1D6B70', // teal
  '#B5582F', // terracotta
  '#2A6F9E', // ocean
  '#7A4E7E', // plum
  '#23807A', // sea
  '#B6484C', // brick
  '#3E5568', // slate
  '#8A6536', // bronze
  '#585C96', // dusk
  '#2F5488', // denim
] as const;

/** The hue for the nth item. */
export function hueAt(n: number): string {
  return hues[((n % hues.length) + hues.length) % hues.length];
}

/**
 * Font family names as loaded in src/app/_layout.tsx (useFonts).
 * Latin text is Geist (Vercel's typeface, 2026-11-29 "Signal"): precise, modern, a little
 * futuristic. Geist has no Arabic letters, so Arabic is Readex Pro for every role (one
 * clean family, titles in its bold); `Txt` picks the set.
 */
export const fonts = {
  /** Geist: every Latin role. */
  latin: {
    regular: 'Geist_400Regular',
    medium: 'Geist_500Medium',
    semibold: 'Geist_600SemiBold',
    bold: 'Geist_700Bold',
  },
  /** Readex Pro for all Arabic. */
  arabic: {
    title: 'ReadexPro_700Bold',
    titleMedium: 'ReadexPro_600SemiBold',
    body: 'ReadexPro_400Regular',
    bodyMedium: 'ReadexPro_500Medium',
    bodyStrong: 'ReadexPro_600SemiBold',
  },
} as const;

export interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  /** Latin titles are set a touch tight; Arabic is never letter-spaced (it breaks the joins). */
  letterSpacing?: number;
}

const L = fonts.latin;

/**
 * Type roles for Latin text (Geist). Titles are semibold and set tight, like Uber,
 * Revolut and Linear; reading text is regular. Sizes are scalable (sp on Android):
 * never pass allowFontScaling={false}.
 */
export const type = {
  /** The question on Home, a provider's name. */
  display: { fontFamily: L.semibold, fontSize: 30, lineHeight: 36, letterSpacing: -0.9 },
  /** The biggest words: a short update in the story viewer, the discount figure of an offer. */
  poster: { fontFamily: L.semibold, fontSize: 38, lineHeight: 44, letterSpacing: -1.2 },
  /** Screen and section titles. */
  headline: { fontFamily: L.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.4 },
  /** Card names, titles inside a card. */
  title: { fontFamily: L.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  /** Reading text. */
  body: { fontFamily: L.regular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: L.medium, fontSize: 15, lineHeight: 22 },
  /** Buttons and chips. */
  action: { fontFamily: L.medium, fontSize: 15, lineHeight: 20, letterSpacing: -0.1 },
  /** Facts on cards: rating, distance, price. */
  data: { fontFamily: L.medium, fontSize: 14, lineHeight: 20 },
  /** Supporting lines, tile labels. */
  label: { fontFamily: L.regular, fontSize: 13, lineHeight: 18 },
  /** Smallest text: dates, map pin names. */
  caption: { fontFamily: L.regular, fontSize: 12, lineHeight: 16 },
  /** Words inside a badge pill (Verified, Sponsored, Available now). */
  badge: { fontFamily: L.medium, fontSize: 12, lineHeight: 16 },
  /**
   * The assistant is read by people who rarely use a phone, so its reading text,
   * buttons and typing field are a step bigger than the rest of the app.
   */
  bodyLarge: { fontFamily: L.regular, fontSize: 17, lineHeight: 24 },
  bodyLargeStrong: { fontFamily: L.medium, fontSize: 17, lineHeight: 24 },
  actionLarge: { fontFamily: L.medium, fontSize: 17, lineHeight: 24 },
  /** What the user types to the assistant. */
  input: { fontFamily: L.regular, fontSize: 20, lineHeight: 28 },
} as const satisfies Record<string, TypeStyle>;

const A = fonts.arabic;

/** The same roles for Arabic text: Beiruti titles, Readex Pro text, no letter-spacing. */
export const typeArabic = {
  display: { fontFamily: A.title, fontSize: 28, lineHeight: 40 },
  poster: { fontFamily: A.title, fontSize: 34, lineHeight: 48 },
  headline: { fontFamily: A.title, fontSize: 19, lineHeight: 28 },
  title: { fontFamily: A.titleMedium, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: A.body, fontSize: 15, lineHeight: 24 },
  bodyStrong: { fontFamily: A.bodyMedium, fontSize: 15, lineHeight: 24 },
  action: { fontFamily: A.bodyStrong, fontSize: 15, lineHeight: 22 },
  data: { fontFamily: A.bodyMedium, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: A.bodyMedium, fontSize: 13, lineHeight: 20 },
  caption: { fontFamily: A.body, fontSize: 12, lineHeight: 18 },
  badge: { fontFamily: A.bodyMedium, fontSize: 12, lineHeight: 18 },
  bodyLarge: { fontFamily: A.body, fontSize: 17, lineHeight: 26 },
  bodyLargeStrong: { fontFamily: A.bodyMedium, fontSize: 17, lineHeight: 26 },
  actionLarge: { fontFamily: A.bodyStrong, fontSize: 17, lineHeight: 24 },
  input: { fontFamily: A.body, fontSize: 20, lineHeight: 30 },
} as const satisfies Record<keyof typeof type, TypeStyle>;

export type TypeRole = keyof typeof type;

/** 4-point spacing scale. */
export const space = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radius = {
  /** Small tags, the Jarak AI mark. */
  sm: 10,
  /** Thumbnails, category icon squares, insets inside a card. */
  md: 14,
  /** Cards, banners, fact blocks. */
  lg: 20,
  /** The dark hero card on Home, and the top corners of a sheet. */
  sheet: 28,
  /** Buttons, fields, chips, segmented controls. */
  pill: 999,
} as const;

/** Fixed sizes. */
export const size = {
  /** Minimum touch target (Material: 48 dp). */
  touch: 48,
  /** Icon in an empty or error state, and the disc behind it. */
  stateIcon: 36,
  stateDisc: 88,
  /** The signal rings behind it. */
  stateRings: 200,

  /** Widest a centred message runs. */
  measure: 340,
  /** Primary buttons. */
  button: 52,
  /** The assistant's main actions (Send, WhatsApp, Call, the example chips): bigger for unsure hands. */
  buttonLarge: 56,
  /** The "Ask Haddak" entry on Home. */
  askEntry: 72,

  /** Least height of the assistant's typing field (about three lines). */
  askInput: 132,
  icon: 20,
  iconSmall: 16,
  iconLarge: 24,
  /** Icon on a category tile. */
  tileIcon: 28,
  /** Category tile minimum height. */
  tile: 96,
  /** A category group's rounded colour square on Home, and the white icon in it. */
  hueTile: 68,
  hueIcon: 28,
  /** Least height of a Home banner, and the square its line graphic is drawn in. */
  banner: 148,
  bannerArt: 112,
  /** The progress bar under the banners: a segment's width, and its height. */
  bannerDash: 22,
  bannerDashH: 3,
  /** Height of the Haddak wordmark in the Home top bar. */
  logo: 26,
  /** Jarak AI's floating button on Home: its height, the midnight disc in it, and the clear
   *  space kept under the page so the last link is never hidden behind it. */
  jarakButton: 60,
  jarakDisc: 40,
  jarakClearance: 92,
  /** The short gold line under a section heading. */
  goldRule: 20,
  goldRuleH: 3,
  /** The two-d brand mark: a small stamp on banners, and the watermark behind a banner's art. */
  brandStamp: 18,
  brandWatermark: 104,
  /** A category picture inside its tile (when the picture set is in assets/art). */
  tileArt: 64,
  /** The signal rings drawn on the dark hero card. */
  heroRings: 220,
  /** The small round black "open" button in a tile's corner. */
  arrowDisc: 28,
  /** The alice-blue or vanilla well behind a tile icon. */
  tileIconBox: 44,
  /** The white "you are here" disc in the location line. */
  pin: 28,
  /** The vanilla square with a sparkle that marks Jarak AI (Home entry, the assistant's bar). */
  jarakMark: 28,
  /** Thumbnail on a provider card. */
  thumb: 84,
  /** Visible height of a compact control: a segment, a filter chip (touch target is still 48 through hitSlop). */
  segment: 36,
  /** How much hitSlop a compact control needs above and below to reach 48 dp. */
  segmentSlop: 6,
  /** Height of a badge pill (Verified, Not verified, Featured). */
  badge: 24,
  /** Small round marks: the tick on a chosen tile, the disc in a map pin. */
  badgeDisc: 22,
  /** The round mark in the verification block on a profile. */
  trustDisc: 40,
  strokeHeavy: 3.5,
  hairline: 1,
  /** Border weights. */
  lineMid: 1.5,
  lineBold: 2,
  /** Stroke for line icons, and for the small check marks. */
  stroke: 1.75,
  strokeBold: 2.75,
  /** Gallery height as a share of its width. */
  galleryRatio: 0.72,
  /** The same, when the provider has no photos. */
  galleryRatioEmpty: 0.46,
  /** How far the profile sheet rises over the photo. */
  sheetOverlap: 28,
  /** Stars in a review. */
  star: 14,
  /** Map pins: the round mark inside the name label, normal and selected, and the pointer under it. */
  mapPinDisc: 18,
  mapPinDiscSelected: 22,
  mapPinTip: 10,
  /** Longest name a map pin shows before it is cut with an ellipsis. */
  mapPinChars: 18,
  /** A pin with no room for its name: the round mark alone, and the box around it that takes the tap. */
  mapDot: 22,
  mapDotBox: 32,
  /** The small switch inside the "Verified only" filter: its track and the round thumb. */
  switchTrackW: 36,
  switchTrackH: 22,
  switchThumb: 16,
  /** The "search position" dot on the map. */
  mapHere: 20,
  /** The least height the map may ever have. */
  mapMin: 280,
  /** Photo on the card docked over the map. */
  dockThumb: 64,
  /** A provider in the "Updates nearby" row: the ringed photo, and the width its name may take. */
  storyBubble: 68,
  storyBubbleSlot: 80,
  /** The ring that says "this provider posted an update", and the gap between it and the photo. */
  ringLine: 2.5,
  ringGap: 3,
  /** The small photo beside a name: the story viewer's header, the ringed photo on a profile. */
  avatar: 44,
  avatarLarge: 60,
  /** Progress segments at the top of the story viewer. */
  storyBar: 4,
  /** The white tile that carries an offer's discount figure. */
  offerFigure: 92,
  /** Widest the content column grows on tablets and web. */
  maxContent: 560,
  /** A star in the "rate this provider" picker (each sits in a 48 dp target). */
  starPick: 32,
  /** The QR code on the share sticker, and the white margin around it (the scanner's quiet zone). */
  qr: 196,
  qrQuietZone: 16,
  /** The printable poster: its height as a share of its width (A4 is 297 / 210), and
   *  the QR code's width as a share of the poster's width. */
  posterRatio: 1.414,
  posterQrShare: 0.46,
  /** The small QR code on a claim poster's owner strip (B37), as a share of the poster's width. */
  posterQrClaim: 0.24,
  /** The street capture sign photo preview: its height as a share of its width. */
  capturePhotoRatio: 0.56,
  /** The grab handle at the top of a bottom sheet. */
  sheetHandleW: 36,
  sheetHandleH: 4,
  /** The map in the business form where the owner drops their pin. */
  mapPicker: 240,
  /** A chosen photo in the business form, and the "Add photo" tile beside it. */
  photoTile: 96,
  /** An "HH:MM" field in the opening-hours editor. */
  timeField: 84,

  // Fresh redesign, results list, map and the shared parts (add new sizes here).
  /** A row on Saved: the photo (or the category's colour square) at its start. */
  savedThumb: 56,
  /** A group's colour square on All categories (white icon inside), and the small one on a filtered group's title. */
  groupSquare: 56,
  groupSquareSmall: 32,

  // Fresh redesign, provider profile, reviews and stories (add new sizes here).
  /** The ink header of a profile with no photos, as a share of its width; the rings drawn on it. */
  profileInkRatio: 0.62,
  profileRings: 320,
  /** The round initial beside a review. */
  reviewAvatar: 36,
  /** The line icon disc on a sheet's thank-you block. */
  thanksDisc: 64,

  // Fresh redesign, the assistant, sign-in, suggest and account screens (add new sizes here).
  /** The signal rings around the Jarak AI mark while the assistant is looking. */
  assistRings: 88,
  /** The small icon square at the start of a grouped settings row (Account, Following). */
  rowIcon: 36,

  // Fresh redesign, the business owner screens and forms (add new sizes here).
  /** The small rounded square with a line icon beside a section title in the business form and My business. */
  sectionIcon: 36,
  /** A see-through or white pill on the ink hero card of My business (48 dp to the finger through hitSlop). */
  heroPill: 40,
  /** The signal rings around the pin in the web stand-in of the pin map. */
  pinRings: 160,
} as const;

/**
 * The one elevation system. White cards lift off the tinted ground with two soft,
 * ink-tinted layers (a tight contact shadow and a wide ambient one); only the card
 * that floats over the map uses the deeper `float`. Used through the `boxShadow`
 * style, which React Native draws on Android, iOS and web alike.
 */
export const elevation = {
  card: '0px 1px 2px rgba(11, 16, 32, 0.05), 0px 6px 20px rgba(11, 16, 32, 0.05)',
  float: '0px 10px 28px rgba(11, 16, 32, 0.16)',
  /** The dark hero card on Home, sitting a little higher than the cards. */
  raised: '0px 12px 32px rgba(11, 16, 32, 0.22)',
  /** Jarak AI's floating button: a teal-tinted lift, so it reads as lit rather than as a grey card. */
  jarak: '0px 10px 28px rgba(29, 107, 112, 0.34), 0px 2px 6px rgba(15, 31, 43, 0.14)',
} as const;

/** Pressed controls shrink a touch: feedback you can see on every platform. */
export const press = {
  scale: 0.97,
  /** Category tiles and banners: the same subtle press. */
  scaleTile: 0.96,
} as const;

/** Durations in milliseconds. Motion only marks a state change. */
export const motion = {
  fast: 120,
  base: 200,
  /** Cards and tiles fading up into place when a list or Home first lands. */
  enter: 240,
  /** The gap between one card's entrance and the next (only the first few are staggered). */
  stagger: 40,
  /** How far an entering card travels up, in dp. */
  enterRise: 8,
  /** How long one Home banner stays before the strip slides to the next. */
  banner: 5000,
  /** One sweep of the signal ring on the hero card; it sweeps a few times, then rests. */
  signal: 2600,
  /** Jarak AI's button rising into place once, after Home's cards have landed. */
  jarakEnter: 320,
  jarakEnterDelay: 360,
  jarakRise: 24,
  /** The light sheen that crosses the Jarak button: one crossing, the rest between crossings,
   *  and how many crossings before it stays still (an invitation, not a blinking sign). */
  sheen: 1100,
  sheenRest: 3800,
  sheenCount: 3,
  skeleton: 900,
  /** How long one update stays up in the story viewer before the next one. */
  story: 6000,
  /** How long the small notice at the bottom stays. */
  notice: 2600,
} as const;

/** Opacity steps. */
export const opacity = {
  pressed: 0.72,
  disabled: 0.45,
  skeletonLow: 0.45,
} as const;
