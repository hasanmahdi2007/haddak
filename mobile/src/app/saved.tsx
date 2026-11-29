import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, ArrowRight, Heart } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FadeUp } from '@/components/FadeUp';
import { IconButton } from '@/components/IconButton';
import { Photo } from '@/components/Photo';
import { StateView } from '@/components/StateView';
import { Txt } from '@/components/Txt';
import { useI18n } from '@/i18n';
import { type Favourite, useFavourites } from '@/lib/favourites';
import { elevation, makeStyles, radius, size, space, useTheme } from '@/theme';

/**
 * One saved provider, a row of the list: the open-profile button (photo or the group's
 * colour square, name, "category · area"), and at its end the ink heart that removes it.
 */
function SavedRow({ item, onOpen, onRemove }: { item: Favourite; onOpen: () => void; onRemove: () => void }) {
  const { colors } = useTheme();
  const { s, f, row, rtl, mirror } = useI18n();
  const styles = useStyles();
  const place = `${rtl ? item.category_name_ar : item.category_name_en} · ${item.area_name}`;

  return (
    <View style={[styles.row, { flexDirection: row }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${place}`}
        accessibilityHint={s.results.openProfile}
        onPress={onOpen}
        android_ripple={{ color: colors.surfaceTint }}
        style={({ pressed }) => [mirror(styles.open), { flexDirection: row }, pressed ? styles.pressed : null]}
      >
        <Photo uri={item.photo_url} fallbackIcon={item.category_icon} fallbackIconSize={size.icon} style={styles.thumb} />
        <View style={styles.main}>
          <Txt role="title" numberOfLines={1} content>
            {item.name}
          </Txt>
          <Txt role="label" color="textMuted" numberOfLines={1}>
            {place}
          </Txt>
        </View>
      </Pressable>
      <IconButton
        icon={Heart}
        label={f(s.saved.removeNamed, { name: item.name })}
        onPress={onRemove}
        color={colors.primary}
        fill={colors.primary}
        style={styles.remove}
      />
    </View>
  );
}

export default function SavedScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { dark } = useTheme();
  const { s, row, rtl, mirror } = useI18n();
  const styles = useStyles();
  const { ready, list, remove } = useFavourites();

  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={styles.column}>
        <View style={[mirror(styles.bar), { flexDirection: row }]}>
          <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} />
        </View>
        <Txt role="display" accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {s.saved.title}
        </Txt>
      </View>

      {/* Nothing is drawn until the list is read, so the empty state never flashes. */}
      {ready && list.length === 0 ? (
        <View style={styles.column}>
          <StateView
            icon={Heart}
            title={s.saved.emptyTitle}
            body={s.saved.emptyBody}
            actionLabel={s.saved.emptyAction}
            onAction={goBack}
          />
        </View>
      ) : null}

      {ready && list.length > 0 ? (
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + space.xxl }]}>
          <View style={styles.column}>
            {/* The rows share one white card, split by hairlines that start where the words start. */}
            <FadeUp style={styles.card}>
              {list.map((item, index) => (
                <View key={item.id}>
                  {index > 0 ? <View style={mirror(styles.rule)} /> : null}
                  <SavedRow
                    item={item}
                    onOpen={() => router.push({ pathname: '/provider/[id]', params: { id: item.id } })}
                    onRemove={() => remove(item.id)}
                  />
                </View>
              ))}
            </FadeUp>
            <Txt role="caption" color="textSubtle" center style={styles.note}>
              {s.saved.note}
            </Txt>
          </View>
        </ScrollView>
      ) : null}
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
  // A large page title, like All categories and Results.
  title: {
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.lg,
  },
  scroll: {
    paddingHorizontal: space.lg,
  },
  // One white card for the whole list, the soft card shadow under it.
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    boxShadow: elevation.card,
  },
  row: {
    alignItems: 'center',
  },
  open: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingStart: space.md,
  },
  pressed: {
    backgroundColor: c.surfaceInset,
  },
  thumb: {
    width: size.savedThumb,
    height: size.savedThumb,
    borderRadius: radius.md,
  },
  main: {
    flex: 1,
    minWidth: 0,
    gap: space.xxs,
  },
  remove: {
    marginHorizontal: space.xs,
  },
  // The hairline between two rows starts under the words, not under the photo.
  rule: {
    height: size.hairline,
    backgroundColor: c.divider,
    marginStart: space.md + size.savedThumb + space.md,
  },
  note: {
    marginTop: space.md,
  },
}));
