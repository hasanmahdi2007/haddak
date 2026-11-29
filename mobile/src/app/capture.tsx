import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, ArrowRight, Camera, CircleCheck, KeyRound, LogIn, MapPin, RefreshCw } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Image, KeyboardAvoidingView, Platform, ScrollView, Share, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, ApiError, type CaptureResult } from '@/api';
import { Button } from '@/components/Button';
import { CategoryPicker } from '@/components/CategoryPicker';
import { Field, Notice, useInputStyle } from '@/components/Field';
import { IconButton } from '@/components/IconButton';
import { Skeleton } from '@/components/Skeleton';
import { StateView } from '@/components/StateView';
import { Txt } from '@/components/Txt';
import { useI18n } from '@/i18n';
import { requireSignIn, useAuth } from '@/lib/auth';
import { cleanPhone, PHONE_EXAMPLE, PHONE_PATTERN } from '@/lib/phone';
import { withTimeout } from '@/lib/timeout';
import { uploadImage } from '@/lib/upload';
import { useAsync } from '@/lib/useAsync';
import { elevation, makeStyles, radius, size, space, useTheme } from '@/theme';

/** Give up on a GPS fix after this long; "Pin again" tries once more. */
const PIN_TIMEOUT_MS = 15000;
/** After Save, wait at most this long for a sign photo still uploading; then save without it. */
const PHOTO_WAIT_MS = 20000;

type Pin =
  | { state: 'locating' }
  | { state: 'ready'; lat: number; lng: number; accuracyM: number }
  | { state: 'failed' };

/** The sign photo: shown at once, uploaded in the background while the rest is typed. */
interface SignPhoto {
  uri: string;
  /** Resolves to the signed link, or null when the upload failed (the shop is saved anyway). */
  upload: Promise<string | null>;
  state: 'uploading' | 'done' | 'error';
}

/**
 * Street capture (B37, docs/LAUNCH_PLAYBOOK.md F2.2). For the founder and the
 * student captains only: the backend checks the signed-in account against its
 * capture list (no secret in the app). One shop in about 30 seconds: photo of
 * the sign, the GPS sets the pin, the name and phone from the sign, the
 * category (kept for the next shop, as a street is often one trade). Saving
 * either adds a new listing or puts the phone on the listing that was already
 * there; then the claim poster with its one-time code is one tap away.
 */
export default function CaptureScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { dark } = useTheme();
  const { s, row, rtl } = useI18n();
  const styles = useStyles();
  const auth = useAuth();
  const signedIn = auth.status === 'signedIn';
  const access = useAsync(() => (signedIn ? api.getCaptureAccess() : Promise.resolve(null)), [signedIn]);

  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  let body;
  if (auth.status === 'loading' || (signedIn && access.status === 'loading')) {
    body = (
      <View style={styles.page} accessible accessibilityLabel={s.capture.checking}>
        <Skeleton height={size.tile * 2} round={radius.lg} />
        <Skeleton height={space.xxxl} round={radius.pill} />
        <Skeleton height={space.xxxl} round={radius.pill} />
      </View>
    );
  } else if (!signedIn) {
    body = (
      <StateView
        icon={LogIn}
        title={s.capture.signInTitle}
        body={s.capture.signInBody}
        actionLabel={s.capture.signIn}
        onAction={() => requireSignIn()}
      />
    );
  } else if (access.status === 'error') {
    body = (
      <StateView
        alert
        icon={RefreshCw}
        title={s.capture.failed}
        body={s.results.errorBody}
        actionLabel={s.common.tryAgain}
        onAction={access.reload}
      />
    );
  } else if (access.data && !access.data.allowed) {
    const userId = access.data.user_id;
    body = (
      <StateView
        icon={KeyRound}
        title={s.capture.notAllowedTitle}
        body={`${s.capture.notAllowedBody}\n${userId}`}
        actionLabel={s.capture.copyId}
        actionVariant="tonal"
        onAction={() => Share.share({ message: userId }).catch(() => undefined)}
      />
    );
  } else {
    body = <CaptureForm />;
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={[styles.column, styles.bar, { flexDirection: row }]}>
        <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} />
        <Txt role="headline" accessibilityRole="header" numberOfLines={1} style={styles.flex}>
          {s.capture.title}
        </Txt>
      </View>
      {body}
    </View>
  );
}

