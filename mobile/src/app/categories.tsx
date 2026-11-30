import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Search,
  SearchX,
  WifiOff,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, TextInput, type TextStyle, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Category } from '@/api';
import { CategoryIcon, groupHueIndexes } from '@/components/CategoryIcon';
import { FadeUp } from '@/components/FadeUp';
import { IconButton } from '@/components/IconButton';
import { Skeleton } from '@/components/Skeleton';
import { StateView } from '@/components/StateView';
import { Txt, useTypeScale } from '@/components/Txt';
import { useI18n } from '@/i18n';
import { categoryArt } from '@/lib/art.generated';
import {
  NAME_SIMILARITY,
  SIMILARITY_MIN_LENGTH,
  nameTrigrams,
  searchWords,
  useCategories,
  type CategoryNode,
} from '@/lib/categories';
import { isSearchableText, normalizeText, similarity, trigrams } from '@/lib/normalize';
import { parseRadius } from '@/lib/radius';
import { usePressScale } from '@/lib/usePressScale';
import { elevation, hueAt, makeStyles, opacity, press, radius, size, space, type as typeScale, useTheme } from '@/theme';

/** Longest `q` the search endpoint takes (docs/API.md); the shortest is in isSearchableText. */
const Q_MAX = 60;

// Web only: the field shows focus itself, so the browser's ring is turned off.
const NO_FOCUS_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

// The press shrink runs on the card itself, so the grid never moves.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** One group as the filter sees it: the group, and which of its children to show. */
interface FilteredGroup {
  group: CategoryNode;
  /** The group's own name or alias matched: every child is shown. */
  groupMatched: boolean;
  children: Category[];
}

interface GroupCardProps {
  group: CategoryNode;
  hue: string;
  open: boolean;
  onPress: () => void;
}

/**
 * A group in the two-column grid: a white card with the group's colour square (white
 * icon, as on Home) and the open / close chevron on top, the name and how many kinds
 * below. Open is the chosen state: an ink edge around the card. Pressed, it springs
 * down a touch.
 */
function GroupCard({ group, hue, open, onPress }: GroupCardProps) {
  const { colors } = useTheme();
  const { s, row, plural, categoryName } = useI18n();
  const styles = useStyles();
  const pressScale = usePressScale(press.scaleTile);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={`${categoryName(group)}, ${plural(s.categories.kinds, group.children.length)}`}
      accessibilityHint={open ? s.categories.closeGroup : s.categories.openGroup}
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      onPressIn={pressScale.onPressIn}
      onPressOut={pressScale.onPressOut}
      android_ripple={{ color: colors.surfaceTint }}
      style={[styles.group, open ? styles.groupOpen : null, { transform: [{ scale: pressScale.scale }] }]}
    >
      <View style={[styles.groupTop, { flexDirection: row }]}>
        {/* The group's picture on a pale wash of its colour, or its line icon on the solid colour. */}
        <View style={[styles.square, { backgroundColor: categoryArt[group.slug] ? `${hue}24` : hue }]}>
          {categoryArt[group.slug] ? (
            <Image source={categoryArt[group.slug]} contentFit="contain" style={styles.squareArt} accessible={false} />
          ) : (
            <CategoryIcon icon={group.icon} color={colors.onPrimary} size={size.iconLarge} />
          )}
        </View>
        <Chevron color={open ? colors.text : colors.textSubtle} size={size.icon} strokeWidth={size.lineBold} />
      </View>
      <View>
        <Txt role="action" numberOfLines={2}>
          {categoryName(group)}
        </Txt>
        <Txt role="caption" color="textMuted" numberOfLines={1}>
          {plural(s.categories.kinds, group.children.length)}
        </Txt>
      </View>
    </AnimatedPressable>
  );
}

/**
 * "All categories": every group and its children (143 categories in about 23
 * groups, docs/SCHEMA.md). Calm by default: groups only, two to a row; tapping one
 * opens its children under it. The filter at the top narrows everything on the
 * phone, instantly, by English and Arabic names and aliases. Whatever is typed can
 * also be searched everywhere (names, shops and areas), so a filter never ends in
 * a dead end.
 */
