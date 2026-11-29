import { Animated, Pressable, View } from 'react-native';

import { useI18n } from '@/i18n';
import { usePressScale } from '@/lib/usePressScale';
import { makeStyles, press, radius, size, space, useTheme } from '@/theme';

import { CategoryIcon } from './CategoryIcon';
import { groupPicture, Illustration, type Tint } from './Illustration';
import { Txt } from './Txt';

interface Props {
  icon: string;
  label: string;
  /** The soft tint behind the picture; neighbours take different ones (`tintAt`). */
  tint: Tint;
  /** Opens a second level instead of searching. */
  hasChildren?: boolean;
  onPress: () => void;
}

/**
 * A category in the Home grid, delivery-app style: a soft tinted square with the
 * group's 3D picture in the middle, and the name under it. A category without a
 * picture (a child category) shows its line icon on a small white disc instead.
 * Pressing gives a springy shrink.
 */
export function CategoryTile({ icon, label, tint, hasChildren, onPress }: Props) {
  const { colors } = useTheme();
  const { s, f } = useI18n();
  const styles = useStyles();
  const picture = groupPicture(icon);
  const pressScale = usePressScale(press.scaleTile);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hasChildren ? f(s.home.hasMore, { name: label }) : label}
      onPress={onPress}
      onPressIn={pressScale.onPressIn}
      onPressOut={pressScale.onPressOut}
      style={styles.tile}
    >
      <Animated.View style={{ transform: [{ scale: pressScale.scale }] }}>
        <View style={[styles.square, { backgroundColor: colors[tint] }]}>
          {picture ? (
            <Illustration name={picture} size={size.tilePicture} />
          ) : (
            <View style={styles.iconDisc}>
              <CategoryIcon icon={icon} color={colors.text} size={size.iconLarge} />
            </View>
          )}
        </View>
      </Animated.View>
      {/* A long single word (Dermatologist) shrinks a little instead of breaking in the middle. */}
      <Txt role="action" center numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={styles.label}>
        {label}
      </Txt>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  tile: {
    flex: 1,
    minWidth: 0,
    gap: space.sm,
  },
  square: {
    height: size.tile,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDisc: {
    width: size.tileIconBox + space.sm,
    height: size.tileIconBox + space.sm,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    paddingHorizontal: space.xxs,
  },
}));
