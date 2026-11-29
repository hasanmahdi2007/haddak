import { useState } from 'react';
import { Animated, Pressable, View } from 'react-native';

import type { ProviderSummary } from '@/api';
import { useI18n } from '@/i18n';
import { usePressScale } from '@/lib/usePressScale';
import { elevation, makeStyles, opacity, press, radius, size, space, useTheme } from '@/theme';

import {
  AvailableTag,
  CommunityLabel,
  FeaturedTag,
  FoundingBadge,
  NotVerifiedBadge,
  OfferTag,
  SponsoredTag,
  VerifiedBadge,
} from './Badges';
import { OpenStatus } from './OpenStatus';
import { Photo } from './Photo';
import { Rating } from './Rating';
import { StoryRing } from './StoryRing';
import { Txt } from './Txt';

// The press shrink runs on the card itself, so the list's layout never moves.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  provider: ProviderSummary;
  onPress: () => void;
  /** Opens the provider's updates. Given: a tap on the ringed photo opens them instead of the profile. */
  onOpenStory?: () => void;
  /**
   * Draw a sponsored provider as an ordinary card. The results list does this
   * outside its "Sponsored" section, so a paid card is never shown twice.
   */
  plain?: boolean;
}

/** A small middle dot between two facts; screen readers skip it. */
function FactDot() {
  return (
    <Txt role="data" color="textSubtle" accessibilityElementsHidden importantForAccessibility="no">
      ·
    </Txt>
  );
}

/**
 * The facts, tidy, as food and travel apps write them: "★ 4.7 (55) · 700 m" on one
 * line (the star in the rating colour beside its number), then the price on its own
 * line, since providers type it themselves and it can be long ("Service from $25").
 * Shared with the card docked on the map.
 */
