import { ArrowLeft, ArrowRight, Mic, Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useI18n } from '@/i18n';
import { usePressScale } from '@/lib/usePressScale';
import { useReduceMotion } from '@/lib/useReduceMotion';
import { elevation, makeStyles, motion, press, radius, size, space, useTheme } from '@/theme';

import { BrandGradient } from './BrandGradient';
import { Txt } from './Txt';

// A strong ease-out for the entrance, and a gentle in-out for the sheen moving across.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/** Width of the light band that crosses the button. */
const SHEEN_W = 72;

interface Props {
  /** Opens the assistant to type. */
  onOpen: () => void;
  /** Opens the assistant listening. Only when the phone can listen; otherwise an arrow shows. */
  onSpeak?: () => void;
  /** Bottom safe-area inset. */
  bottom: number;
  /** False while the search field has the keyboard: the button steps aside. */
  visible?: boolean;
}

/**
 * Jarak AI's floating button on Home (founder, 2026-11-30: "more noticeable, maybe change its
 * place, the black blends in"). An aqua pill docked at the bottom, in the thumb's reach and
 * always on screen while Home scrolls: aqua is the brightest colour of the palette (the lit d
 * of the logo), with midnight words and a midnight disc carrying the amber sparkle.
 *
 * Motion, both off under Reduce Motion: it rises into place once, after Home's cards have
 * landed (entrance, 320 ms ease-out), then a soft band of light crosses it three times, a few
 * seconds apart, and it stays still. Transform and opacity only, on the native driver.
 */
export function JarakButton({ onOpen, onSpeak, bottom, visible = true }: Props) {
  const { colors } = useTheme();
  const { s, row, rtl } = useI18n();
  const styles = useStyles();
  const reduce = useReduceMotion();
  const pressScale = usePressScale(press.scale);
  const [enter] = useState(() => new Animated.Value(0));
  const [sheen] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);

  // The entrance: once per visit to Home.
  useEffect(() => {
    if (reduce) {
      enter.setValue(1);
      return undefined;
    }
    const rise = Animated.timing(enter, {
      toValue: 1,
      duration: motion.jarakEnter,
      delay: motion.jarakEnterDelay,
      easing: EASE_OUT,
      useNativeDriver: true,
    });
    rise.start();
    return () => rise.stop();
  }, [enter, reduce]);

  // The sheen: a few crossings, then rest. Waits until the button's width is known.
  useEffect(() => {
    if (reduce || width === 0) return undefined;
    sheen.setValue(0);
    const crossing = Animated.sequence([
      Animated.delay(motion.sheenRest),
      Animated.timing(sheen, { toValue: 1, duration: motion.sheen, easing: EASE_IN_OUT, useNativeDriver: true }),
      Animated.timing(sheen, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]);
    const loop = Animated.loop(crossing, { iterations: motion.sheenCount });
    loop.start();
    return () => loop.stop();
  }, [sheen, reduce, width]);

  // The band starts off the start edge and leaves past the end edge (mirrored in Arabic).
  const sheenX = sheen.interpolate({
    inputRange: [0, 1],
    outputRange: rtl ? [width + SHEEN_W, -SHEEN_W * 2] : [-SHEEN_W * 2, width + SHEEN_W],
  });
  const lift = enter.interpolate({ inputRange: [0, 1], outputRange: [motion.jarakRise, 0] });
  const End = rtl ? ArrowLeft : ArrowRight;

  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[
        styles.dock,
        { bottom: bottom + space.lg, opacity: visible ? enter : 0, transform: [{ translateY: lift }] },
      ]}
    >
      <Animated.View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={[styles.pill, { flexDirection: row, transform: [{ scale: pressScale.scale }] }]}
      >
        <BrandGradient from={colors.aqua} to={colors.aquaSoft} direction="across" rtl={rtl} />

        {/* The light band. Purely visual. */}
        {width > 0 && !reduce ? (
          <Animated.View pointerEvents="none" style={[styles.sheen, { transform: [{ translateX: sheenX }, { skewX: '-18deg' }] }]}>
            <Svg width={SHEEN_W} height="100%">
              <Defs>
                <LinearGradient id="jarak-sheen" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
                  <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.55} />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width={SHEEN_W} height="100%" fill="url(#jarak-sheen)" />
            </Svg>
          </Animated.View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={s.assist.name}
          accessibilityHint={s.assist.openHint}
          onPress={onOpen}
          onPressIn={pressScale.onPressIn}
          onPressOut={pressScale.onPressOut}
          style={[styles.open, { flexDirection: row }]}
        >
          <View style={styles.disc}>
            <Sparkles color={colors.signature} size={size.icon} strokeWidth={size.lineBold} />
          </View>
          <Txt role="title" color="onAqua" numberOfLines={1} style={styles.name}>
            {s.assist.name}
          </Txt>
        </Pressable>

        {onSpeak ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.assist.speak}
            accessibilityHint={s.assist.speakOpenHint}
            onPress={onSpeak}
            hitSlop={space.xxs}
            style={({ pressed }) => [styles.end, pressed ? styles.endPressed : null]}
          >
            <Mic color={colors.onPrimary} size={size.icon} strokeWidth={size.lineBold} />
          </Pressable>
        ) : (
          <View style={styles.end} pointerEvents="none">
            <End color={colors.onPrimary} size={size.icon} strokeWidth={size.lineBold} />
          </View>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  // Centred over the page, as wide as its words need.
  dock: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    alignItems: 'center',
  },
  pill: {
    alignItems: 'center',
    gap: space.sm,
    minHeight: size.jarakButton,
    maxWidth: size.maxContent,
    paddingStart: space.sm,
    paddingEnd: space.sm,
    borderRadius: radius.pill,
    overflow: 'hidden',
    boxShadow: elevation.jarak,
  },
  sheen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: SHEEN_W,
  },
  open: {
    alignItems: 'center',
    gap: space.md,
    minHeight: size.touch,
    paddingEnd: space.sm,
    flexShrink: 1,
  },
  // Midnight disc with the amber sparkle: the same three colours as the logo.
  disc: {
    width: size.jarakDisc + space.xs,
    height: size.jarakDisc + space.xs,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    // A thin gold ring: the sparkle's warm light reaching the edge.
    borderWidth: size.lineMid,
    borderColor: c.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    flexShrink: 1,
  },
  end: {
    width: size.jarakDisc + space.xs,
    height: size.jarakDisc + space.xs,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endPressed: {
    backgroundColor: c.primaryPressed,
  },
}));
