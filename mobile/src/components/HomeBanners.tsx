import { useFocusEffect } from 'expo-router';
import { ArrowLeft, ArrowRight, type LucideIcon } from 'lucide-react-native';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  View,
} from 'react-native';

import { useI18n } from '@/i18n';
import { usePressScale } from '@/lib/usePressScale';
import { useReduceMotion } from '@/lib/useReduceMotion';
import { type ColorTokens, makeStyles, motion, press, radius, size, space, useTheme } from '@/theme';

import { SignalRings } from './SignalRings';
import { Txt } from './Txt';

/** The four banner grounds. Each has its own words, rings and call-to-action colours. */
export type BannerTone = 'ink' | 'signal' | 'signature' | 'surface';

type C = keyof ColorTokens;

const TONES: Record<BannerTone, { bg: C; fg: C; muted: C; line: C; disc: C; discIcon: C; cta: C; ctaText: C }> = {
  ink: {
    bg: 'hero',
    fg: 'onHero',
    muted: 'onHeroMuted',
    line: 'heroLine',
    disc: 'signature',
    discIcon: 'onSignature',
    cta: 'surface',
    ctaText: 'text',
  },
  signal: {
    bg: 'signal',
    fg: 'onSignal',
    muted: 'onSignal',
    line: 'lineOnSignal',
    disc: 'surface',
    discIcon: 'signal',
    cta: 'surface',
    ctaText: 'signal',
  },
  signature: {
    bg: 'signature',
    fg: 'onSignature',
    muted: 'onSignature',
    line: 'lineOnSignature',
    disc: 'primary',
    discIcon: 'onPrimary',
    cta: 'primary',
    ctaText: 'onPrimary',
  },
  surface: {
    bg: 'surface',
    fg: 'text',
    muted: 'textMuted',
    line: 'lineOnSurface',
    disc: 'signal',
    discIcon: 'onSignal',
    cta: 'primary',
    ctaText: 'onPrimary',
  },
};

export interface Banner {
  key: string;
  title: string;
  body: string;
  /** The short call to action, a small pill at the bottom. */
  cta: string;
  icon: LucideIcon;
  tone: BannerTone;
  onPress: () => void;
}

/** After the user swipes the strip, it waits this long before it moves on its own again. */
const RESUME_AFTER_TOUCH_MS = 8000;

/** The rings behind a banner's icon, larger than the card is tall so they run off its edge. */
const RINGS = size.bannerArt * 1.6;