export default function CategoriesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { s, f, row, rtl, mirror, alignStart, categoryName, textAlign, writingDirection } = useI18n();
  const styles = useStyles();
  const font = useTypeScale().bodyLarge;
  const params = useLocalSearchParams<{ radius?: string }>();
  const radiusM = parseRadius(params.radius);
  const categories = useCategories();

  const [filter, setFilter] = useState('');
  const [focused, setFocused] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);

  const typed = filter.trim();
  const needle = normalizeText(typed);

  // Normalized words (names and aliases) and the names' three-letter pieces for every
  // category, worked out once per list (not per keystroke).
  const words = useMemo(() => {
    const map = new Map<number, { words: string[]; names: Set<string>[] }>();
    for (const category of categories.tree.flatMap((group) => [group, ...group.children])) {
      map.set(category.id, { words: searchWords(category), names: nameTrigrams(category) });
    }
    return map;
  }, [categories.tree]);

  const filtered = useMemo<FilteredGroup[]>(() => {
    if (!needle) return [];
    // The same rule as the server's search: a name or alias contains the typed text,
    // or (from three letters on) a name is close enough to it to be a typo ("plumbr").
    const pieces = needle.length >= SIMILARITY_MIN_LENGTH ? trigrams(needle) : null;
    const hit = (category: Category) => {
      const entry = words.get(category.id);
      if (!entry) return false;
      if (entry.words.some((word) => word.includes(needle))) return true;
      return pieces !== null && entry.names.some((name) => similarity(name, pieces) >= NAME_SIMILARITY);
    };
    return categories.tree
      .map((group) => {
        const groupMatched = hit(group);
        return { group, groupMatched, children: groupMatched ? group.children : group.children.filter(hit) };
      })
      .filter((entry) => entry.groupMatched || entry.children.length > 0);
  }, [needle, words, categories.tree]);

  const totalCount = categories.tree.reduce((sum, group) => sum + 1 + group.children.length, 0);
  // Each group keeps the colour it has on Home; the rest take the next hues (CategoryIcon.tsx).
  const hueIndexes = groupHueIndexes(categories.tree);
  const hueOf = (group: CategoryNode) => hueAt(hueIndexes.get(group.id) ?? 0);

  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const GoIcon = rtl ? ArrowUpLeft : ArrowUpRight;
  const ForwardIcon = rtl ? ArrowLeft : ArrowRight;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const openCategory = (category: Category) =>
    router.push({ pathname: '/results', params: { radius: String(radiusM), category_id: String(category.id) } });
  const searchEverywhere = () =>
    router.push({ pathname: '/results', params: { radius: String(radiusM), q: typed.slice(0, Q_MAX) } });

  /** A child category as a pill: white with a light edge, its icon in the group's colour, its name. One tap searches it. */
  const childPill = (category: Category, hue: string) => (
    <Pressable
      key={category.id}
      accessibilityRole="button"
      accessibilityLabel={categoryName(category)}
      onPress={() => openCategory(category)}
      android_ripple={{ color: colors.surfaceTint }}
      style={({ pressed }) => [styles.pill, { flexDirection: row }, pressed ? styles.pillPressed : null]}
    >
      <CategoryIcon icon={category.icon} color={hue} size={size.iconSmall} />
      <Txt role="label" numberOfLines={1} style={styles.pillText}>
        {categoryName(category)}
      </Txt>
    </Pressable>
  );

  /** "All Food & drink": the whole group, a blue link with an arrow at the top of the panel. */
  const allLink = (group: CategoryNode) => (
    <Pressable
      key={`all-${group.id}`}
      accessibilityRole="button"
      accessibilityLabel={f(s.home.allIn, { name: categoryName(group) })}
      onPress={() => openCategory(group)}
      style={({ pressed }) => [
        styles.allLink,
        { flexDirection: row, alignSelf: alignStart },
        pressed ? styles.allLinkPressed : null,
      ]}
    >
      <Txt role="action" color="signal" numberOfLines={1} style={styles.pillText}>
        {f(s.home.allIn, { name: categoryName(group) })}
      </Txt>
      <ForwardIcon color={colors.signal} size={size.iconSmall} strokeWidth={size.lineBold} />
    </Pressable>
  );

  // The grid, two groups to a row; the open group's children sit in a panel under its row.
  const gridRows: CategoryNode[][] = [];
  for (let i = 0; i < categories.tree.length; i += 2) gridRows.push(categories.tree.slice(i, i + 2));

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.column}>
        <View style={[mirror(styles.bar), { flexDirection: row }]}>
          <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} />
        </View>
        <View style={styles.titles}>
          <Txt role="display" accessibilityRole="header" numberOfLines={1}>
            {s.categories.title}
          </Txt>
          {/* Keeps its line while loading, so the field under it does not jump. */}
          <Txt role="label" color="textMuted" numberOfLines={1}>
            {categories.status === 'ready'
              ? f(s.categories.count, { groups: categories.tree.length, n: totalCount })
              : ' '}
          </Txt>
        </View>

        {/* The filter: a white pill on the ground, a blue edge while typing. Instant, on the phone. */}
        <View style={[mirror(styles.field), { flexDirection: row }, focused ? styles.fieldFocused : null]}>
          <View style={styles.fieldIcon} pointerEvents="none">
            <Search color={colors.textMuted} size={size.icon} strokeWidth={size.lineBold} />
          </View>
          <TextInput
            value={filter}
            onChangeText={setFilter}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={() => {
              if (isSearchableText(typed) && filtered.length === 0) searchEverywhere();
            }}
            placeholder={s.categories.filterPlaceholder}
            placeholderTextColor={colors.textSubtle}
            accessibilityLabel={s.categories.filterLabel}
            returnKeyType="search"
            enterKeyHint="search"
            autoCorrect={false}
            autoCapitalize="none"
            maxLength={Q_MAX}
            selectionColor={colors.accentStrong}
            style={[styles.fieldInput, font, NO_FOCUS_RING, { textAlign, writingDirection }]}
          />
          {filter.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.categories.clearFilter}
              onPress={() => setFilter('')}
              hitSlop={{ top: space.xs, bottom: space.xs }}
              style={styles.fieldClear}
            >
              <X color={colors.textMuted} size={size.icon} strokeWidth={size.stroke} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + space.xxl }]}
      >
        <View style={[styles.column, styles.stack]}>
          {/* Loading: the group cards' own shape (square, name, count), so nothing jumps. */}
          {categories.status === 'loading' ? (
            <View style={styles.stack} accessible accessibilityLabel={s.results.loading}>
              {[0, 1, 2, 3].map((r) => (
                <View key={r} style={[styles.gridRow, { flexDirection: row }]}>
                  {[0, 1].map((c) => (
                    <View key={c} style={[styles.cell, styles.group]}>
                      <Skeleton width={size.groupSquare} height={size.groupSquare} round={radius.md} />
                      <View style={styles.skeletonLines}>
                        <Skeleton width="70%" height={space.md + space.xxs} round={radius.pill} />
                        <Skeleton width="40%" height={space.sm + space.xxs} round={radius.pill} />
                      </View>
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

          {/* Something typed: it can always be searched everywhere, first thing in the list. */}
          {categories.status === 'ready' && isSearchableText(typed) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={f(s.categories.searchEverywhere, { q: typed })}
              accessibilityHint={s.categories.searchEverywhereHint}
              onPress={searchEverywhere}
              android_ripple={{ color: colors.surfaceTint }}
              style={({ pressed }) => [
                mirror(styles.everywhere),
                { flexDirection: row },
                pressed ? styles.everywherePressed : null,
              ]}
            >
              <View style={styles.everywhereText}>
                <Txt role="action" numberOfLines={2}>
                  {f(s.categories.searchEverywhere, { q: typed })}
                </Txt>
                <Txt role="label" color="textMuted" numberOfLines={1}>
                  {s.categories.searchEverywhereHint}
                </Txt>
              </View>
              <View style={styles.go}>
                <GoIcon color={colors.onSignal} size={size.icon} strokeWidth={size.lineBold} />
              </View>
            </Pressable>
          ) : null}

          {categories.status === 'ready' && needle && filtered.length === 0 ? (
            <StateView icon={SearchX} title={f(s.categories.noMatch, { q: typed })} body={s.categories.noMatchBody} />
          ) : null}

          {/* Filtered: one white block per group that matched, with only the matching children. */}
          {categories.status === 'ready' && needle
            ? filtered.map(({ group, groupMatched, children }) => {
                const hue = hueOf(group);
                return (
                  <View key={group.id} style={styles.section}>
                    <View style={[styles.sectionHead, { flexDirection: row }]}>
                      <View
                        style={[styles.squareSmall, { backgroundColor: categoryArt[group.slug] ? `${hue}24` : hue }]}
                      >
                        {categoryArt[group.slug] ? (
                          <Image
                            source={categoryArt[group.slug]}
                            contentFit="contain"
                            style={styles.squareArt}
                            accessible={false}
                          />
                        ) : (
                          <CategoryIcon icon={group.icon} color={colors.onPrimary} size={size.iconSmall} />
                        )}
                      </View>
                      <Txt role="title" accessibilityRole="header" numberOfLines={1} style={styles.sectionTitle}>
                        {categoryName(group)}
                      </Txt>
                    </View>
                    {groupMatched || group.children.length === 0 ? allLink(group) : null}
                    {children.length > 0 ? (
                      <View style={[styles.pills, { flexDirection: row }]}>
                        {children.map((child) => childPill(child, hue))}
                      </View>
                    ) : null}
                  </View>
                );
              })
            : null}

          {/* Nothing typed: every group, two to a row. */}
          {categories.status === 'ready' && !needle
            ? gridRows.map((cells, r) => {
                const open = cells.find((group) => group.id === openId);
                return (
                  <View key={r} style={styles.stack}>
                    <View style={[styles.gridRow, { flexDirection: row }]}>
                      {cells.map((group) => (
                        <View key={group.id} style={styles.cell}>
                          <GroupCard
                            group={group}
                            hue={hueOf(group)}
                            open={group.id === openId}
                            onPress={() =>
                              group.children.length === 0
                                ? openCategory(group)
                                : setOpenId(group.id === openId ? null : group.id)
                            }
                          />
                        </View>
                      ))}
                      {/* A last group alone keeps half the width, so every tile is the same size. */}
                      {cells.length === 1 ? <View style={styles.cell} /> : null}
                    </View>
                    {/* The open group's panel fades up under its row: "All …" first, then the kinds. */}
                    {open ? (
                      <FadeUp key={open.id} style={styles.panel}>
                        {allLink(open)}
                        <View style={styles.panelRule} />
                        <View style={[styles.pills, { flexDirection: row }]}>
                          {open.children.map((child) => childPill(child, hueOf(open)))}
                        </View>
                      </FadeUp>
                    ) : null}
                  </View>
                );
              })
            : null}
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
  column: {
    width: '100%',
    maxWidth: size.maxContent,
    alignSelf: 'center',
  },
  bar: {
    alignItems: 'center',
    // The back button has its own air around the arrow.
    paddingStart: space.xs,
    paddingEnd: space.lg,
    paddingTop: space.xs,
  },
  // The title in `display`, like a large page title, with the count under it.
  titles: {
    gap: space.xxs,
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.lg,
  },
  // The filter: a white pill on the ground with the soft card shadow; a blue edge while typing.
  field: {
    alignItems: 'center',
    minHeight: size.buttonLarge,
    marginHorizontal: space.lg,
    marginBottom: space.lg,
    backgroundColor: c.surface,
    borderRadius: radius.pill,
    borderWidth: size.lineBold,
    borderColor: c.surface,
    paddingStart: space.md,
    paddingEnd: space.xs,
    boxShadow: elevation.card,
  },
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
  scroll: {
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
  },
  stack: {
    gap: space.md,
  },
  gridRow: {
    gap: space.md,
  },
  cell: {
    flex: 1,
    minWidth: 0,
  },
  // A group: a white card; the 2 dp edge is always there (clear when closed), so opening never shifts it.
  group: {
    flex: 1,
    minHeight: size.tile + space.lg,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: size.lineBold,
    borderColor: c.surface,
    padding: space.md + space.xxs,
    gap: space.md,
    justifyContent: 'space-between',
    overflow: 'hidden',
    boxShadow: elevation.card,
  },
  // Open is the chosen state: an ink edge.
  groupOpen: {
    borderColor: c.primary,
  },
  groupTop: {
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  // The group's colour square with its white icon, a smaller Home tile.
  square: {
    width: size.groupSquare,
    height: size.groupSquare,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareArt: {
    width: '92%',
    height: '92%',
  },
  squareSmall: {
    width: size.groupSquareSmall,
    height: size.groupSquareSmall,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeletonLines: {
    gap: space.sm,
  },
  // The open group's children: a white block under its row.
  panel: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingBottom: space.md,
    gap: space.sm,
    boxShadow: elevation.card,
  },
  panelRule: {
    height: size.hairline,
    backgroundColor: c.divider,
    marginBottom: space.xs,
  },
  pills: {
    flexWrap: 'wrap',
    gap: space.sm,
  },
  // A child: a white pill with a light edge (a pill inside a white card gets an edge, not a fill).
  pill: {
    alignItems: 'center',
    gap: space.xs + space.xxs,
    minHeight: size.segment + space.xs,
    maxWidth: '100%',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: size.hairline,
    borderColor: c.border,
    backgroundColor: c.surface,
    overflow: 'hidden',
  },
  pillPressed: {
    backgroundColor: c.surfaceTint,
  },
  pillText: {
    flexShrink: 1,
  },
  // "All …": a blue link row with an arrow, 48 dp tall.
  allLink: {
    alignItems: 'center',
    gap: space.xs,
    minHeight: size.touch,
    maxWidth: '100%',
  },
  allLinkPressed: {
    opacity: opacity.pressed,
  },
  // Filtered view: one white block per group.
  section: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
    boxShadow: elevation.card,
  },
  sectionHead: {
    alignItems: 'center',
    gap: space.sm,
  },
  sectionTitle: {
    flex: 1,
  },
  // "Search “x” everywhere": a white card with the round blue go button, like Home's search.
  everywhere: {
    alignItems: 'center',
    gap: space.md,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingStart: space.lg,
    paddingEnd: space.md,
    overflow: 'hidden',
    boxShadow: elevation.card,
  },
  everywherePressed: {
    backgroundColor: c.surfaceInset,
    transform: [{ scale: press.scale }],
  },
  everywhereText: {
    flex: 1,
    minWidth: 0,
  },
  go: {
    width: size.touch - space.xs,
    height: size.touch - space.xs,
    borderRadius: radius.pill,
    backgroundColor: c.signal,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
