import { Check, Clock, PhoneMissed, Star } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, TextInput, View } from 'react-native';

import { api, ApiError, type HireAnswer, type HireCheck, type Review } from '@/api';
import { useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { formatPrice } from '@/lib/price';
import { makeStyles, radius, size, space, useTheme } from '@/theme';

import { Button } from './Button';
import { Field, Notice, useInputStyle } from './Field';
import { ReviewSheet } from './ReviewSheet';
import { Sheet } from './Sheet';
import { Txt } from './Txt';

/**
 * "Did you hire them?" (docs/API.md). Sits once in the root layout and draws
 * nothing until it has a question to ask.
 *
 * Each time the app opens or comes back to the foreground while signed in, it
 * asks the backend for pending checks (12 hours to 14 days after a WhatsApp or
 * Call tap) and shows the newest one. At most one sheet per app open, so a
 * user with three pending checks is never asked three times in a row.
 */
export function HireCheckPrompt() {
  const { status } = useAuth();
  const [check, setCheck] = useState<HireCheck | null>(null);
  // True once a sheet was shown in this app open. Reset when the app goes to the background.
  const shownThisOpen = useRef(false);

  /** Fetch the pending checks and show the newest, unless a sheet was shown in this app open. */
  const lookForCheck = useCallback(() => {
    if (shownThisOpen.current) return;
    api
      .getPendingHireChecks()
      .then(({ items }) => {
        if (items.length > 0 && !shownThisOpen.current) {
          shownThisOpen.current = true;
          setCheck(items[0]);
        }
      })
      // Offline or signed out meanwhile: nothing to ask this time.
      .catch(() => undefined);
  }, []);

  // On open, and again after signing in.
  useEffect(() => {
    if (status === 'signedIn') lookForCheck();
  }, [status, lookForCheck]);

  // Coming back to the foreground counts as a new app open.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') shownThisOpen.current = false;
      if (next === 'active' && status === 'signedIn') lookForCheck();
    });
    return () => subscription.remove();
  }, [status, lookForCheck]);

  if (!check || status !== 'signedIn') return null;
  return <HireCheckSheet check={check} onDone={() => setCheck(null)} />;
}

type Stage = 'ask' | 'quick' | 'thanks' | 'review';

/**
 * The sheet itself: three big answers. After "Yes": the quick questions (docs/RAG.md
 * section 10: what you got, what you paid, stars for it; all skippable), then an offer
 * to rate the business.
 */
