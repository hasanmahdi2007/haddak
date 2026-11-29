import { useEffect, useState } from 'react';
import { Animated, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { useReduceMotion } from '@/lib/useReduceMotion';
import { motion, opacity, radius, useTheme } from '@/theme';

interface Props {
  width?: DimensionValue;
  height: number;
  round?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * A soft grey (`surfaceTint`) placeholder that breathes gently while content loads: the
 * only motion in the app that repeats. Still when Reduce Motion is on. Draw skeletons
 * inside the same white card the content will have, so nothing jumps when it lands.
 */
export function Skeleton({ width = '100%', height, round = radius.sm, style }: Props) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [pulse] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: opacity.skeletonLow,
          duration: motion.skeleton,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, { toValue: 1, duration: motion.skeleton, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return (
    <Animated.View
      style={[
        { width, height, borderRadius: round, backgroundColor: colors.surfaceTint, opacity: reduceMotion ? 1 : pulse },
        style,
      ]}
    />
  );
}
