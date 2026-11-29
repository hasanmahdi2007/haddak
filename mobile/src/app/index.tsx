import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Heart,
  LocateFixed,
  MapPin,
  Mic,
  Search,
  Store,
  Tag,
  UserRound,
  Users,
  WifiOff,
  X,
  Zap,
} from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  Platform,
  ScrollView,
  TextInput,
  type TextStyle,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Category } from '@/api';
import { DemoDataPill } from '@/components/AppNotices';
import { CategoryTile } from '@/components/CategoryTile';
import { FadeUp } from '@/components/FadeUp';
import { type Banner, HomeBanners } from '@/components/HomeBanners';
import { IconButton } from '@/components/IconButton';
import { JarakMark } from '@/components/JarakMark';
import { RadiusChips } from '@/components/RadiusChips';
import { SignalRings } from '@/components/SignalRings';
import { Skeleton } from '@/components/Skeleton';
import { StateView } from '@/components/StateView';
import { StoriesRow } from '@/components/StoriesRow';
import { TextLink } from '@/components/TextLink';
import { Txt, useTypeScale } from '@/components/Txt';
import { useI18n } from '@/i18n';
import { requireSignIn } from '@/lib/auth';
import { homeGroups, useCategories, type CategoryNode } from '@/lib/categories';
import { useFavourites } from '@/lib/favourites';
import { useLocation } from '@/lib/location';
import { isSearchableText } from '@/lib/normalize';
import { DEFAULT_RADIUS, type RadiusM } from '@/lib/radius';
import { VOICE_AVAILABLE } from '@/lib/useVoice';
import { elevation, hueAt, makeStyles, press, radius, size, space, type as typeScale, useTheme } from '@/theme';

/** Longest `q` the search endpoint takes (docs/API.md); the shortest is in isSearchableText. */
const NAME_MAX = 60;

// Web only: the field shows focus itself, so the browser's ring is turned off.
// ('none' is valid CSS but missing from React Native's types, hence the cast.)
const NO_FOCUS_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

// Four tiles to a row, app-icon style: the eight everyday groups fill two rows; "See all" opens the rest.
const GRID_COLUMNS = 4;

