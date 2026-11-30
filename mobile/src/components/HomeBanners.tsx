import { Image } from 'expo-image';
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
import { type ColorTokens, elevation, makeStyles, motion, press, radius, size, space, useTheme } from '@/theme';

import { BrandGradient } from './BrandGradient';
import { BrandMark } from './BrandMark';
import { Txt } from './Txt';

/**
 * The four banner grounds (2026-11-30: fewer black blocks, more of the logo's colours).
 * `teal` and `ink` are the logo's own gradients; `aqua` and `glow` are flat brand fills.
 */
export type BannerTone = 'teal' | 'aqua' | 'glow' | 'ink';

type C = keyof ColorTokens;

interface ToneSpec {
  bg: C;
  /** Where the ground runs to, for the two gradient grounds. */
  bgTo?: C;
  fg: C;
  muted: C;
  /** The big two-d watermark behind the art: first d, lit d. */
  mark: C;
  markLit: C;
  disc: C;
  discIcon: C;
  cta: C;
  ctaText: C;
}

const TONES: Record<BannerTone, ToneSpec> = {
  teal: {
    bg: 'signal',
    bgTo: 'heroDeep',
    fg: 'onSignal',
    muted: 'onSignal',
    mark: 'onSignal',
    markLit: 'aqua',
    disc: 'signature',
    discIcon: 'onSignature',
    cta: 'surface',
    ctaText: 'signal',
  },
  aqua: {
    bg: 'aquaSoft',
    fg: 'text',
    muted: 'textMuted',
    mark: 'signal',
    markLit: 'signal',
    disc: 'signal',
    discIcon: 'onSignal',
    cta: 'primary',
    ctaText: 'onPrimary',
  },
  glow: {
    bg: 'signature',
    fg: 'onSignature',
    muted: 'onSignature',
    mark: 'primary',
    markLit: 'signal',
    disc: 'primary',
    discIcon: 'signature',
    cta: 'primary',
    ctaText: 'onPrimary',
  },
  ink: {
    bg: 'hero',
    bgTo: 'heroDeep',
    fg: 'onHero',
    muted: 'onHeroMuted',
    mark: 'onHero',
    markLit: 'aqua',
    disc: 'aqua',
    discIcon: 'onAqua',
    cta: 'surface',
    ctaText: 'text',
  },
};

/** How strongly the watermark shows on each ground: enough to be seen, never to compete with the words. */
const MARK_OPACITY: Record<BannerTone, number> = { teal: 0.14, aqua: 0.12, glow: 0.1, ink: 0.16 };

export interface Banner {
  key: string;
  title: string;
  body: string;
  /** The short call to action, a small pill at the bottom. */
  cta: string;
  icon: LucideIcon;
  tone: BannerTone;
  /** A picture for the art side (assets/art/banners, `bannerArt`); without one the line icon shows. */
  art?: number;
  onPress: () => void;
}

/** After the user swipes the strip, it waits this long before it moves on its own again. */
const RESUME_AFTER_TOUCH_MS = 8000;

/** The art square at the banner's end: the watermark, then the disc or the picture on it. */
const ART = size.bannerArt + space.xl;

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
          {
            backgroundColor: colors[tone.bg],
            transform: [{ scale: pressScale.scale }],
          },
        ]}
      >
        {tone.bgTo ? <BrandGradient from={colors[tone.bg]} to={colors[tone.bgTo]} rtl={rtl} /> : null}

        {/* The art at the end: Haddak's two d's, large and faint, running off the card's
            bottom end corner, with the icon disc (or the banner's picture) over them. */}
        <View style={[styles.art, end(space.none)]} pointerEvents="none">
          <BrandMark
            height={size.brandWatermark}
            color={colors[tone.mark]}
            lit={colors[tone.markLit]}
            opacity={MARK_OPACITY[banner.tone]}
            style={[styles.watermark, end(-space.xl)]}
          />
          {banner.art ? (
            <Image source={banner.art} contentFit="contain" style={styles.picture} accessible={false} />
          ) : (
            <View style={[styles.disc, { backgroundColor: colors[tone.disc] }]}>
              <Icon color={colors[tone.discIcon]} size={size.iconLarge} strokeWidth={size.lineBold} />
            </View>
          )}
        </View>

        <View style={[styles.text, { alignSelf: alignStart }]}>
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
  art: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: ART,
    alignItems: 'center',
    justifyContent: 'center',
  },
  watermark: {
    position: 'absolute',
    bottom: -space.xl,
  },
  disc: {
    width: size.touch + space.md,
    height: size.touch + space.md,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: elevation.card,
  },
  picture: {
    width: size.bannerArt,
    height: size.bannerArt,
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
    // The filling segment in gold: one of the small golden details.
    backgroundColor: c.gold,
  },
}));