export function HireCheckSheet({ check, onDone }: { check: HireCheck; onDone: () => void }) {
  const { s, f } = useI18n();
  const styles = useStyles();
  const [stage, setStage] = useState<Stage>('ask');
  const [sending, setSending] = useState<HireAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [myReview, setMyReview] = useState<Review | null>(null);
  const name = check.provider.name;

  const send = async (answer: HireAnswer) => {
    if (sending) return;
    setSending(answer);
    setError(null);
    try {
      await api.answerHireCheck(check.id, answer);
    } catch (cause) {
      // 404 / 409: already answered (on another phone) or gone. Nothing left to ask.
      const status = cause instanceof ApiError ? cause.status : 0;
      if (status !== 404 && status !== 409) {
        setSending(null);
        setError(s.hire.error);
        AccessibilityInfo.announceForAccessibility(s.hire.error);
        return;
      }
    }
    setSending(null);
    if (answer === 'hired') {
      setStage('quick');
    } else {
      AccessibilityInfo.announceForAccessibility(s.hire.thanks);
      onDone();
    }
  };

  const openReview = async () => {
    // Edit my review if I already wrote one, so it is not written twice.
    try {
      setMyReview(await api.getMyReview(check.provider.id));
    } catch {
      setMyReview(null);
    }
    setStage('review');
  };

  if (stage === 'review') {
    return (
      <ReviewSheet
        providerId={check.provider.id}
        providerName={name}
        existing={myReview}
        onClose={onDone}
        onSaved={onDone}
      />
    );
  }

  if (stage === 'quick') {
    return <QuickQuestions check={check} onNext={() => setStage('thanks')} />;
  }

  if (stage === 'thanks') {
    return (
      <Sheet title={f(s.hire.thanksTitle, { name })} closeLabel={s.hire.close} onClose={onDone}>
        <Txt role="bodyLarge" color="textMuted">
          {s.hire.thanksBody}
        </Txt>
        <View style={styles.actions}>
          <Button label={s.hire.rate} icon={Star} large onPress={() => void openReview()} />
          <Button label={s.hire.later} variant="white" large onPress={onDone} />
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet title={f(s.hire.title, { name })} closeLabel={s.hire.close} onClose={onDone}>
      <Txt role="bodyLarge" color="textMuted">
        {s.hire.body}
      </Txt>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <View style={styles.actions}>
        <Button
          label={s.hire.yes}
          icon={Check}
          large
          loading={sending === 'hired'}
          disabled={sending !== null && sending !== 'hired'}
          onPress={() => void send('hired')}
        />
        <Button
          label={s.hire.notYet}
          icon={Clock}
          variant="white"
          large
          loading={sending === 'not_yet'}
          disabled={sending !== null && sending !== 'not_yet'}
          onPress={() => void send('not_yet')}
        />
        <Button
          label={s.hire.noAnswer}
          icon={PhoneMissed}
          variant="white"
          large
          loading={sending === 'no_answer'}
          disabled={sending !== null && sending !== 'no_answer'}
          onPress={() => void send('no_answer')}
        />
      </View>
    </Sheet>
  );
}

/**
 * Three quick questions, made to take seconds (founder, 2026-11-30): tap what you got
 * (chips from their menu), type what you paid (the only typing), tap the stars. Every
 * one can be left out; "Skip" ends it. Stored for fair prices and the item's stars,
 * which show only as totals (from 3 customers).
 */
function QuickQuestions({ check, onNext }: { check: HireCheck; onNext: () => void }) {
  const { colors } = useTheme();
  const { s, f, row, plural } = useI18n();
  const styles = useStyles();
  const inputStyle = useInputStyle();
  const menu = check.menu ?? [];
  const [item, setItem] = useState<string | null>(null);
  const [paid, setPaid] = useState('');
  const [stars, setStars] = useState(0);
  const [focused, setFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = paid.trim() ? Number(paid.trim().replace(',', '.')) : null;
  const badAmount = amount !== null && !(amount > 0);
  const nothing = item === null && amount === null && stars === 0;

  const send = async () => {
    if (nothing || badAmount) return;
    setSending(true);
    setError(null);
    try {
      await api.putHireFeedback(check.id, {
        offering_id: item,
        price_amount: amount,
        price_currency: 'USD',
        rating: stars || null,
      });
    } catch {
      // An extra: a failure here never blocks the rest. Say so once and move on.
      AccessibilityInfo.announceForAccessibility(s.hire.quickError);
    }
    setSending(false);
    onNext();
  };

  return (
    <Sheet title={s.hire.quickTitle} closeLabel={s.hire.close} onClose={onNext}>
      {menu.length > 0 ? (
        <View style={styles.block}>
          <Txt role="bodyStrong">{s.hire.whatDidYouGet}</Txt>
          <View style={[styles.chips, { flexDirection: row }]} accessibilityRole="radiogroup">
            {menu.map((chip) => {
              const on = item === chip.id;
              const price =
                chip.price_amount !== null && chip.price_unit
                  ? formatPrice(s, chip.price_amount, chip.price_unit, chip.price_currency)
                  : null;
              return (
                <Pressable
                  key={chip.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={[chip.name, price].filter(Boolean).join(', ')}
                  onPress={() => setItem(on ? null : chip.id)}
                  style={[styles.chip, on ? styles.chipOn : null]}
                >
                  <Txt role="label" color={on ? 'onPrimary' : 'text'} numberOfLines={1}>
                    {chip.name}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <Field label={s.hire.howMuch} optional error={badAmount ? s.hire.badAmount : null}>
        <TextInput
          value={paid}
          onChangeText={setPaid}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="decimal-pad"
          placeholder={s.hire.howMuchPlaceholder}
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={s.hire.howMuch}
          selectionColor={colors.signal}
          style={inputStyle(focused, badAmount ? s.hire.badAmount : null)}
        />
      </Field>

      <View style={styles.block}>
        <Txt role="bodyStrong">{item ? s.hire.howWasIt : s.hire.howWasTheJob}</Txt>
        <View style={[styles.stars, { flexDirection: row }]} accessibilityRole="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityState={{ selected: stars === n }}
              accessibilityLabel={plural(s.reviews.star, n)}
              onPress={() => setStars(stars === n ? 0 : n)}
              hitSlop={space.xxs}
              style={styles.star}
            >
              <Star
                size={size.starPick}
                color={n <= stars ? colors.rating : colors.textSubtle}
                fill={n <= stars ? colors.rating : 'transparent'}
                strokeWidth={size.stroke}
              />
            </Pressable>
          ))}
        </View>
      </View>

      {error ? <Notice tone="error">{error}</Notice> : null}
      <View style={styles.actions}>
        <Button
          label={s.hire.quickSend}
          icon={Check}
          large
          loading={sending}
          disabled={nothing || badAmount}
          onPress={() => void send()}
        />
        <Button label={s.hire.quickSkip} variant="white" large onPress={onNext} />
      </View>
      <Txt role="caption" color="textSubtle">
        {f(s.hire.quickNote, { name: check.provider.name })}
      </Txt>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  actions: {
    gap: space.sm,
    paddingTop: space.xs,
    paddingBottom: space.sm,
  },
  block: {
    gap: space.sm,
  },
  chips: {
    flexWrap: 'wrap',
    gap: space.sm,
  },
  chip: {
    minHeight: size.touch,
    maxWidth: '100%',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
    borderWidth: size.hairline,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  stars: {
    gap: space.xs,
  },
  star: {
    width: size.touch,
    height: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
