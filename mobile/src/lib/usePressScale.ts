import { useState } from 'react';
import { Animated } from 'react-native';

import { useReduceMotion } from './useReduceMotion';

/**
 * A springy press: the thing shrinks to `to` while the finger is down and bounces
 * back when it lifts. Runs on the native driver. Under Reduce Motion it still
 * shrinks (that is feedback, not decoration) but without the spring.
 *
 * Use: `const p = usePressScale(press.scaleTile)`, then `onPressIn={p.onPressIn}
 * onPressOut={p.onPressOut}` on the Pressable and `style={{ transform: [{ scale: p.scale }] }}`
 * on an Animated.View inside it.
 */
export function usePressScale(to: number) {
  const reduce = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));

  const go = (value: number) => {
    if (reduce) {
      scale.setValue(value);
      return;
    }
    Animated.spring(scale, {
      toValue: value,
      useNativeDriver: true,
      // Quick and a little bouncy: about 150 ms in, a soft overshoot on the way back.
      speed: 40,
      bounciness: value === 1 ? 8 : 0,
    }).start();
  };

  return {
    scale,
    onPressIn: () => go(to),
    onPressOut: () => go(1),
  };
}
