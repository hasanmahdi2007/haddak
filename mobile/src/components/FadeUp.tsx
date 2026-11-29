import { type ReactNode, useEffect, useState } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

import { useReduceMotion } from '@/lib/useReduceMotion';
import { motion } from '@/theme';

/** Only the first few items of a list wait their turn; later ones are off screen anyway. */
const MAX_STAGGERED = 8;

interface Props {
  children: ReactNode;
  /** Place in a list: item n starts n x `motion.stagger` ms later (up to the eighth). */
  index?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * The app's one entrance: the child fades in while rising 10 dp, in 280 ms with a
 * soft ease-out, so cards and tiles land instead of popping. Runs on the native
 * driver (opacity and transform only) and only once, when the item first mounts.
 * Under Reduce Motion the child is simply there.
 */
export function FadeUp({ children, index = 0, style }: Props) {
  const reduce = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: motion.enter,
      delay: Math.min(index, MAX_STAGGERED) * motion.stagger,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
    // Only on mount: a re-render must not replay the entrance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (reduce) return <Animated.View style={style}>{children}</Animated.View>;

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [motion.enterRise, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
