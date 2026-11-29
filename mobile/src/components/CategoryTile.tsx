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
  /** Opens a second level instead of searching. */
  hasChildren?: boolean;
  onPress: () => void;
}

/**
 * A category on Home, app-icon style: a rounded square in the group's own solid colour
 * with a white line icon, and the name under it. A subtle press shrink, nothing more.
 */
export function CategoryTile({ icon, label, hue, hasChildren, onPress }: Props) {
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
      <Animated.View style={[styles.square, { backgroundColor: hue, transform: [{ scale: pressScale.scale }] }]}>
        <CategoryIcon icon={icon} color={colors.onPrimary} size={size.hueIcon} />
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
  label: {
    paddingHorizontal: space.xxs,
  },
}));
