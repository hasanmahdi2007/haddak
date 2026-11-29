import { Banknote, Info } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { api, type UsualPrice, type UsualPriceParams } from '@/api';
import { useI18n } from '@/i18n';
import type { Strings } from '@/i18n/en';
import { useCategories } from '@/lib/categories';
import { useAsync } from '@/lib/useAsync';
import { makeStyles, press, radius, size, space, useTheme } from '@/theme';

import { Sheet } from './Sheet';
import { Txt } from './Txt';

/** 30 -> "30", 9.5 -> "9.50", 0.35 -> "0.35" (the backend has already rounded). */
function plainNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** "$30" or "30$"; percent jobs as "10%". */
function money(s: Strings, n: string, unit: string): string {
  return (unit === 'percent' ? s.fairPrice.percent : s.price.usd).replace('{n}', n);
}

/** "Nov 2026" / "تشرين التاني 2026" from "2026-11-01". */
function monthLabel(s: Strings, isoDate: string | null): string {
  if (!isoDate) return '';
  const [year, month] = isoDate.split('-').map(Number);
  return `${s.fairPrice.months[month - 1] ?? ''} ${year}`;
}

interface Props {
  /** The results screen's search (position, category, typed text); null while locating. */
  params: UsualPriceParams | null;
}

/**
 * Fair price, phase 1 (docs/FAIR_PRICE.md 3.3): one line at the top of the results,
 * "Unblock a sink in Beirut: usually $30 ($15–80) · Haddak estimate". It is about the
 * area, never about one business, and it never says "expensive" or "above". Nothing is
 * drawn while loading, on an error, or when there is no number: the list matters more.
 * Tapping it explains where the number comes from.
 *
 * It asks GET /prices/usual itself instead of reading the search page, so the results
 * list and its paging stay untouched.
 */
export function UsualPriceLine({ params }: Props) {
  const { s, f, row, rtl, categoryName } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const { byId } = useCategories();
  const [open, setOpen] = useState(false);

  const usual = useAsync<UsualPrice | null>(
    () => (params ? api.getUsualPrice(params) : new Promise<never>(() => undefined)),
    [params?.lat, params?.lng, params?.category_id, params?.q],
  );
  if (usual.status !== 'ready' || usual.data === null) return null;
  const price = usual.data;

  // The job's Arabic name may not be written yet: the category's name stands in.
  const category = byId.get(price.job.category_id);
  const job = rtl
    ? (price.job.name_ar ?? (category ? categoryName(category) : price.job.name_en))
    : price.job.name_en;
  const region = s.fairPrice.regionIn[price.region];
  const typical = money(s, plainNumber(price.typical), price.job.unit);
  const range = money(s, `${plainNumber(price.low)}–${plainNumber(price.high)}`, price.job.unit);
  const line = f(s.fairPrice.line, { job, region, typical, range });
  const sourceName = price.source === 'survey' ? s.fairPrice.survey : s.fairPrice.estimate;
  const label =
    price.source === 'survey'
      ? f(s.fairPrice.surveyLabel, { month: monthLabel(s, price.last_date), n: price.count ?? 0 })
      : f(s.fairPrice.estimateLabel, { month: monthLabel(s, price.as_of) });

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${line}. ${label}`}
        accessibilityHint={s.fairPrice.openHint}
        onPress={() => setOpen(true)}
        android_ripple={{ color: colors.accentSoft }}
        style={({ pressed }) => [styles.line, { flexDirection: row }, pressed ? styles.pressed : null]}
      >
        <Banknote color={colors.signal} size={size.iconSmall} strokeWidth={size.lineBold} />
        <Txt role="label" color="onAccent" numberOfLines={2} style={styles.words}>
          {line}
          <Txt role="label" color="textMuted">
            {` · ${sourceName}`}
          </Txt>
        </Txt>
        <Info color={colors.textMuted} size={size.iconSmall} strokeWidth={size.stroke} />
      </Pressable>

      {open ? (
        <Sheet title={s.fairPrice.sheetTitle} closeLabel={s.fairPrice.close} onClose={() => setOpen(false)}>
          <View style={styles.sheetFigure}>
            <Txt role="title">{line}</Txt>
            <Txt role="label" color="textMuted">
              {label}
            </Txt>
          </View>
          <Txt>
            {price.source === 'survey'
              ? f(s.fairPrice.surveyBody, { n: price.count ?? 0, region, range, typical })
              : f(s.fairPrice.estimateBody, { region })}
          </Txt>
          {price.job.includes === 'labour' ? <Txt>{s.fairPrice.labourOnly}</Txt> : null}
          <Txt>{s.fairPrice.dependsBody}</Txt>
          <Txt color="textMuted">{s.fairPrice.laterBody}</Txt>
        </Sheet>
      ) : null}
    </>
  );
}

const useStyles = makeStyles((c) => ({
  // A pale-blue (`accent`) info panel with a blue icon: Haddak's own estimate. Words always ink.
  line: {
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: c.accent,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    // 48 dp touch target, like every other control.
    minHeight: size.touch,
    // Sits under the filter pills in the Results header: page edge 16, 12 above.
    marginHorizontal: space.lg,
    marginTop: space.md,
  },
  pressed: {
    transform: [{ scale: press.scale }],
  },
  words: {
    flex: 1,
    minWidth: 0,
  },
  sheetFigure: {
    backgroundColor: c.accent,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.xs,
  },
}));
