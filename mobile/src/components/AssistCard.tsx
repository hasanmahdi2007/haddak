import { Banknote, MapPin, MessageCircle, Phone, Star, UtensilsCrossed } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import type { ItemMatch, ProviderSummary } from '@/api';
import { useI18n } from '@/i18n';
import { formatPrice, providerPrice } from '@/lib/price';
import { elevation, makeStyles, press, radius, size, space, useTheme } from '@/theme';

import { AvailableTag, NotVerifiedBadge, VerifiedBadge } from './Badges';
import { Button } from './Button';
import { OpenStatus } from './OpenStatus';
import { Photo } from './Photo';
import { Txt } from './Txt';

interface Props {
  provider: ProviderSummary;
  onOpen: () => void;
  onWhatsApp: () => void;
  onCall: () => void;
  /** The number is being fetched after a tap: the buttons say so and wait. */
  busy?: 'whatsapp' | 'call' | null;
  /**
   * An item answer (docs/RAG.md): why this place is here. The item from its own menu
   * with its price, or "Price not listed". Its own row, above the facts.
   */
  match?: ItemMatch | null;
}

/**
 * One of the assistant's top three: a white card (Signal's soft card shadow) made for
 * people who rarely use a phone. Compact, so two whole cards fit on the first screen
 * under the question: photo, name and trust marks (the blue Verified pill), the facts in
 * a slim grey inset strip, then WhatsApp and a grey Call side by side as 56 dp buttons
 * (WhatsApp first). The photo and name open the profile; pressed, that part turns grey
 * and shrinks a touch.
 */
