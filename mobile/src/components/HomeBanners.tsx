import { useFocusEffect } from 'expo-router';
import { ArrowLeft, ArrowRight } from 'lucide-react-native';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  View,
} from 'react-native';

import { useI18n } from '@/i18n';
import { usePressScale } from '@/lib/usePressScale';
import { useReduceMotion } from '@/lib/useReduceMotion';
import { makeStyles, motion, press, radius, size, space, useTheme } from '@/theme';

import { Illustration, type IllustrationName, type Tint } from './Illustration';
import { Txt } from './Txt';

export interface Banner {
  key: string;
  title: string;
  body: string;
  /** The short call to action at the bottom, in blue words with an arrow. */
  cta: string;
  picture: IllustrationName;
  tint: Tint;
  onPress: () => void;
}

/** After the user swipes the strip, it waits this long before it moves on its own again. */
const RESUME_AFTER_TOUCH_MS = 8000;

/**
 * The banner strip on Home (DESIGN.md, "Banners"): wide tinted cards, one at a time,
 * each with a 3D picture, a title, one line and a call to action. It slides to the
 * next card every 4.5 s, stops for a while when touched, and stays still under
 * Reduce Motion, while a screen reader is on, or when Home is not on screen.
 * In Arabic the first card sits on the right and the strip moves leftwards.
 */
export function HomeBanners({ banners }: { banners: Banner[] }) {
  const { rtl, row } = useI18n();
  const styles = useStyles();
  const reduce = useReduceMotion();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [focused, setFocused] = useState(true);
  const [screenReader, setScreenReader] = useState(false);
  const pausedUntil = useRef(0);

  const count = banners.length;
  const gap = space.md;
  const interval = width + gap;
  // In Arabic the cards are laid out reversed, so logical card 0 sits at the far (right) end.
  const ordered = rtl ? [...banners].reverse() : banners;
  const positionOf = useCallback((logical: number) => (rtl ? count - 1 - logical : logical), [rtl, count]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (active) setScreenReader(on);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  // Start on the first card (in Arabic that is the right end of the strip).
  useEffect(() => {
    if (width > 0) scrollRef.current?.scrollTo({ x: positionOf(index) * interval, animated: false });
    // Only when the size or the language changes, not on every slide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, rtl]);

  // The slow automatic slide.
  useEffect(() => {
    if (reduce || screenReader || !focused || count < 2 || width === 0) return undefined;
    const timer = setInterval(() => {
      if (Date.now() < pausedUntil.current) return;
      setIndex((current) => {
        const next = (current + 1) % count;
        scrollRef.current?.scrollTo({ x: positionOf(next) * interval, animated: true });
        return next;
      });
    }, motion.banner);
    return () => clearInterval(timer);
  }, [reduce, screenReader, focused, count, width, interval, positionOf]);

  const onSettled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (interval <= 0) return;
    const position = Math.round(event.nativeEvent.contentOffset.x / interval);
    const logical = rtl ? count - 1 - position : position;
    setIndex(Math.max(0, Math.min(count - 1, logical)));
  };

  if (count === 0) return null;

  return (
    <View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={interval > 0 ? interval : undefined}
        decelerationRate="fast"
        disableIntervalMomentum
        onScrollBeginDrag={() => {
          pausedUntil.current = Date.now() + RESUME_AFTER_TOUCH_MS;
        }}
        onMomentumScrollEnd={onSettled}
        contentContainerStyle={{ gap }}
      >
        {width > 0
          ? ordered.map((banner) => <BannerCard key={banner.key} banner={banner} width={width} />)
          : null}
      </ScrollView>

      {/* Where you are in the strip: the current dot is a longer blue pill. Logical order, so
          in Arabic the first dot is on the right, like the first card. */}
      {count > 1 ? (
        <View
          style={[styles.dots, { flexDirection: row }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {banners.map((banner, i) => (
            <View key={banner.key} style={[styles.dot, i === index ? styles.dotOn : null]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function BannerCard({ banner, width }: { banner: Banner; width: number }) {
  const { colors } = useTheme();
  const { row, rtl, alignStart } = useI18n();
  const styles = useStyles();
  const pressScale = usePressScale(press.scaleTile);
  const Arrow = rtl ? ArrowLeft : ArrowRight;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${banner.title}. ${banner.body}`}
      accessibilityHint={banner.cta}
      onPress={banner.onPress}
      onPressIn={pressScale.onPressIn}
      onPressOut={pressScale.onPressOut}
      style={{ width }}
    >
      <Animated.View
        style={[
          styles.card,
          { flexDirection: row, backgroundColor: colors[banner.tint], transform: [{ scale: pressScale.scale }] },
        ]}
      >
        <View style={styles.text}>
          <Txt role="headline" numberOfLines={2}>
            {banner.title}
          </Txt>
          <Txt role="label" color="textMuted" numberOfLines={2}>
            {banner.body}
          </Txt>
          <View style={[styles.cta, { flexDirection: row, alignSelf: alignStart }]}>
            <Txt role="action" color="onPrimary">
              {banner.cta}
            </Txt>
            <Arrow color={colors.onPrimary} size={size.iconSmall} strokeWidth={size.lineBold} />
          </View>
        </View>
        <Illustration name={banner.picture} size={size.bannerPicture} />
      </Animated.View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    gap: space.sm,
  },
  card: {
    minHeight: size.banner,
    borderRadius: radius.lg,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    gap: space.sm,
    overflow: 'hidden',
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: space.xs,
  },
  // The call to action: a small blue pill, so the whole banner reads as tappable.
  cta: {
    alignItems: 'center',
    gap: space.xs,
    marginTop: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + space.xxs,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
  },
  dots: {
    alignSelf: 'center',
    gap: space.xs + space.xxs,
  },
  dot: {
    width: space.sm - space.xxs,
    height: space.sm - space.xxs,
    borderRadius: radius.pill,
    backgroundColor: c.surfaceTintStrong,
  },
  dotOn: {
    width: space.xl,
    backgroundColor: c.primary,
  },
}));
