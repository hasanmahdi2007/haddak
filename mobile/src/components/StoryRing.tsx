import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { size, useTheme } from '@/theme';

interface Props {
  /** The provider has an update to show. Without it the photo is drawn as usual, with no ring. */
  active: boolean;
  /** Outer width and height, ring included. */
  box: number;
  /** Corner radius of the photo; the ring around it is rounded to match. */
  round: number;
  /**
   * `signal` (the default; `signature` is its old name and draws the same) for white
   * and the ground; `ink` on a pale-blue block, where an ink ring reads stronger.
   */
  tone?: 'signal' | 'signature' | 'ink';
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Haddak's mark for "this provider posted an update": a thin signal-blue ring around
 * the photo, with a small gap between the two (blue is Haddak's own colour: 5.4:1 on
 * the ground, so the line is clearly seen). It keeps the photo's own shape (a rounded
 * square, like every thumbnail in the app) rather than turning it into a circle.
 * The child should fill its parent (`flex: 1` or 100% width and height).
 */
export function StoryRing({ active, box, round, tone = 'signal', children, style }: Props) {
  const { colors } = useTheme();
  const inset = active ? size.lineBold + size.ringGap : 0;
  return (
    <View
      style={[
        { width: box, height: box, borderRadius: round + inset },
        active
          ? {
              borderWidth: size.lineBold,
              borderColor: tone === 'ink' ? colors.onAccent : colors.signal,
              padding: size.ringGap,
            }
          : null,
        style,
      ]}
    >
      <View style={{ flex: 1, borderRadius: round, overflow: 'hidden' }}>{children}</View>
    </View>
  );
}