/** Split a list into rows of `n`. */
function toRows<T>(items: T[], n: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += n) rows.push(items.slice(i, i + n));
  return rows;
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, dark } = useTheme();
  const { s, f, row, rtl, end, mirror, textAlign, writingDirection, language, setLanguage, categoryName } = useI18n();
  const styles = useStyles();
  const font = useTypeScale().bodyLarge;
  const savedCount = useFavourites().list.length;
  const location = useLocation();
  const categories = useCategories();

  const [radiusM, setRadiusM] = useState<RadiusM>(DEFAULT_RADIUS);
  const [openParent, setOpenParent] = useState<CategoryNode | null>(null);
  // The Ask entry is two buttons when the phone can listen; the whole block greys while its text part is pressed.
  const [askPressed, setAskPressed] = useState(false);
  // The search bar: always on screen, the first thing under the question (UX rules, 2026-11-24).
  const [name, setName] = useState('');
  const [nameFocused, setNameFocused] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Android Back closes the second level before it leaves the app.
  useEffect(() => {
    if (!openParent) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenParent(null);
      return true;
    });
    return () => subscription.remove();
  }, [openParent]);

  const query = name.trim();

  // One tap on a category searches that category. The search bar's words are not carried
  // along: they search names, trades and areas on their own (see submitName).
  const search = (category?: Category) => {
    router.push({
      pathname: '/results',
      params: {
        radius: String(radiusM),
        ...(category ? { category_id: String(category.id) } : {}),
      },
    });
  };

  // The keyboard's search key and the round button. Too short: the field takes focus
  // instead of doing nothing, so the button never feels dead.
  const submitName = () => {
    // Only spaces, "ـــ" or punctuation: nothing to search for (the backend says 422).
    if (isSearchableText(query)) {
      router.push({ pathname: '/results', params: { radius: String(radiusM), q: query } });
    } else {
      inputRef.current?.focus();
    }
  };

  const openAllCategories = () =>
    router.push({ pathname: '/categories', params: { radius: String(radiusM) } });

  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const ForwardIcon = rtl ? ArrowLeft : ArrowRight;
  const LocationIcon = location.status === 'located' ? LocateFixed : MapPin;
  const locationText =
    location.status === 'locating'
      ? s.home.locating
      : location.status === 'located'
        ? s.home.located
        : s.home.fallback;

  // Each everyday group keeps one hue: its place on Home picks it (the order of `hues` keeps
  // neighbours apart), and a group's own categories take the group's hue.
  const hueIndexOf = (node: CategoryNode) =>
    categories.status === 'ready' ? Math.max(0, homeGroups(categories.tree).findIndex((g) => g.id === node.id)) : 0;

  // What the grid shows: the eight everyday groups (the rest lives on its own screen, behind
  // "See all", so Home stays calm with 143 categories), or one group ("All ..." first) and its children.
  type Tile = { key: string; icon: string; label: string; hueIndex: number; hasChildren: boolean; onPress: () => void };
  const tiles: Tile[] =
    categories.status !== 'ready'
      ? []
      : openParent
        ? [openParent, ...openParent.children].map((category) => ({
            key: String(category.id),
            icon: category.icon,
            label:
              category.id === openParent.id
                ? f(s.home.allIn, { name: categoryName(category) })
                : categoryName(category),
            hueIndex: hueIndexOf(openParent),
            hasChildren: false,
            onPress: () => search(category),
          }))
        : homeGroups(categories.tree).map((node) => ({
            key: String(node.id),
            icon: node.icon,
            label: categoryName(node),
            hueIndex: hueIndexOf(node),
            hasChildren: node.children.length > 0,
            onPress: () => (node.children.length > 0 ? setOpenParent(node) : search(node)),
          }));

  // The banner strip: each one opens a real search or screen (DESIGN.md, "Banners").
  const banners: Banner[] = [
    {
      key: 'available',
      title: s.home.banners.availableTitle,
      body: s.home.banners.availableBody,
      cta: s.home.banners.availableCta,
      icon: Zap,
      tone: 'ink',
      onPress: () => router.push({ pathname: '/results', params: { radius: String(radiusM), available_now: '1' } }),
    },
    {
      key: 'verified',
      title: s.home.banners.verifiedTitle,
      body: s.home.banners.verifiedBody,
      cta: s.home.banners.verifiedCta,
      icon: BadgeCheck,
      tone: 'signal',
      onPress: () => router.push({ pathname: '/results', params: { radius: String(radiusM), verified: '1' } }),
    },
    {
      key: 'prices',
      title: s.home.banners.pricesTitle,
      body: s.home.banners.pricesBody,
      cta: s.home.banners.pricesCta,
      icon: Tag,
      tone: 'signature',
      onPress: () => search(),
    },
    {
      key: 'business',
      title: s.home.banners.businessTitle,
      body: s.home.banners.businessBody,
      cta: s.home.banners.businessCta,
      icon: Store,
      tone: 'surface',
      onPress: () => {
        if (requireSignIn(() => router.push('/join'))) router.push('/join');
      },
    },
  ];

  const askText = (
    <View style={styles.askText}>
      <View style={[styles.askTitle, { flexDirection: row }]}>
        <JarakMark />
        <Txt role="title" color="onHero" numberOfLines={1} style={styles.askName}>
          {s.assist.name}
        </Txt>
      </View>
      <Txt role="label" color="onHeroMuted" numberOfLines={2}>
        {VOICE_AVAILABLE ? s.assist.hintVoice : s.assist.hint}
      </Txt>
    </View>
  );

  return (
    <View style={styles.screen}>
      <StatusBar style={dark ? 'light' : 'dark'} />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + space.xs, paddingBottom: insets.bottom + space.xxl }]}
      >
        <View style={[styles.column, styles.stack]}>
          {/* The top bar on the light ground: the wordmark with its signal dot, account, saved, language. */}
          <View style={[styles.brandRow, { flexDirection: row }]}>
            <View style={[styles.brandName, { flexDirection: row }]}>
              <View style={styles.brandDot} />
              <Txt role="headline" accessibilityRole="header">
                {s.appName}
              </Txt>
              {/* Only when the app runs on built-in fake data. */}
              <DemoDataPill />
            </View>
            <View style={[styles.brandActions, { flexDirection: row }]}>
              {/* Who you follow, their updates, and your account. */}
              <IconButton icon={UserRound} label={s.account.open} onPress={() => router.push('/following')} />
              {/* Saved providers; the small blue badge counts them. */}
              <View>
                <IconButton
                  icon={Heart}
                  label={savedCount > 0 ? f(s.saved.openCount, { n: savedCount }) : s.saved.open}
                  onPress={() => router.push('/saved')}
                />
                {savedCount > 0 ? (
                  <View
                    style={[styles.savedBadge, end(space.none)]}
                    pointerEvents="none"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    <Txt role="badge" color="onSignal" ltr>
                      {savedCount > 99 ? '99+' : savedCount}
                    </Txt>
                  </View>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.language.switchToLabel}
                onPress={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
                android_ripple={{ color: colors.surfaceTintStrong }}
                style={styles.languageTarget}
              >
                <View style={styles.language}>
                  <Txt role="label">{s.language.switchTo}</Txt>
                </View>
              </Pressable>
            </View>
          </View>

          {/* The dark hero card: where you are, the question, the search bar and Jarak AI,
              with Haddak's signal rings spreading from its top end corner. */}
          <FadeUp style={styles.hero}>
            <SignalRings pulse color={colors.heroLine} style={[styles.heroRings, end(-size.heroRings / 3)]} />

            {/* Where the search is centred: a small live dot and a quiet line. */}
            <View style={[styles.locationRow, { flexDirection: row }]} accessibilityLiveRegion="polite">
              {location.status === 'locating' ? (
                <ActivityIndicator size="small" color={colors.signalOnInk} />
              ) : (
                <LocationIcon color={colors.signalOnInk} size={size.iconSmall} strokeWidth={size.lineBold} />
              )}
              <Txt role="label" color="onHeroMuted" style={styles.locationText}>
                {locationText}
              </Txt>
              {location.status === 'fallback' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint={s.home.fallbackHint}
                  onPress={location.retry}
                  hitSlop={{ top: space.sm, bottom: space.sm, left: space.xs, right: space.xs }}
                  style={({ pressed }) => [styles.heroChip, pressed ? styles.heroChipPressed : null]}
                >
                  <Txt role="label" color="onHero">
                    {s.home.useMyLocation}
                  </Txt>
                </Pressable>
              ) : null}
            </View>

            <Txt role="display" color="onHero" accessibilityRole="header" style={styles.question}>
              {s.home.question}
            </Txt>

            {/* Search first: one white pill that finds names, trades, shops and areas. */}
            <View style={[mirror(styles.field), { flexDirection: row }, nameFocused ? styles.fieldFocused : null]}>
              <View style={styles.fieldIcon} pointerEvents="none">
                <Search color={colors.textMuted} size={size.icon} strokeWidth={size.lineBold} />
              </View>
              <TextInput
                ref={inputRef}
                value={name}
                onChangeText={setName}
                onSubmitEditing={submitName}
                onFocus={() => setNameFocused(true)}
                onBlur={() => setNameFocused(false)}
                placeholder={s.home.searchPlaceholder}
                placeholderTextColor={colors.textSubtle}
                accessibilityLabel={s.home.searchLabel}
                accessibilityHint={s.home.searchHint}
                returnKeyType="search"
                enterKeyHint="search"
                autoCorrect={false}
                autoCapitalize="none"
                maxLength={NAME_MAX}
                selectionColor={colors.accentStrong}
                numberOfLines={1}
                style={[styles.fieldInput, font, NO_FOCUS_RING, { textAlign, writingDirection }]}
              />
              {name.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={s.home.clearSearch}
                  onPress={() => {
                    setName('');
                    inputRef.current?.focus();
                  }}
                  hitSlop={{ top: space.xs, bottom: space.xs }}
                  style={styles.fieldClear}
                >
                  <X color={colors.textMuted} size={size.icon} strokeWidth={size.stroke} />
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.home.search}
                accessibilityHint={s.home.searchHint}
                onPress={submitName}
                hitSlop={space.xxs}
                android_ripple={{ color: colors.signalPressed, borderless: true }}
                style={({ pressed }) => [styles.fieldGo, pressed ? styles.fieldGoPressed : null]}
              >
                <ForwardIcon color={colors.onSignal} size={size.icon} strokeWidth={size.lineBold} />
              </Pressable>
            </View>

            {/* The assistant, right under the search bar: a raised row inside the card. */}
            {VOICE_AVAILABLE ? (
              <View style={[styles.ask, { flexDirection: row }, askPressed ? styles.askPressed : null]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={s.assist.name}
                  accessibilityHint={s.assist.openHint}
                  onPress={() => router.push('/assist')}
                  onPressIn={() => setAskPressed(true)}
                  onPressOut={() => setAskPressed(false)}
                  style={styles.askOpen}
                >
                  {askText}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={s.assist.speak}
                  accessibilityHint={s.assist.speakOpenHint}
                  onPress={() => router.push({ pathname: '/assist', params: { listen: '1' } })}
                  style={({ pressed }) => [styles.askGo, pressed ? styles.askGoPressed : null]}
                >
                  <Mic color={colors.text} size={size.icon} strokeWidth={size.lineBold} />
                </Pressable>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.assist.name}
                accessibilityHint={s.assist.openHint}
                onPress={() => router.push('/assist')}
                style={({ pressed }) => [styles.ask, { flexDirection: row }, pressed ? styles.askPressed : null]}
              >
                <View style={styles.askOpen}>{askText}</View>
                <View style={styles.askGo}>
                  <ForwardIcon color={colors.text} size={size.icon} strokeWidth={size.lineBold} />
                </View>
              </Pressable>
            )}
          </FadeUp>

          {/* Distance: one compact row. It applies to whatever is tapped below. */}
          <View style={[styles.radiusRow, { flexDirection: row }]}>
            <Txt role="label" color="textMuted">
              {s.radius.label}
            </Txt>
            <RadiusChips value={radiusM} onChange={setRadiusM} style={styles.radiusChips} />
          </View>

          {openParent ? null : <HomeBanners banners={banners} />}

          {/* Updates from providers inside the chosen distance. Not there when nobody posted. */}
          {openParent ? null : (
            <StoriesRow
              coords={location.coords}
              radiusM={radiusM}
              ready={location.status !== 'locating'}
              onOpen={(provider) =>
                router.push({ pathname: '/stories/[providerId]', params: { providerId: provider.id } })
              }
            />
          )}

          {openParent ? (
            <View style={[styles.levelHeader, { flexDirection: row }]}>
              <IconButton icon={BackIcon} label={s.home.allCategories} onPress={() => setOpenParent(null)} />
              <Txt role="headline" accessibilityRole="header" style={styles.levelTitle}>
                {categoryName(openParent)}
              </Txt>
            </View>
          ) : (
            <View style={[styles.sectionRow, { flexDirection: row }]}>
              <Txt role="headline" accessibilityRole="header" style={styles.sectionTitle}>
                {s.home.categories}
              </Txt>
              {categories.status === 'ready' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={openAllCategories}
                  hitSlop={{ top: space.md, bottom: space.md, left: space.sm, right: space.sm }}
                  style={[styles.seeAll, { flexDirection: row }]}
                >
                  <Txt role="action" color="signal">
                    {s.home.seeAll}
                  </Txt>
                  <ForwardIcon color={colors.signal} size={size.iconSmall} strokeWidth={size.lineBold} />
                </Pressable>
              ) : null}
            </View>
          )}

          {categories.status === 'loading' ? (
            <View style={styles.grid} accessible accessibilityLabel={s.results.loading}>
              {[0, 1].map((r) => (
                <View key={r} style={[styles.gridRow, { flexDirection: row }]}>
                  {[0, 1, 2, 3].map((c) => (
                    <View key={c} style={styles.cell}>
                      <Skeleton width={size.hueTile} height={size.hueTile} round={radius.md + space.xxs} />
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null}

          {categories.status === 'error' ? (
            <StateView
              alert
              icon={WifiOff}
              title={s.home.categoriesError}
              body={s.home.categoriesErrorBody}
              actionLabel={s.common.tryAgain}
              onAction={categories.reload}
              actionVariant="outline"
            />
          ) : null}

          {categories.status === 'ready' ? (
            <View style={styles.grid}>
              {/* Four to a row, app-icon style; the level is in the key, so tiles land again when a group opens. */}
              {toRows(tiles, GRID_COLUMNS).map((cells, r) => (
                <View key={`${openParent?.id ?? 'home'}-${r}`} style={[styles.gridRow, { flexDirection: row }]}>
                  {cells.map((tile, c) => (
                    <FadeUp key={tile.key} index={r * GRID_COLUMNS + c} style={styles.cell}>
                      <CategoryTile
                        icon={tile.icon}
                        label={tile.label}
                        hue={hueAt(tile.hueIndex)}
                        hasChildren={tile.hasChildren}
                        onPress={tile.onPress}
                      />
                    </FadeUp>
                  ))}
                  {/* Keep a short last row's tiles the same width as the rest. */}
                  {Array.from({ length: GRID_COLUMNS - cells.length }, (_, i) => (
                    <View key={`gap-${i}`} style={styles.cell} />
                  ))}
                </View>
              ))}

              {/* No category in mind: everyone around, best rated first. */}
              {!openParent ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={s.home.searchAll}
                  onPress={() => search()}
                  android_ripple={{ color: colors.surfaceTintStrong }}
                  style={({ pressed }) => [styles.everyone, { flexDirection: row }, pressed ? styles.everyonePressed : null]}
                >
                  <View style={styles.everyoneIcon}>
                    <Users color={colors.onPrimary} size={size.icon} strokeWidth={size.lineBold} />
                  </View>
                  <View style={styles.everyoneText}>
                    <Txt role="title">{s.home.everyone}</Txt>
                    <Txt role="label" color="textMuted">
                      {s.home.everyoneHint}
                    </Txt>
                  </View>
                  <ForwardIcon color={colors.text} size={size.icon} strokeWidth={size.lineBold} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* A quiet way to tell Haddak about someone who is not listed yet. */}
          {categories.status === 'ready' ? (
            <TextLink label={s.home.suggest} onPress={() => router.push('/suggest')} />
          ) : null}
          {/* For owners: list their own business. It needs an account, so signing in comes first. */}
          <TextLink
            label={s.join.homeLink}
            onPress={() => {
              if (requireSignIn(() => router.push('/join'))) router.push('/join');
            }}
            style={styles.lastLink}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: {
    flex: 1,
    backgroundColor: c.background,
  },
  // Keeps content at a readable width on tablets and web.
  column: {
    width: '100%',
    maxWidth: size.maxContent,
    alignSelf: 'center',
  },
  scroll: {
    paddingHorizontal: space.lg,
  },
  stack: {
    gap: space.lg,
  },
  brandRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: size.touch,
  },
  brandName: {
    alignItems: 'center',
    gap: space.sm,
    flexShrink: 1,
  },
  // The wordmark's mark: a small electric-blue dot, the centre of the signal rings.
  brandDot: {
    width: space.md,
    height: space.md,
    borderRadius: radius.pill,
    backgroundColor: c.signal,
    borderWidth: size.lineMid + size.hairline,
    borderColor: c.primarySoft,
  },
  brandActions: {
    alignItems: 'center',
    gap: space.xxs,
  },
  // Count on the heart: a small blue pill at its top end corner, ringed in the ground colour.
  savedBadge: {
    position: 'absolute',
    top: space.none,
    minWidth: space.xl + space.xxs,
    height: space.xl + space.xxs,
    paddingHorizontal: space.xs,
    borderRadius: radius.pill,
    backgroundColor: c.signal,
    borderWidth: size.lineBold,
    borderColor: c.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  languageTarget: {
    minHeight: size.touch,
    justifyContent: 'center',
  },
  // An outlined pill, like every unselected chip.
  language: {
    borderWidth: size.hairline,
    borderColor: c.border,
    backgroundColor: c.surface,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  // The dark ink card that leads Home (Revolut's account card, in Haddak's words).
  hero: {
    backgroundColor: c.hero,
    borderRadius: radius.sheet,
    padding: space.xl,
    gap: space.md,
    overflow: 'hidden',
    boxShadow: elevation.raised,
  },
  heroRings: {
    position: 'absolute',
    top: -size.heroRings / 3,
  },
  locationRow: {
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: space.sm,
    rowGap: space.xs,
  },
  locationText: {
    flexShrink: 1,
  },
  heroChip: {
    minHeight: size.badge + space.sm,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: c.heroControl,
  },
  heroChipPressed: {
    backgroundColor: c.heroControlPressed,
  },
  question: {
    marginBottom: space.xs,
  },
  // The search bar: a white pill on the ink card, the round electric-blue go button at its end.
  field: {
    alignItems: 'center',
    minHeight: size.buttonLarge,
    backgroundColor: c.surface,
    borderRadius: radius.pill,
    borderWidth: size.lineBold,
    borderColor: c.surface,
    paddingStart: space.md,
    paddingEnd: space.xs,
  },
  // The edge turns blue on focus.
  fieldFocused: {
    borderColor: c.signal,
  },
  fieldIcon: {
    width: size.icon + space.xs,
    alignItems: 'center',
  },
  fieldInput: {
    ...typeScale.bodyLarge,
    flex: 1,
    minWidth: 0,
    minHeight: size.touch,
    color: c.text,
    paddingHorizontal: space.sm,
    paddingVertical: space.none,
  },
  fieldClear: {
    width: size.touch - space.xs,
    height: size.touch - space.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The round blue go button: 44 dp to the eye, 48 with its hitSlop.
  fieldGo: {
    width: size.touch - space.xs,
    height: size.touch - space.xs,
    borderRadius: radius.pill,
    backgroundColor: c.signal,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fieldGoPressed: {
    backgroundColor: c.signalPressed,
  },
  // Jarak AI: a slightly lighter block inside the card, the white round button at its end.
  ask: {
    alignItems: 'center',
    gap: space.md,
    minHeight: size.askEntry,
    backgroundColor: c.heroRaised,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingStart: space.lg,
    paddingEnd: space.md,
  },
  askPressed: {
    backgroundColor: c.heroControlPressed,
    transform: [{ scale: press.scale }],
  },
  askOpen: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  askText: {
    gap: space.xs,
  },
  askTitle: {
    alignItems: 'center',
    gap: space.sm,
  },
  askName: {
    flexShrink: 1,
  },
  askGo: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askGoPressed: {
    backgroundColor: c.surfaceTintStrong,
  },
  radiusRow: {
    alignItems: 'center',
    gap: space.md,
  },
  radiusChips: {
    flex: 1,
  },
  sectionRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.sm,
  },
  sectionTitle: {
    flexShrink: 1,
  },
  seeAll: {
    alignItems: 'center',
    gap: space.xs,
    minHeight: size.touch,
  },
  levelHeader: {
    alignItems: 'center',
    gap: space.xs,
    marginTop: space.sm,
    // The back button has its own air around the arrow; this lines the arrow up with the page edge.
    marginHorizontal: -space.md,
  },
  levelTitle: {
    flex: 1,
  },
  grid: {
    gap: space.lg,
  },
  gridRow: {
    gap: space.sm,
  },
  cell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  // "Everyone nearby": a white row card with an ink icon square and an arrow.
  everyone: {
    alignItems: 'center',
    gap: space.md,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    overflow: 'hidden',
    boxShadow: elevation.card,
  },
  everyonePressed: {
    backgroundColor: c.surfaceInset,
    transform: [{ scale: press.scale }],
  },
  everyoneIcon: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.md,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  everyoneText: {
    flex: 1,
    minWidth: 0,
  },
  lastLink: {
    marginTop: -space.md,
  },
}));