function CaptureForm() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { s, f, row, mirror } = useI18n();
  const styles = useStyles();
  const inputStyle = useInputStyle();
  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [photo, setPhoto] = useState<SignPhoto | null>(null);
  const [cameraProblem, setCameraProblem] = useState(false);
  const [pin, setPin] = useState<Pin>({ state: 'locating' });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  // Kept from shop to shop: a street is often one trade after another.
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [focused, setFocused] = useState<'name' | 'phone' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [count, setCount] = useState(0);

  // Only sets the pin after waiting for the phone, never right away (so it can
  // run from the first render's effect).
  const fixPin = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('no permission');
      // High accuracy: the pin decides which listing nearby is the same shop.
      const position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        PIN_TIMEOUT_MS,
      );
      setPin({
        state: 'ready',
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracyM: Math.round(position.coords.accuracy ?? 0),
      });
    } catch {
      setPin({ state: 'failed' });
    }
  }, []);

  // A pin as soon as the screen opens. fixPin only sets state after awaiting
  // the phone's GPS, so there is no render loop (same pattern as src/lib/location.tsx).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fixPin();
  }, [fixPin]);

  const locate = () => {
    setPin({ state: 'locating' });
    void fixPin();
  };

  const takePhoto = async () => {
    setCameraProblem(false);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setCameraProblem(true);
        return;
      }
      const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (shot.canceled || !shot.assets[0]) return;
      const asset = shot.assets[0];
      // The upload starts now and runs while the name and phone are typed.
      const upload = uploadImage('capture', asset.uri, { width: asset.width, height: asset.height }).then(
        (url) => {
          setPhoto((current) => (current?.uri === asset.uri ? { ...current, state: 'done' } : current));
          return url;
        },
        () => {
          setPhoto((current) => (current?.uri === asset.uri ? { ...current, state: 'error' } : current));
          return null;
        },
      );
      setPhoto({ uri: asset.uri, upload, state: 'uploading' });
      nameRef.current?.focus();
    } catch {
      setCameraProblem(true);
    }
  };

  const cleanedPhone = cleanPhone(phone);
  const ready = name.trim().length > 0 && PHONE_PATTERN.test(cleanedPhone) && categoryId !== null && pin.state === 'ready';

  const save = async () => {
    if (saving) return;
    if (!ready || pin.state !== 'ready' || categoryId === null) {
      setError(f(s.capture.missing, { example: PHONE_EXAMPLE }));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Never blocks on a failed or stuck upload (a weak signal can keep one
      // hanging for minutes): the shop matters more than its photo.
      const photoUrl = photo ? await withTimeout(photo.upload, PHOTO_WAIT_MS).catch(() => null) : null;
      const saved = await api.captureShop({
        name: name.trim(),
        phone: cleanedPhone,
        category_id: categoryId,
        lat: pin.lat,
        lng: pin.lng,
        photo_url: photoUrl,
      });
      setResult(saved);
      setCount((n) => n + 1);
      AccessibilityInfo.announceForAccessibility(outcomeTitle(saved));
    } catch (cause) {
      // The form keeps everything typed, so trying again loses nothing.
      if (cause instanceof ApiError && cause.status === 429) setError(s.capture.rateLimited);
      else if (cause instanceof ApiError && cause.status === 422) setError(f(s.capture.missing, { example: PHONE_EXAMPLE }));
      else setError(s.capture.failed);
    } finally {
      setSaving(false);
    }
  };

  const outcomeTitle = (saved: CaptureResult) =>
    saved.outcome === 'created'
      ? s.capture.createdTitle
      : saved.outcome === 'phone_added'
        ? s.capture.phoneAddedTitle
        : s.capture.alreadyTitle;

  const nextShop = () => {
    setResult(null);
    setPhoto(null);
    setName('');
    setPhone('');
    setError(null);
    // A fresh pin for the next shop: the capturer has walked on.
    locate();
  };

  if (result) {
    const listing = result.provider;
    const changed = result.outcome !== 'already_listed';
    return (
      <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + space.xxl }]}>
        <View style={[styles.result, changed ? styles.resultDone : styles.resultSame]} accessibilityLiveRegion="polite">
          {changed ? (
            <View style={[styles.resultMark, { flexDirection: row }]}>
              <CircleCheck color={colors.signal} size={size.iconLarge} strokeWidth={size.lineBold} />
            </View>
          ) : null}
          <Txt role="headline" color={changed ? 'onAccent' : 'text'}>
            {outcomeTitle(result)}
          </Txt>
          <Txt role="bodyStrong" color={changed ? 'onAccent' : 'text'}>
            {f(s.capture.resultBody, { name: listing.name, area: listing.area_name })}
          </Txt>
          {result.outcome === 'already_listed' ? <Txt color="textMuted">{s.capture.alreadyBody}</Txt> : null}
        </View>
        {result.claim_code ? (
          <Button
            label={s.capture.poster}
            onPress={() =>
              router.push({ pathname: '/poster/[slug]', params: { slug: listing.slug, code: result.claim_code ?? '' } })
            }
          />
        ) : null}
        <Button
          label={s.capture.viewListing}
          variant="tonal"
          onPress={() => router.push({ pathname: '/provider/[id]', params: { id: listing.id } })}
        />
        <Button label={s.capture.next} variant="white" icon={Camera} onPress={nextShop} />
        <Txt role="label" color="textMuted" center>
          {f(s.capture.count, { count: String(count) })}
        </Txt>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.page, { paddingBottom: space.xxl }]}
      >
        {/* The sign: one big target to open the camera, then the picture with Retake. */}
        <View style={styles.block}>
          <View style={[styles.blockHead, { flexDirection: row }]}>
            <View style={styles.blockIcon}>
              <Camera color={colors.signal} size={size.iconSmall} strokeWidth={size.lineBold} />
            </View>
            <Txt role="title" accessibilityRole="header" style={styles.flex}>
              {s.capture.photo}
            </Txt>
          </View>
          {photo ? (
            <>
              <Image
                source={{ uri: photo.uri }}
                style={styles.photo}
                accessibilityIgnoresInvertColors
                accessibilityLabel={s.capture.photo}
              />
              {photo.state === 'uploading' ? (
                <Txt role="label" color="textMuted">
                  {s.capture.photoUploading}
                </Txt>
              ) : null}
              {photo.state === 'error' ? <Notice tone="info">{s.capture.photoFailed}</Notice> : null}
              <Button label={s.capture.retakePhoto} icon={Camera} variant="tonal" compact onPress={() => void takePhoto()} />
            </>
          ) : (
            <Button label={s.capture.takePhoto} icon={Camera} large onPress={() => void takePhoto()} />
          )}
          {cameraProblem ? <Notice tone="info">{s.capture.photoNoCamera}</Notice> : null}
        </View>

        {/* The pin: from the phone's GPS, never typed. */}
        <View style={[mirror(styles.pinRow), { flexDirection: row }]}>
          <View style={[styles.blockIcon, pin.state === 'failed' ? styles.blockIconProblem : null]}>
            <MapPin
              color={pin.state === 'failed' ? colors.danger : colors.signal}
              size={size.iconSmall}
              strokeWidth={size.lineBold}
            />
          </View>
          <Txt role="label" color={pin.state === 'failed' ? 'danger' : 'text'} style={styles.flex} accessibilityLiveRegion="polite">
            {pin.state === 'locating'
              ? s.capture.pinLocating
              : pin.state === 'ready'
                ? f(s.capture.pinReady, { metres: String(pin.accuracyM) })
                : s.capture.pinFailed}
          </Txt>
          <Button
            label={s.capture.pinRefresh}
            variant="outline"
            compact
            disabled={pin.state === 'locating'}
            onPress={locate}
          />
        </View>

        <View style={styles.block}>
          <Field label={s.capture.name}>
            <TextInput
              ref={nameRef}
              value={name}
              onChangeText={setName}
              onFocus={() => setFocused('name')}
              onBlur={() => setFocused(null)}
              placeholder={s.capture.namePlaceholder}
              placeholderTextColor={colors.textSubtle}
              accessibilityLabel={s.capture.name}
              maxLength={100}
              returnKeyType="next"
              selectionColor={colors.signal}
              style={inputStyle(focused === 'name')}
            />
          </Field>
          <Field label={s.capture.phone}>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              onFocus={() => setFocused('phone')}
              onBlur={() => setFocused(null)}
              placeholder="+961 70 123 456"
              placeholderTextColor={colors.textSubtle}
              accessibilityLabel={s.capture.phone}
              keyboardType="phone-pad"
              inputMode="tel"
              maxLength={24}
              selectionColor={colors.signal}
              // A phone number reads left to right in Arabic too.
              style={[inputStyle(focused === 'phone'), styles.ltr]}
            />
          </Field>
          <Field label={s.capture.category}>
            <CategoryPicker label={s.capture.category} value={categoryId} onChange={setCategoryId} />
          </Field>
        </View>
      </ScrollView>

      {/* Docked above the keyboard, like every form in the app. */}
      <View style={[styles.dock, { paddingBottom: insets.bottom + space.md }]}>
        {error ? <Notice>{error}</Notice> : null}
        <Button label={saving ? s.capture.saving : s.capture.save} onPress={() => void save()} loading={saving} />
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  screen: {
    flex: 1,
    backgroundColor: c.background,
  },
  column: {
    width: '100%',
    maxWidth: size.maxContent,
    alignSelf: 'center',
  },
  bar: {
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingTop: space.xs,
    paddingBottom: space.sm,
  },
  flex: {
    flex: 1,
  },
  page: {
    width: '100%',
    maxWidth: size.maxContent,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    gap: space.md,
  },
  // White cards on the ground, one per topic, like the business form.
  block: {
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  blockHead: {
    alignItems: 'center',
    gap: space.md,
  },
  // The topic's line icon on a small pale-blue square, as in the business form.
  blockIcon: {
    width: size.sectionIcon,
    height: size.sectionIcon,
    borderRadius: radius.sm,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockIconProblem: {
    backgroundColor: c.dangerSoft,
  },
  photo: {
    width: '100%',
    aspectRatio: 1 / size.capturePhotoRatio,
    borderRadius: radius.md,
    backgroundColor: c.surfaceInset,
  },
  pinRow: {
    alignItems: 'center',
    gap: space.md,
    paddingStart: space.md,
    paddingEnd: space.sm,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  ltr: {
    writingDirection: 'ltr',
    textAlign: 'left',
  },
  dock: {
    width: '100%',
    maxWidth: size.maxContent,
    alignSelf: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: c.surface,
    borderTopWidth: size.hairline,
    borderTopColor: c.border,
  },
  // Done: pale blue with a blue check, like the app's other done notices. Nothing changed: a plain white card.
  result: {
    gap: space.sm,
    padding: space.xl,
    borderRadius: radius.sheet,
  },
  resultMark: {
    marginBottom: space.xs,
  },
  resultDone: {
    backgroundColor: c.accent,
  },
  resultSame: {
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
}));
