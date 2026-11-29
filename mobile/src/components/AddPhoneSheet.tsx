import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { AccessibilityInfo, TextInput, View } from 'react-native';

import { api, ApiError } from '@/api';
import { useI18n } from '@/i18n';
import { cleanPhone, PHONE_EXAMPLE, PHONE_PATTERN } from '@/lib/phone';
import { elevation, makeStyles, radius, size, space, useTheme } from '@/theme';

import { Button } from './Button';
import { Field, Notice, useInputStyle } from './Field';
import { Sheet } from './Sheet';
import { Txt } from './Txt';

/** Limit of `note` in POST /providers/{id}/phone-suggestions. */
const NOTE_MAX = 200;

interface Props {
  providerId: string;
  name: string;
  onClose: () => void;
}

/**
 * "Know their number? Add it" (B38): for a listing with no phone and no owner.
 * The number goes into the founder's queue, who adds it after a check. No login
 * and nothing about the sender is kept, like Suggest and Report.
 */
export function AddPhoneSheet({ providerId, name, onClose }: Props) {
  const { colors } = useTheme();
  const { s, f } = useI18n();
  const styles = useStyles();
  const inputStyle = useInputStyle();
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [focused, setFocused] = useState<'phone' | 'note' | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const invalid = f(s.addPhone.invalid, { example: PHONE_EXAMPLE });
  const cleaned = cleanPhone(phone);
  const phoneError = phone.trim().length > 0 && !PHONE_PATTERN.test(cleaned) ? invalid : null;

  const send = async () => {
    if (sending) return;
    if (!PHONE_PATTERN.test(cleaned)) {
      setError(invalid);
      return;
    }
    setSending(true);
    setError(null);
    try {
      await api.suggestPhone(providerId, { phone: cleaned, note: note.trim() || null });
      setSent(true);
      AccessibilityInfo.announceForAccessibility(s.addPhone.thanksTitle);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 429) setError(s.addPhone.rateLimited);
      // 409 has two causes; the backend's message tells them apart.
      else if (cause instanceof ApiError && cause.status === 409 && /waiting/i.test(cause.message)) setError(s.addPhone.queueFull);
      else if (cause instanceof ApiError && (cause.status === 409 || cause.status === 404)) setError(s.addPhone.notNeeded);
      else if (cause instanceof ApiError && cause.status === 422) setError(invalid);
      else setError(s.addPhone.failed);
    } finally {
      setSending(false);
    }
  };

  const title = f(s.addPhone.title, { name });

  if (sent) {
    return (
      <Sheet title={title} closeLabel={s.addPhone.close} onClose={onClose}>
        <View style={styles.thanks} accessibilityLiveRegion="polite">
          <View style={styles.thanksDisc}>
            <Check color={colors.signal} size={size.iconLarge + space.xs} strokeWidth={size.lineBold} />
          </View>
          <Txt role="headline" center>
            {s.addPhone.thanksTitle}
          </Txt>
          <Txt color="textMuted" center>
            {s.addPhone.thanksBody}
          </Txt>
        </View>
        <Button label={s.addPhone.done} onPress={onClose} />
      </Sheet>
    );
  }

  return (
    <Sheet title={title} closeLabel={s.addPhone.close} onClose={onClose}>
      <Txt color="textMuted">{s.addPhone.intro}</Txt>
      <Field label={s.addPhone.phone} error={phoneError}>
        <TextInput
          value={phone}
          onChangeText={setPhone}
          onFocus={() => setFocused('phone')}
          onBlur={() => setFocused(null)}
          placeholder="+961 70 123 456"
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={s.addPhone.phone}
          aria-invalid={phoneError ? true : undefined}
          keyboardType="phone-pad"
          inputMode="tel"
          autoComplete="tel"
          textContentType="telephoneNumber"
          maxLength={24}
          selectionColor={colors.primary}
          // A phone number reads left to right in Arabic too.
          style={[inputStyle(focused === 'phone', phoneError), styles.ltr]}
        />
      </Field>
      <Field label={s.addPhone.note} optional aside={`${note.length} / ${NOTE_MAX}`}>
        <TextInput
          value={note}
          onChangeText={setNote}
          onFocus={() => setFocused('note')}
          onBlur={() => setFocused(null)}
          placeholder={s.addPhone.notePlaceholder}
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={s.addPhone.note}
          maxLength={NOTE_MAX}
          selectionColor={colors.primary}
          style={inputStyle(focused === 'note')}
        />
      </Field>
      {error ? <Notice>{error}</Notice> : null}
      <Button label={s.addPhone.send} onPress={() => void send()} loading={sending} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  ltr: {
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  // The thank-you block: white, with a line icon on a pale-blue disc (no pictures).
  thanks: {
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.xl,
    paddingVertical: space.xxl,
    boxShadow: elevation.card,
  },
  thanksDisc: {
    width: size.thanksDisc,
    height: size.thanksDisc,
    borderRadius: radius.pill,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
}));
