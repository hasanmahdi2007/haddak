import { ChevronDown, Star } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { Offering } from '@/api';
import { useI18n } from '@/i18n';
import { formatPrice } from '@/lib/price';
import { elevation, makeStyles, opacity, radius, size, space, useTheme } from '@/theme';

import { Txt } from './Txt';

/** A long menu shows this many items, then "Show the whole menu". */
const FOLDED = 8;

interface Props {
  offerings: Offering[];
}

/**
 * "Menu & prices" on a profile (docs/RAG.md, API.md "Menu and services"): the owner's
 * items in their order, under their own section headings, each with its price on the
 * end side (or nothing when it has none) and customers' stars once 3 have rated it.
 * The same list Jarak AI searches, so what a person reads here is what Jarak found.
 * A menu longer than 8 items folds; one tap opens all of it.
 */
export function MenuSection({ offerings }: Props) {
  const { colors } = useTheme();
  const { s, f, row, plural } = useI18n();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  if (offerings.length === 0) return null;

  const shown = open ? offerings : offerings.slice(0, FOLDED);
  const allServices = offerings.every((item) => item.kind === 'service');
  // Consecutive items with the same section share one heading.
  const groups: { section: string | null; items: Offering[] }[] = [];
  for (const item of shown) {
    const last = groups[groups.length - 1];
    if (last && last.section === item.section) last.items.push(item);
    else groups.push({ section: item.section, items: [item] });
  }

  return (
    <View style={styles.section}>
      <Txt role="headline" accessibilityRole="header">
        {allServices ? s.menu.servicesTitle : s.menu.title}
      </Txt>
      {groups.map((group, g) => (
        <View key={`${group.section ?? ''}-${g}`} style={styles.group}>
          {group.section ? (
            <Txt role="label" color="textMuted" accessibilityRole="header">
              {group.section}
            </Txt>
          ) : null}
          {group.items.map((item) => {
            const price =
              item.price_amount !== null && item.price_unit
                ? formatPrice(s, item.price_amount, item.price_unit, item.price_currency)
                : null;
            const stars =
              item.rating !== null ? plural(s.menu.starsLabel, item.rating_count, { rating: item.rating.toFixed(1) }) : null;
            return (
              <View
                key={item.id}
                style={[styles.item, { flexDirection: row }]}
                accessible
                accessibilityLabel={[item.name, item.description, price, stars].filter(Boolean).join(', ')}
              >
                <View style={styles.itemMain}>
                  <Txt role="bodyLargeStrong" content>
                    {item.name}
                  </Txt>
                  {item.description ? (
                    <Txt role="body" color="textMuted" content>
                      {item.description}
                    </Txt>
                  ) : null}
                  {item.rating !== null ? (
                    <View style={[styles.stars, { flexDirection: row }]}>
                      <Star color={colors.rating} fill={colors.rating} size={size.iconSmall} />
                      <Txt role="label">{item.rating.toFixed(1)}</Txt>
                      <Txt role="label" color="textSubtle">
                        ({item.rating_count})
                      </Txt>
                    </View>
                  ) : null}
                </View>
                {price ? (
                  <Txt role="bodyLargeStrong" style={styles.price}>
                    {price}
                  </Txt>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
      {offerings.length > FOLDED ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((was) => !was)}
          style={({ pressed }) => [styles.more, { flexDirection: row }, pressed ? styles.morePressed : null]}
        >
          <Txt role="bodyStrong" color="primary">
            {open ? s.menu.fold : f(s.menu.showAll, { n: offerings.length })}
          </Txt>
          <ChevronDown
            color={colors.primary}
            size={size.iconSmall}
            strokeWidth={size.lineBold}
            style={open ? styles.chevronOpen : null}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  // A white card with the one soft shadow, like every other profile section.
  section: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: space.md,
    boxShadow: elevation.card,
  },
  group: {
    gap: space.sm,
  },
  item: {
    alignItems: 'flex-start',
    gap: space.md,
    paddingVertical: space.xs,
    borderBottomWidth: size.hairline,
    borderBottomColor: c.divider,
  },
  itemMain: {
    flex: 1,
    minWidth: 0,
    gap: space.xxs,
  },
  stars: {
    alignItems: 'center',
    gap: space.xxs,
  },
  price: {
    fontVariant: ['tabular-nums'],
  },
  more: {
    alignItems: 'center',
    gap: space.xs,
    minHeight: size.touch,
    borderRadius: radius.md,
  },
  morePressed: {
    opacity: opacity.pressed,
  },
  chevronOpen: {
    transform: [{ rotate: '180deg' }],
  },
}));
