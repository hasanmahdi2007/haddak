import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, ArrowRight, Camera, ChevronLeft, ChevronRight, ExternalLink, FileText, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { AccessibilityInfo, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Field';
import { IconButton } from '@/components/IconButton';
import { Sheet } from '@/components/Sheet';
import { Txt } from '@/components/Txt';
import { useI18n } from '@/i18n';
import { deleteAccount } from '@/lib/account';
import { useAuth } from '@/lib/auth';
import { legalUrl } from '@/lib/links';
import { useAsync } from '@/lib/useAsync';
import { elevation, makeStyles, radius, size, space, useTheme } from '@/theme';

type LinkIcon = typeof FileText;

/** One row that opens a web page in the browser. */
function PageLink({ icon: Icon, label, url, onFail }: { icon: LinkIcon; label: string; url: string; onFail: () => void }) {
  const { colors } = useTheme();
  const { row } = useI18n();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      // No browser on the phone (a work profile, a kiosk): say so instead of doing nothing.
      onPress={() => Linking.openURL(url).catch(onFail)}
      android_ripple={{ color: colors.surfaceTintStrong }}
      style={({ pressed }) => [styles.link, { flexDirection: row }, pressed ? styles.pressed : null]}
    >
      <View style={styles.rowIcon}>
        <Icon color={colors.text} size={size.icon} strokeWidth={size.stroke} />
      </View>
      <Txt role="bodyStrong" style={styles.flex}>
        {label}
      </Txt>
      <ExternalLink color={colors.textSubtle} size={size.icon} strokeWidth={size.stroke} />
    </Pressable>
  );
}

/** The team's way into street capture: a white card row with a camera square, a hint and a chevron. */
function CaptureLink({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  const { s, row, rtl } = useI18n();
  const styles = useStyles();
  const Chevron = rtl ? ChevronLeft : ChevronRight;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={s.capture.open}
      accessibilityHint={s.capture.openHint}
      onPress={onPress}
      android_ripple={{ color: colors.surfaceTintStrong }}
      style={({ pressed }) => [styles.group, styles.link, { flexDirection: row }, pressed ? styles.pressed : null]}
    >
      <View style={styles.rowIcon}>
        <Camera color={colors.text} size={size.icon} strokeWidth={size.stroke} />
      </View>
      <View style={styles.flex}>
        <Txt role="bodyStrong">{s.capture.open}</Txt>
        <Txt role="label" color="textMuted">
          {s.capture.openHint}
        </Txt>
      </View>
      <Chevron color={colors.textSubtle} size={size.icon} strokeWidth={size.stroke} />
    </Pressable>
  );
}

/**
 * Account and privacy: the privacy policy, the terms, and deleting the account
 * (Google Play requires all three to be reachable in the app).
 */
export default function AccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { dark } = useTheme();
  const { s, row, rtl, mirror } = useI18n();
  const auth = useAuth();
  const styles = useStyles();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  // Street capture (B37) is only for accounts on the team's capture list; the
  // row stays hidden for everyone else (and when the check fails).
  const signedIn = auth.status === 'signedIn';
  const captureAccess = useAsync(
    () => (signedIn ? api.getCaptureAccess() : Promise.resolve(null)),
    [signedIn],
  );
  const canCapture = captureAccess.status === 'ready' && captureAccess.data?.allowed === true;

  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const confirmDelete = async () => {
    setDeleting(true);
    setFailed(false);
    try {
      await deleteAccount();
      setConfirming(false);
      AccessibilityInfo.announceForAccessibility(s.settings.deleted);
      router.replace('/');
    } catch {
      setFailed(true);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={[styles.column, styles.bar, { flexDirection: row }]}>
        <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} />
        <Txt role="headline" accessibilityRole="header" numberOfLines={1} style={styles.flex}>
          {s.settings.title}
        </Txt>
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + space.xxl }]}>
        <View style={[styles.column, styles.sections]}>
          <View style={styles.group}>
            <PageLink
              icon={ShieldCheck}
              label={s.settings.privacyPolicy}
              url={legalUrl('privacy')}
              onFail={() => setLinkFailed(true)}
            />
            <View style={mirror(styles.divider)} />
            <PageLink icon={FileText} label={s.settings.terms} url={legalUrl('terms')} onFail={() => setLinkFailed(true)} />
          </View>
          {linkFailed ? <Notice tone="info">{s.common.linkFailed}</Notice> : null}

          {canCapture ? <CaptureLink onPress={() => router.push('/capture')} /> : null}

          {auth.status === 'signedIn' ? (
            // Deleting sits apart, on its own white card, with a quiet outlined button.
            <View style={styles.danger}>
              <Txt role="title">{s.settings.deleteTitle}</Txt>
              <Txt role="body" color="textMuted">
                {s.settings.deleteBody}
              </Txt>
              <Button
                label={s.settings.deleteAction}
                variant="outline"
                onPress={() => {
                  setFailed(false);
                  setConfirming(true);
                }}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      {confirming ? (
        <Sheet title={s.settings.confirmTitle} closeLabel={s.settings.close} onClose={() => !deleting && setConfirming(false)}>
          <Txt role="body">{s.settings.deleteBody}</Txt>
          <Txt role="body" color="textMuted">
            {s.settings.confirmBody}
          </Txt>
          {failed ? <Notice>{s.settings.failed}</Notice> : null}
          <Button
            label={s.settings.confirmAction}
            variant="danger"
            loading={deleting}
            onPress={() => void confirmDelete()}
          />
          <Button label={s.settings.cancel} variant="tonal" disabled={deleting} onPress={() => setConfirming(false)} />
        </Sheet>
      ) : null}
    </View>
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
  scroll: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  sections: {
    gap: space.xl,
  },
  // A white grouped card, like a settings list.
  group: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    boxShadow: elevation.card,
  },
  link: {
    alignItems: 'center',
    gap: space.md,
    minHeight: size.touch + space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  pressed: {
    backgroundColor: c.surfaceInset,
  },
  // A small grey square with the ink line icon at the start of each row.
  rowIcon: {
    width: size.rowIcon,
    height: size.rowIcon,
    borderRadius: radius.sm,
    backgroundColor: c.surfaceTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Starts where the words start; mirrored in Arabic.
  divider: {
    height: size.hairline,
    marginStart: space.lg + size.rowIcon + space.md,
    backgroundColor: c.divider,
  },
  danger: {
    gap: space.sm,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    boxShadow: elevation.card,
  },
}));
