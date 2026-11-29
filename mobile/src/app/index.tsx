import { useFocusEffect, useRouter } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { ArrowLeft, ArrowRight, Heart, LocateFixed, MapPin, Mic, Search, UserRound, WifiOff, X } from 'lucide-react-native';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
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
import { Illustration, tintAt } from '@/components/Illustration';
import { RadiusChips } from '@/components/RadiusChips';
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
import { elevation, makeStyles, press, radius, size, space, type as typeScale, useTheme } from '@/theme';

/** Longest `q` the search endpoint takes (docs/API.md); the shortest is in isSearchableText. */
const NAME_MAX = 60;

// Web only: the field shows focus itself, so the browser's ring is turned off.
// ('none' is valid CSS but missing from React Native's types, hence the cast.)
const NO_FOCUS_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

// Three tiles to a row, delivery-app style: eight everyday groups and "All categories" fill a 3 x 3 grid.
const GRID_COLUMNS = 3;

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
  // White status-bar icons over the blue header while Home is on screen; the other
  // screens are light, so they get dark icons back when Home loses focus.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle(dark ? 'light' : 'dark');
    }, [dark]),
  );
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

  // What the grid shows: a few everyday groups and "All categories" (the rest lives on its
  // own screen, so Home stays calm with 143 categories), or one parent ("All ..." first) and its children.
  type Tile = { key: string; icon: string; label: string; hasChildren: boolean; onPress: () => void };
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
            hasChildren: false,
            onPress: () => search(category),
          }))
        : [
            ...homeGroups(categories.tree).map((node) => ({
              key: String(node.id),
              icon: node.icon,
              label: categoryName(node),
              hasChildren: node.children.length > 0,
              onPress: () => (node.children.length > 0 ? setOpenParent(node) : search(node)),
            })),
            // Last, on its own row at full width: the way to everything else.
            {
              key: 'all',
              icon: 'all-categories',
              label: s.home.allCategories,
              hasChildren: true,
              onPress: openAllCategories,
            },
          ];

  // The banner strip: each one opens a real search or screen (DESIGN.md, "Banners").
  const banners: Banner[] = [
    {
      key: 'available',
      title: s.home.banners.availableTitle,
      body: s.home.banners.availableBody,
      cta: s.home.banners.availableCta,
      picture: 'alarmClock',
      tint: 'tintSun',
      onPress: () => router.push({ pathname: '/results', params: { radius: String(radiusM), available_now: '1' } }),
    },
    {
      key: 'verified',
      title: s.home.banners.verifiedTitle,
      body: s.home.banners.verifiedBody,
      cta: s.home.banners.verifiedCta,
      picture: 'shield',
      tint: 'tintBlue',
      onPress: () => router.push({ pathname: '/results', params: { radius: String(radiusM), verified: '1' } }),
    },
    {
      key: 'prices',
      title: s.home.banners.pricesTitle,
      body: s.home.banners.pricesBody,
      cta: s.home.banners.pricesCta,
      picture: 'moneyBag',
      tint: 'tintPeach',
      onPress: () => search(),
    },
    {
      key: 'business',
      title: s.home.banners.businessTitle,
      body: s.home.banners.businessBody,
      cta: s.home.banners.businessCta,
      picture: 'shop',
      tint: 'tintRose',
      onPress: () => {
        if (requireSignIn(() => router.push('/join'))) router.push('/join');
      },
    },
  ];

  const askText = (
    <View style={styles.askText}>
      <Txt role="headline" color="onSignature" numberOfLines={1} style={styles.askName}>
        {s.assist.name}
      </Txt>
      <Txt role="label" color="onSignature" numberOfLines={2}>
        {VOICE_AVAILABLE ? s.assist.hintVoice : s.assist.hint}
      </Txt>
    </View>
  );

  return (
    <View style={styles.screen}>
      {/* The blue strip that stays behind the status bar while Home scrolls. */}
      <View style={[styles.statusStrip, { height: insets.top }]} />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
      >
        {/* The blue header: brand, account, saved, language; the question; the search bar; where the search is centred. */}
        <View style={styles.header}>
          <View style={[styles.column, styles.headerInner]}>
            <View style={[styles.brandRow, { flexDirection: row }]}>
              <View style={[styles.brandName, { flexDirection: row }]}>
                <Txt role="headline" color="onHero" accessibilityRole="header">
                  {s.appName}
                </Txt>
                {/* Only when the app runs on built-in fake data. */}
                <DemoDataPill />
              </View>
              <View style={[styles.brandActions, { flexDirection: row }]}>
                {/* Who you follow, their updates, and your account. */}
                <IconButton
                  icon={UserRound}
                  label={s.account.open}
                  color={colors.onHero}
                  onPress={() => router.push('/following')}
                  style={styles.headerButton}
                />
                {/* Saved providers; the small yellow badge counts them. */}
                <View>
                  <IconButton
                    icon={Heart}
                    label={savedCount > 0 ? f(s.saved.openCount, { n: savedCount }) : s.saved.open}
                    color={colors.onHero}
                    onPress={() => router.push('/saved')}
                    style={styles.headerButton}
                  />
                  {savedCount > 0 ? (
                    <View
                      style={[styles.savedBadge, end(space.none)]}
                      pointerEvents="none"
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    >
                      <Txt role="badge" color="onSignature" ltr>
                        {savedCount > 99 ? '99+' : savedCount}
                      </Txt>
                    </View>
                  ) : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={s.language.switchToLabel}
                  onPress={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
                  style={styles.languageTarget}
                >
                  {({ pressed }) => (
                    <View style={[styles.language, pressed ? styles.languagePressed : null]}>
                      <Txt role="label" color="onHero">
                        {s.language.switchTo}
                      </Txt>
                    </View>
                  )}
                </Pressable>
              </View>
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
                android_ripple={{ color: colors.primaryPressed, borderless: true }}
                style={({ pressed }) => [styles.fieldGo, pressed ? styles.goPressed : null]}
              >
                <ForwardIcon color={colors.onPrimary} size={size.icon} strokeWidth={size.lineBold} />
              </Pressable>
            </View>

            {/* Where the search is centred: a quiet line in pale blue. */}
            <View style={[styles.locationRow, { flexDirection: row }]} accessibilityLiveRegion="polite">
              {location.status === 'locating' ? (
                <ActivityIndicator size="small" color={colors.onHero} />
              ) : (
                <LocationIcon color={colors.onHero} size={size.iconSmall} strokeWidth={size.lineBold} />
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
          </View>
        </View>

        <View style={[styles.column, styles.body]}>
          {/* Ask Jarak AI: a sun-yellow card that overlaps the header's edge, with the sparkles
              picture and the round blue button (a microphone when the phone can listen). */}
          {VOICE_AVAILABLE ? (
            <View style={[styles.ask, { flexDirection: row }, askPressed ? styles.askPressed : null]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.assist.name}
                accessibilityHint={s.assist.openHint}
                onPress={() => router.push('/assist')}
                onPressIn={() => setAskPressed(true)}
                onPressOut={() => setAskPressed(false)}
                style={[styles.askOpen, { flexDirection: row }]}
              >
                <Illustration name="sparkles" size={size.askPicture} />
                {askText}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.assist.speak}
                accessibilityHint={s.assist.speakOpenHint}
                onPress={() => router.push({ pathname: '/assist', params: { listen: '1' } })}
                android_ripple={{ color: colors.primaryPressed, borderless: true }}
                style={({ pressed }) => [styles.askGo, pressed ? styles.goPressed : null]}
              >
                <Mic color={colors.onPrimary} size={size.iconLarge} strokeWidth={size.lineBold} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.assist.name}
              accessibilityHint={s.assist.openHint}
              onPress={() => router.push('/assist')}
              android_ripple={{ color: colors.signaturePressed }}
              style={({ pressed }) => [styles.ask, { flexDirection: row }, pressed ? styles.askPressed : null]}
            >
              <Illustration name="sparkles" size={size.askPicture} />
              {askText}
              <View style={styles.askGo}>
                <ForwardIcon color={colors.onPrimary} size={size.iconLarge} strokeWidth={size.lineBold} />
              </View>
            </Pressable>
          )}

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
            <Txt role="headline" accessibilityRole="header" style={styles.sectionTitle}>
              {s.home.categories}
            </Txt>
          )}

          {categories.status === 'loading' ? (
            <View style={styles.grid} accessible accessibilityLabel={s.results.loading}>
              {[0, 1, 2].map((r) => (
                <View key={r} style={[styles.gridRow, { flexDirection: row }]}>
                  {[0, 1, 2].map((c) => (
                    <Skeleton key={c} height={size.tile} round={radius.lg} style={styles.skeletonTile} />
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
              {/* Three to a row; the tints step along so neighbours never match. `key` on the
                  grid changes with the level, so the tiles land again when a group opens. */}
              {toRows(tiles, GRID_COLUMNS).map((cells, r) => (
                <View key={`${openParent?.id ?? 'home'}-${r}`} style={[styles.gridRow, { flexDirection: row }]}>
                  {cells.map((tile, c) => (
                    <FadeUp key={tile.key} index={r * GRID_COLUMNS + c} style={styles.cell}>
                      <CategoryTile
                        icon={tile.icon}
                        label={tile.label}
                        tint={tintAt(r + c)}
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
                  <View style={styles.everyonePicture}>
                    <Illustration name="pin" size={size.tileIconBox} />
                  </View>
                  <View style={styles.everyoneText}>
                    <Txt role="title">{s.home.everyone}</Txt>
                    <Txt role="label" color="textMuted">
                      {s.home.everyoneHint}
                    </Txt>
                  </View>
                  <View style={styles.everyoneGo}>
                    <ForwardIcon color={colors.onPrimary} size={size.icon} strokeWidth={size.lineBold} />
                  </View>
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
  // The blue behind the status bar, fixed, so the phone's white icons stay readable while Home scrolls.
  statusStrip: {
    backgroundColor: c.hero,
  },
  // The full-width blue header with rounded bottom corners. Its bottom padding leaves room
  // for the yellow Ask card, which overlaps the edge.
  header: {
    backgroundColor: c.hero,
    borderBottomLeftRadius: radius.sheet,
    borderBottomRightRadius: radius.sheet,
    paddingHorizontal: space.lg,
    paddingBottom: space.xxxl + size.askOverlap,
  },
  headerInner: {
    gap: space.md,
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
  brandActions: {
    alignItems: 'center',
    gap: space.xxs,
  },
  headerButton: {
    backgroundColor: c.heroControl,
  },
  // Count on the heart: a small yellow pill at its top end corner, ringed in blue.
  savedBadge: {
    position: 'absolute',
    top: -space.xxs,
    minWidth: space.xl + space.xxs,
    height: space.xl + space.xxs,
    paddingHorizontal: space.xs,
    borderRadius: radius.pill,
    backgroundColor: c.signature,
    borderWidth: size.lineBold,
    borderColor: c.hero,
    alignItems: 'center',
    justifyContent: 'center',
  },
  languageTarget: {
    minHeight: size.touch,
    justifyContent: 'center',
  },
  // A see-through white pill on the blue.
  language: {
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    backgroundColor: c.heroControl,
  },
  languagePressed: {
    backgroundColor: c.heroControlPressed,
  },
  question: {
    marginTop: space.sm,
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
  body: {
    paddingHorizontal: space.lg,
    gap: space.lg,
  },
  // "Ask Jarak AI": a sun-yellow card lifted over the header's lower edge.
  ask: {
    alignItems: 'center',
    gap: space.md,
    minHeight: size.askEntry + space.lg,
    marginTop: -size.askOverlap,
    backgroundColor: c.signature,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingStart: space.md,
    paddingEnd: space.md,
    overflow: 'hidden',
    boxShadow: elevation.card,
  },
  askPressed: {
    backgroundColor: c.signaturePressed,
    transform: [{ scale: press.scale }],
  },
  // Split entry: the picture and words open the assistant to type.
  askOpen: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: space.md,
  },
  askText: {
    flex: 1,
    minWidth: 0,
    gap: space.xxs,
  },
  askName: {
    flexShrink: 1,
  },
  // The round blue button with a white arrow (or microphone).
  askGo: {
    width: size.buttonLarge,
    height: size.buttonLarge,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  goPressed: {
    backgroundColor: c.primaryPressed,
  },
  // The search bar: a tall white pill lifting off the blue, the round blue go button at its end.
  field: {
    alignItems: 'center',
    minHeight: size.buttonLarge + space.xs,
    backgroundColor: c.surface,
    borderRadius: radius.pill,
    borderWidth: size.lineBold,
    borderColor: c.surface,
    paddingStart: space.md,
    paddingEnd: space.xs,
    boxShadow: elevation.raised,
  },
  // The edge turns yellow on focus: seen clearly against the blue.
  fieldFocused: {
    borderColor: c.signature,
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
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  radiusRow: {
    alignItems: 'center',
    gap: space.md,
  },
  radiusChips: {
    flex: 1,
  },
  // More air above a section title than below it.
  sectionTitle: {
    marginTop: space.sm,
    marginBottom: -space.xs,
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
    gap: space.md,
  },
  cell: {
    flex: 1,
    minWidth: 0,
  },
  skeletonTile: {
    flex: 1,
  },
  // "Everyone nearby": a wide white card with the pin picture and a round blue arrow.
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
  everyonePicture: {
    width: size.tileIconBox + space.md,
    height: size.tileIconBox + space.md,
    borderRadius: radius.md,
    backgroundColor: c.tintRose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  everyoneText: {
    flex: 1,
    minWidth: 0,
  },
  everyoneGo: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