export function ProviderFacts({ provider }: { provider: ProviderSummary }) {
  const { row, distance } = useI18n();
  const styles = useStyles();
  return (
    <View style={styles.factsBlock}>
      <View style={[styles.facts, { flexDirection: row }]}>
        <Rating rating={provider.avg_rating} count={provider.review_count} />
        {provider.distance_m !== null ? (
          <>
            <FactDot />
            <Txt role="data" numberOfLines={1}>
              {distance(provider.distance_m)}
            </Txt>
          </>
        ) : null}
      </View>
      {provider.price_text ? (
        <Txt role="data" numberOfLines={2} content>
          {provider.price_text}
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * One search result, at the level of the big delivery and travel apps: a white card on
 * the ground with the one soft shadow. The photo at the start (or, without one, the
 * category's white icon on its group's colour square); then the name in `title`,
 * "category · area" muted, the facts line, and the trust line: the blue Verified pill
 * (or the outlined "Not verified" one, and "Listed by the community" when nobody has
 * claimed the listing), the paid marks, and the open status or Available now.
 *
 * Sponsored (paid, shown in its own section above the results): the same white card
 * with the amber "Sponsored" pill, and the sponsor's one line in a pale amber strip
 * along its bottom.
 *
 * A provider with an update gets a thin blue ring around the photo (StoryRing), and
 * one with a running offer gets an amber tag with the offer's title.
 * Pressed, the card springs down to 97 %.
 */
export function ProviderCard({ provider, onPress, onOpenStory, plain = false }: Props) {
  const { colors } = useTheme();
  const { s, f, row, plural, categoryName, distance } = useI18n();
  const styles = useStyles();
  const pressScale = usePressScale(press.scale);
  const [pressed, setPressed] = useState(false);
  const place = `${categoryName(provider.category)} · ${provider.area_name}`;
  const sponsored = provider.sponsored === true && !plain;
  const hasStory = provider.has_active_story === true;
  const canOpenStory = hasStory && onOpenStory !== undefined;

  // The whole card is one button, so it gets one spoken description.
  const spoken = [
    provider.name,
    place,
    sponsored ? s.results.sponsoredLabel : null,
    sponsored ? provider.sponsor_hook : null,
    provider.verified ? s.badges.verified : s.badges.notVerified,
    provider.claimed ? null : s.badges.community,
    provider.banner_title ? f(s.offer.labelNamed, { title: provider.banner_title }) : null,
    provider.featured ? s.badges.featuredLabel : null,
    provider.founding_member ? s.badges.founding : null,
    provider.available_now ? s.badges.availableNow : null,
    // "Available now" wins over the hours: "Closed" beside it would only confuse.
    provider.available_now || provider.open_now === null ? null : provider.open_now ? s.hours.openNow : s.hours.closedNow,
    plural(s.rating.label, provider.review_count, { rating: provider.avg_rating.toFixed(1) }),
    provider.distance_m !== null ? f(s.provider.away, { distance: distance(provider.distance_m) }) : null,
    provider.price_text,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={s.results.openProfile}
      // The photo is a button inside a button, which a screen reader cannot reach:
      // it gets the updates as a second action on the card instead.
      accessibilityActions={
        canOpenStory
          ? [
              { name: 'activate', label: s.results.openProfile },
              { name: 'story', label: f(s.stories.open, { name: provider.name }) },
            ]
          : undefined
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'story') onOpenStory?.();
        else onPress();
      }}
      onPress={onPress}
      onPressIn={() => {
        setPressed(true);
        pressScale.onPressIn();
      }}
      onPressOut={() => {
        setPressed(false);
        pressScale.onPressOut();
      }}
      android_ripple={{ color: colors.surfaceTint }}
      style={[styles.card, pressed ? styles.pressed : null, { transform: [{ scale: pressScale.scale }] }]}
    >
      <View style={[styles.top, { flexDirection: row }]}>
        <Pressable
          disabled={!canOpenStory}
          onPress={onOpenStory}
          accessible={false}
          style={({ pressed: photoPressed }) => (photoPressed ? styles.thumbPressed : null)}
        >
          <StoryRing active={hasStory} box={size.thumb} round={radius.md}>
            <Photo
              uri={provider.cover_photo_url}
              fallbackIcon={provider.category.icon}
              categoryId={provider.category.id}
              style={styles.thumb}
            />
          </StoryRing>
        </Pressable>
        <View style={styles.main}>
          <Txt role="title" numberOfLines={2} content>
            {provider.name}
          </Txt>
          <Txt role="label" color="textMuted" numberOfLines={1}>
            {place}
          </Txt>
          <ProviderFacts provider={provider} />
          {provider.banner_title ? (
            <View style={[styles.offer, { flexDirection: row }]}>
              <OfferTag title={provider.banner_title} />
            </View>
          ) : null}
          <View style={[styles.badges, { flexDirection: row }]}>
            {provider.verified ? <VerifiedBadge decorative /> : <NotVerifiedBadge decorative />}
            {sponsored ? <SponsoredTag decorative /> : null}
            {provider.featured && !sponsored ? <FeaturedTag /> : null}
            {provider.founding_member && !sponsored ? <FoundingBadge /> : null}
            {provider.claimed || sponsored ? null : <CommunityLabel />}
            {provider.available_now ? <AvailableTag decorative /> : <OpenStatus open={provider.open_now} />}
          </View>
        </View>
      </View>

      {/* The sponsor's own line, in a pale amber strip: paid words, clearly set apart. */}
      {sponsored && provider.sponsor_hook ? (
        <View style={styles.hook}>
          <Txt role="bodyStrong" numberOfLines={2} content>
            {provider.sponsor_hook}
          </Txt>
        </View>
      ) : null}
    </AnimatedPressable>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
    overflow: 'hidden',
    boxShadow: elevation.card,
  },
  pressed: {
    backgroundColor: c.surfaceInset,
  },
  top: {
    gap: space.md,
  },
  // The photo fills the ring's inside (or the whole 84 dp when there is no ring).
  thumb: {
    flex: 1,
    alignSelf: 'stretch',
  },
  thumbPressed: {
    opacity: opacity.pressed,
  },
  main: {
    flex: 1,
    minWidth: 0,
    gap: space.xxs,
  },
  factsBlock: {
    gap: space.xxs,
    marginTop: space.xxs,
  },
  facts: {
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.xs + space.xxs,
    rowGap: space.xxs,
  },
  offer: {
    marginTop: space.xs,
  },
  badges: {
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.sm,
    rowGap: space.xs,
    marginTop: space.sm,
  },
  hook: {
    backgroundColor: c.signatureSoft,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
}));
