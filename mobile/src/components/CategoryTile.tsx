import { Image } from 'expo-image';
import { Animated, Pressable } from 'react-native';

import { useI18n } from '@/i18n';
import { usePressScale } from '@/lib/usePressScale';
import { makeStyles, press, radius, size, space, useTheme } from '@/theme';

import { CategoryIcon } from './CategoryIcon';
import { Txt } from './Txt';

interface Props {
  icon: string;
  label: string;
  /** The group's solid colour (`hueAt`), like an app icon. */
  hue: string;
  /**
   * The category's picture (assets/art, `categoryArt`), when the set has one: it then sits on a
   * pale wash of the group's colour instead of the solid square and line icon.
   */
  art?: number;
  /** Opens a second level instead of searching. */
  hasChildren?: boolean;
  onPress: () => void;
}

/**
 * A category on Home, app-icon style: a rounded square in the group's own solid colour
 * with a white line icon, and the name under it. With a picture (Toters-style product shots in
 * Haddak's colours, assets/art/PROMPTS.md) the square turns into a pale wash of that colour
 * and the picture fills it. A subtle press shrink, nothing more.
 */
export function CategoryTile({ icon, label, hue, art, hasChildren, onPress }: Props) {
  const { colors } = useTheme();
  const { s, f } = useI18n();
  const styles = useStyles();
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
      <Animated.View
        style={[
          styles.square,
          // A pale wash: the hue at about 14% over white (8-digit hex, alpha 0x24).
          { backgroundColor: art ? `${hue}24` : hue, transform: [{ scale: pressScale.scale }] },
        ]}
      >
        {art ? (
          <Image source={art} contentFit="contain" style={styles.art} accessible={false} />
        ) : (
          <CategoryIcon icon={icon} color={colors.onPrimary} size={size.hueIcon} />
        )}
      </Animated.View>
      <Txt role="caption" center numberOfLines={2} style={styles.label}>
        {label}
      </Txt>
    </Pressable>
  );
}

const useStyles = makeStyles(() => ({
  tile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: space.sm,
    minHeight: size.touch,
  },
  square: {
    width: size.hueTile,
    height: size.hueTile,
    borderRadius: radius.md + space.xxs,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  art: {
    width: size.tileArt,
    height: size.tileArt,
  },
  label: {
    paddingHorizontal: space.xxs,
  },
}));