/**
 * The banner strip on Home (DESIGN.md, "Banners"): wide cards, one at a time, each on
 * its own ground (ink, Haddak blue, amber, white) with a line icon at the centre of
 * fine signal rings, a title, one line and a call to action. A thin progress bar under
 * the strip fills while a banner is shown, then the strip slides on. It stops while
 * touched, under Reduce Motion, while a screen reader is on, and when Home is not on
 * screen. In Arabic the first card sits on the right and the strip moves leftwards.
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
  const [paused, setPaused] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const count = banners.length;
  const gap = space.md;
  const interval = width + gap;
  // In Arabic the cards are laid out reversed, so logical card 0 sits at the far (right) end.
  const ordered = rtl ? [...banners].reverse() : banners;
  const positionOf = useCallback((logical: number) => (rtl ? count - 1 - logical : logical), [rtl, count]);
  const auto = !reduce && !screenReader && focused && !paused && count > 1 && width > 0;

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
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    };
  }, []);

  // Start on the first card (in Arabic that is the right end of the strip).
  useEffect(() => {
    if (width > 0)
      scrollRef.current?.scrollTo({
        x: positionOf(index) * interval,
        animated: false,
      });
    // Only when the size or the language changes, not on every slide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, rtl]);

  // The progress bar fills over one banner's time, then the strip slides to the next.
  useEffect(() => {
    progress.setValue(0);
    if (!auto) return undefined;
    const fill = Animated.timing(progress, {
      toValue: 1,
      duration: motion.banner,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    fill.start(({ finished }) => {
      if (!finished) return;
      const next = (index + 1) % count;
      scrollRef.current?.scrollTo({
        x: positionOf(next) * interval,
        animated: true,
      });
      setIndex(next);
    });
    return () => fill.stop();
  }, [auto, index, count, interval, positionOf, progress]);

  const onSettled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (interval <= 0) return;
    const position = Math.round(event.nativeEvent.contentOffset.x / interval);
    const logical = rtl ? count - 1 - position : position;
    setIndex(Math.max(0, Math.min(count - 1, logical)));
  };

  const holdStill = () => {
    setPaused(true);
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => setPaused(false), RESUME_AFTER_TOUCH_MS);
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
        onScrollBeginDrag={holdStill}
        onMomentumScrollEnd={onSettled}
        contentContainerStyle={{ gap }}
      >
        {width > 0 ? ordered.map((banner) => <BannerCard key={banner.key} banner={banner} width={width} />) : null}
      </ScrollView>

      {/* Where you are in the strip. The current segment fills with blue while its banner is
          shown. Logical order, so in Arabic the first segment is on the right, like the first card. */}
      {count > 1 ? (
        <View
          style={[styles.dashes, { flexDirection: row }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {banners.map((banner, i) => (
            <View key={banner.key} style={styles.dash}>
              {i === index && !auto ? <View style={styles.dashFull} /> : null}
              {i === index && auto ? (
                <Animated.View
                  style={[
                    styles.dashFull,
                    {
                      transformOrigin: rtl ? 'right' : 'left',
                      transform: [{ scaleX: progress }],
                    },
                  ]}
                />
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function BannerCard({ banner, width }: { banner: Banner; width: number }) {
  const { colors } = useTheme();
  const { row, rtl, alignStart, end } = useI18n();
  const styles = useStyles();
  const pressScale = usePressScale(press.scaleTile);
  const tone = TONES[banner.tone];
  const Arrow = rtl ? ArrowLeft : ArrowRight;
  const Icon = banner.icon;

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
          banner.tone === 'surface' ? styles.cardOutlined : null,
          {
            backgroundColor: colors[tone.bg],
            transform: [{ scale: pressScale.scale }],
          },
        ]}
      >
        {/* The rings sit half off the card's end edge, behind the words. */}
        <View style={[styles.art, end(-RINGS / 4)]}>
          <SignalRings size={RINGS} color={colors[tone.line]} />
          <View style={[styles.disc, { backgroundColor: colors[tone.disc] }]}>
            <Icon color={colors[tone.discIcon]} size={size.iconLarge} strokeWidth={size.lineBold} />
          </View>
        </View>

        <View style={styles.text}>
          <Txt role="headline" color={tone.fg} numberOfLines={2}>
            {banner.title}
          </Txt>
          <Txt role="label" color={tone.muted} numberOfLines={2}>
            {banner.body}
          </Txt>
          <View
            style={[
              styles.cta,
              {
                flexDirection: row,
                alignSelf: alignStart,
                backgroundColor: colors[tone.cta],
              },
            ]}
          >
            <Txt role="badge" color={tone.ctaText}>
              {banner.cta}
            </Txt>
            <Arrow color={colors[tone.ctaText]} size={size.iconSmall} strokeWidth={size.lineBold} />
          </View>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    gap: space.md,
  },
  card: {
    minHeight: size.banner,
    borderRadius: radius.lg,
    padding: space.xl,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardOutlined: {
    borderWidth: size.hairline,
    borderColor: c.border,
  },
  art: {
    position: 'absolute',
    top: (size.banner - RINGS) / 2,
    width: RINGS,
    height: RINGS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    position: 'absolute',
    width: size.touch + space.sm,
    height: size.touch + space.sm,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The words take the start part of the card, clear of the rings.
  text: {
    maxWidth: '64%',
    gap: space.xs,
  },
  cta: {
    alignItems: 'center',
    gap: space.xs,
    marginTop: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + space.xxs,
    borderRadius: radius.pill,
  },
  dashes: {
    alignSelf: 'center',
    gap: space.xs,
  },
  dash: {
    width: size.bannerDash,
    height: size.bannerDashH,
    borderRadius: radius.pill,
    backgroundColor: c.surfaceTintStrong,
    overflow: 'hidden',
  },
  dashFull: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: c.signal,
  },
}));
