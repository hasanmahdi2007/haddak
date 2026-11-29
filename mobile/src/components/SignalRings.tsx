import { useEffect, useState } from 'react';
import { Animated, Easing, type StyleProp, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { useReduceMotion } from '@/lib/useReduceMotion';
import { motion, size as sizes } from '@/theme';

/** How many times the ring sweeps out when it first appears, before it rests. */
const SWEEPS = 3;

interface Props {
  /** Width and height in dp (the rings are drawn in a square). */
  size?: number;
  /** Line colour, a see-through token such as `heroLine`. */
  color: string;
  /** One ring travels outwards a few times when the rings first appear. */
  pulse?: boolean;
  /**
   * A soft light at the centre, fading out (the glow of the logo). Pass a colour such as
   * `brand.aqua` on midnight or `brand.glow` on light grounds; leave it out for none.
   */
  glow?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Haddak's signature graphic: fine concentric rings around a point, like a signal
 * spreading out from where you stand ("حدّك", next to you). Drawn with thin lines,
 * never filled, always decorative (screen readers skip it); with `glow`, a soft light
 * at the centre, like the logo's. With `pulse`, one extra
 * ring sweeps outwards three times when it mounts and then stops; under Reduce
 * Motion it never moves.
 */
export function SignalRings({ size = sizes.heroRings, color, pulse = false, glow, style }: Props) {
  const reduce = useReduceMotion();
  const [sweep] = useState(() => new Animated.Value(0));
  const half = size / 2;
  const radii = [0.16, 0.32, 0.48, 0.64, 0.8, 0.96].map((r) => r * half);

  useEffect(() => {
    if (!pulse || reduce) return undefined;
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: motion.signal,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      { iterations: SWEEPS },
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduce, sweep]);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        {glow ? (
          <>
            <Defs>
              <RadialGradient id="rings-glow" cx="0.5" cy="0.5" r="0.5">
                <Stop offset="0" stopColor={glow} stopOpacity={0.45} />
                <Stop offset="1" stopColor={glow} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={half} cy={half} r={half * 0.7} fill="url(#rings-glow)" />
          </>
        ) : null}
        {radii.map((r, i) => (
          <Circle key={r} cx={half} cy={half} r={r} stroke={color} strokeWidth={i === 0 ? 1.5 : 1} fill="none" />
        ))}
        <Circle cx={half} cy={half} r={sizes.badgeDisc / 6} fill={color} />
      </Svg>
      {pulse && !reduce ? (
        <Animated.View
          style={{
            position: 'absolute',
            width: size,
            height: size,
            opacity: sweep.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
            transform: [{ scale: sweep.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }) }],
          }}
        >
          <Svg width={size} height={size}>
            <Circle cx={half} cy={half} r={half - 1} stroke={color} strokeWidth={2} fill="none" />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}