export function AssistCard({ provider, onOpen, onWhatsApp, onCall, busy = null, match = null }: Props) {
  const { colors } = useTheme();
  const { s, f, row, plural, categoryName, distance } = useI18n();
  const styles = useStyles();
  const place = `${categoryName(provider.category)} · ${provider.area_name}`;
  const price = providerPrice(s, provider);
  const away = provider.distance_m !== null ? f(s.provider.away, { distance: distance(provider.distance_m) }) : null;
  // The item's own price (only when it is listed and fits), else "Price not listed".
  const itemPrice =
    match && match.listed && match.price_amount !== null && match.price_unit
      ? formatPrice(s, match.price_amount, match.price_unit, match.price_currency)
      : null;
  const itemLine = match ? [match.text, itemPrice ?? s.assist.priceNotListed].filter(Boolean).join(' · ') : null;

  const spoken = [
    provider.name,
    itemLine,
    place,
    provider.verified ? s.badges.verified : s.badges.notVerified,
    provider.available_now ? s.badges.availableNow : null,
    provider.available_now || provider.open_now === null ? null : provider.open_now ? s.hours.openNow : s.hours.closedNow,
    away,
    price,
    provider.review_count > 0
      ? plural(s.rating.label, provider.review_count, { rating: provider.avg_rating.toFixed(1) })
      : s.rating.noneLabel,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={f(s.assist.openProfile, { name: spoken })}
        onPress={onOpen}
        android_ripple={{ color: colors.surfaceTint }}
        style={({ pressed }) => [styles.top, { flexDirection: row }, pressed ? styles.topPressed : null]}
      >
        <Photo uri={provider.cover_photo_url} fallbackIcon={provider.category.icon} categoryId={provider.category.id} style={styles.thumb} />
        <View style={styles.main}>
          <Txt role="title" numberOfLines={2} content>
            {provider.name}
          </Txt>
          <Txt role="body" color="textMuted" numberOfLines={1}>
            {place}
          </Txt>
          <View style={[styles.badges, { flexDirection: row }]}>
            {provider.verified ? <VerifiedBadge decorative /> : <NotVerifiedBadge decorative />}
            {provider.available_now ? (
              <AvailableTag decorative />
            ) : (
              <OpenStatus open={provider.open_now} role="bodyStrong" />
            )}
          </View>
        </View>
      </Pressable>

      {/* An item answer: the item from this place's own menu and its price. */}
      {itemLine ? (
        <View
          style={[styles.item, { flexDirection: row }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <UtensilsCrossed color={colors.signatureStrong} size={size.icon} strokeWidth={size.stroke} />
          {match?.text ? (
            <Txt role="bodyLargeStrong" numberOfLines={1} style={styles.itemName} content>
              {match.text}
            </Txt>
          ) : null}
          <Txt
            role={itemPrice ? 'bodyLargeStrong' : 'body'}
            color={itemPrice ? 'text' : 'textMuted'}
            numberOfLines={1}
            style={match?.text ? null : styles.itemName}
          >
            {itemPrice ?? s.assist.priceNotListed}
          </Txt>
        </View>
      ) : null}

      {/* The facts, spelled out: how far, how much, how others rated them. */}
      <View
        style={[styles.facts, { flexDirection: row }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {provider.distance_m !== null ? (
          <View style={[styles.fact, { flexDirection: row }]}>
            <MapPin color={colors.textSubtle} size={size.icon} strokeWidth={size.stroke} />
            <Txt role="bodyLargeStrong">{distance(provider.distance_m)}</Txt>
          </View>
        ) : null}
        {price ? (
          <View style={[styles.fact, styles.factShrink, { flexDirection: row }]}>
            <Banknote color={colors.textSubtle} size={size.icon} strokeWidth={size.stroke} />
            <Txt role="bodyLargeStrong" style={styles.factShrink} content>
              {price}
            </Txt>
          </View>
        ) : null}
        <View style={[styles.fact, { flexDirection: row }]}>
          {provider.review_count > 0 ? (
            <>
              <Star color={colors.rating} fill={colors.rating} size={size.icon} />
              <Txt role="bodyLargeStrong">{provider.avg_rating.toFixed(1)}</Txt>
              <Txt role="bodyLarge" color="textSubtle">
                ({provider.review_count})
              </Txt>
            </>
          ) : (
            <Txt role="bodyLarge" color="textSubtle">
              {s.rating.none}
            </Txt>
          )}
        </View>
      </View>

      {/* Side by side to save height; each is still a 56 dp target. While the number
          is fetched the tapped one shows a spinner (its screen-reader label says why). */}
      <View style={[styles.actions, { flexDirection: row }]}>
        <Button
          label={s.assist.whatsapp}
          accessibilityLabel={
            busy === 'whatsapp' ? s.assist.contactLoading : f(s.provider.whatsappLabel, { name: provider.name })
          }
          icon={MessageCircle}
          variant="whatsapp"
          large
          loading={busy === 'whatsapp'}
          disabled={busy !== null}
          onPress={onWhatsApp}
          style={styles.action}
        />
        <Button
          label={s.assist.call}
          accessibilityLabel={busy === 'call' ? s.assist.contactLoading : f(s.provider.callLabel, { name: provider.name })}
          icon={Phone}
          variant="tonal"
          large
          loading={busy === 'call'}
          disabled={busy !== null}
          onPress={onCall}
          style={styles.action}
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
    boxShadow: elevation.card,
  },
  top: {
    gap: space.md,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  topPressed: {
    backgroundColor: c.surfaceInset,
    transform: [{ scale: press.scale }],
  },
  thumb: {
    width: size.thumb,
    height: size.thumb,
    borderRadius: radius.md,
  },
  main: {
    flex: 1,
    minWidth: 0,
    gap: space.xxs,
  },
  badges: {
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.md,
    rowGap: space.xs,
    marginTop: space.xxs,
  },
  // The matched item: a warm amber strip (the logo's glow) so it reads as "the answer".
  item: {
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: c.signatureSoft,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  itemName: {
    flex: 1,
    minWidth: 0,
  },
  // A faint grey inset strip inside the white card, the same as on a result card.
  facts: {
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.lg,
    rowGap: space.xs,
    backgroundColor: c.surfaceInset,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  fact: {
    alignItems: 'center',
    gap: space.xs + space.xxs,
  },
  factShrink: {
    flexShrink: 1,
  },
  actions: {
    gap: space.sm,
  },
  action: {
    flex: 1,
  },
}));
