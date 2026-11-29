import { useRouter } from 'expo-router';
import { Clock, Store } from 'lucide-react-native';
import { useState } from 'react';
import { AccessibilityInfo, TextInput, View } from 'react-native';

import { api, ApiError } from '@/api';
import { useI18n } from '@/i18n';
import { elevation, makeStyles, radius, size, space, useTheme } from '@/theme';

import { Button } from './Button';
import { Field, Notice, useInputStyle } from './Field';
import { ProofPicker, type PickedImage } from './PhotoPicker';
import { Sheet } from './Sheet';
import { Txt } from './Txt';

/** Limit of `message` in POST /providers/{id}/claim. */
const MESSAGE_MAX = 500;

interface Props {
  providerId: string;
  name: string;
  onClose: () => void;
  /** A claim code from a claim poster's link (`?claim=`), filled in for the owner. */
  initialCode?: string;
}

/**
 * "Is this your business? Claim it": an optional message and an optional proof
 * photo (private, through the same uploader as profile proof), then send. The
 * founder approves by hand; after that the listing shows in My business.
 * Opened only when signed in (the profile screen calls requireSignIn first).
 *
 * With a claim code from the poster Haddak left at the shop (B37), the claim
 * is approved at once and the sheet says the listing is theirs.
 */
export function ClaimSheet({ providerId, name, onClose, initialCode }: Props) {
  const router = useRouter();
  const { colors } = useTheme();
  const { s, f } = useI18n();
  const styles = useStyles();
  const inputStyle = useInputStyle();
  const [message, setMessage] = useState('');
  const [proof, setProof] = useState<PickedImage | null>(null);
  const [focused, setFocused] = useState<'message' | 'code' | null>(null);
  const [code, setCode] = useState(initialCode ?? '');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<'pending' | 'approved' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uploading = proof?.state === 'uploading';

  const send = async () => {
    if (sending || uploading) return;
    setSending(true);
    setError(null);
    try {
      const claim = await api.claimProvider(providerId, {
        message: message.trim() || null,
        // A proof that failed to upload is simply not sent; the claim still works without it.
        verification_doc_url: proof?.state === 'done' ? proof.url : null,
        claim_code: code.trim() || null,
      });
      const approved = claim.status === 'approved';
      setSent(approved ? 'approved' : 'pending');
      AccessibilityInfo.announceForAccessibility(approved ? s.claimCode.approvedTitle : s.claim.thanksTitle);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setSending(false);
    }
  };

  // The backend's 409 has three causes; its message tells them apart.
  const errorText = (cause: unknown) => {
    if (!(cause instanceof ApiError)) return s.claim.failed;
    if (cause.status === 429) return s.claim.rateLimited;
    if (cause.status === 404) return s.claim.gone;
    if (cause.status === 422 && code.trim()) return s.claimCode.invalid;
    if (cause.status === 409) {
      if (/already asked/i.test(cause.message)) return s.claim.alreadyAsked;
      if (/provider profile/i.test(cause.message)) return s.claim.hasProfile;
      return s.claim.alreadyOwned;
    }
    return s.claim.failed;
  };

  if (sent === 'approved') {
    return (
      <Sheet title={f(s.claim.title, { name })} closeLabel={s.claim.close} onClose={onClose}>
        <View style={styles.thanks} accessibilityLiveRegion="polite">
          <View style={[styles.thanksDisc, styles.thanksDiscOwned]}>
            <Store color={colors.onSignature} size={size.iconLarge + space.xs} strokeWidth={size.stroke} />
          </View>
          <Txt role="headline" center>
            {s.claimCode.approvedTitle}
          </Txt>
          <Txt color="textMuted" center>
            {s.claimCode.approvedBody}
          </Txt>
        </View>
        <Button
          label={s.claimCode.openBusiness}
          onPress={() => {
            onClose();
            router.push('/my-business');
          }}
        />
      </Sheet>
    );
  }

  if (sent) {
    return (
      <Sheet title={f(s.claim.title, { name })} closeLabel={s.claim.close} onClose={onClose}>
        <View style={styles.thanks} accessibilityLiveRegion="polite">
          <View style={styles.thanksDisc}>
            <Clock color={colors.signatureStrong} size={size.iconLarge + space.xs} strokeWidth={size.stroke} />
          </View>
          <Txt role="headline" center>
            {s.claim.thanksTitle}
          </Txt>
          <Txt color="textMuted" center>
            {s.claim.thanksBody}
          </Txt>
        </View>
        <Button label={s.claim.done} onPress={onClose} />
      </Sheet>
    );
  }

  return (
    <Sheet title={f(s.claim.title, { name })} closeLabel={s.claim.close} onClose={onClose}>
      <Txt color="textMuted">{s.claim.intro}</Txt>

      <Field label={s.claim.message} optional aside={`${message.length} / ${MESSAGE_MAX}`}>
        <TextInput
          value={message}
          onChangeText={setMessage}
          onFocus={() => setFocused('message')}
          onBlur={() => setFocused(null)}
          placeholder={s.claim.messagePlaceholder}
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={s.claim.message}
          multiline
          maxLength={MESSAGE_MAX}
          selectionColor={colors.primary}
          style={inputStyle(focused === 'message', null, true)}
        />
      </Field>

      <Field label={s.claimCode.field} optional hint={s.claimCode.fieldHint}>
        <TextInput
          value={code}
          onChangeText={setCode}
          onFocus={() => setFocused('code')}
          onBlur={() => setFocused(null)}
          placeholder={s.claimCode.placeholder}
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel={s.claimCode.field}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={20}
          selectionColor={colors.primary}
          // Letters and digits from the poster read left to right in Arabic too.
          style={[inputStyle(focused === 'code'), styles.ltr]}
        />
      </Field>

      <Field label={s.claim.proof} optional hint={s.claim.proofNote}>
        <ProofPicker value={proof} onChange={setProof} />
      </Field>

      {error ? <Notice>{error}</Notice> : null}
      <Button label={s.claim.send} onPress={() => void send()} loading={sending} disabled={uploading} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  ltr: {
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  // The thank-you block: white, with a line icon in an amber disc (no pictures). Waiting for
  // the founder's check: a clock on pale amber; "It's yours": a shop on full amber.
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
    backgroundColor: c.signatureSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  thanksDiscOwned: {
    backgroundColor: c.signature,
  },
}));
