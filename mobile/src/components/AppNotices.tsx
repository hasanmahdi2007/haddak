import { FlaskConical, MapPin } from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isMockMode } from '@/api';
import { useServerWaking } from '@/api/serverStatus';
import { useI18n } from '@/i18n';
import { useLocation } from '@/lib/location';
import { elevation, makeStyles, radius, size, space, useTheme } from '@/theme';

import { Button } from './Button';
import { Sheet } from './Sheet';
import { SignalRings } from './SignalRings';
import { TextLink } from './TextLink';
import { Txt } from './Txt';

/**
 * Small app-wide notices, drawn by the root layout (and the Demo data pill by Home).
 */

/**
 * "Waking up the server…": a small white pill at the top (a blue spinner and one
 * line) while a request has waited more than 8 s (the free server sleeping,
 * docs/DEPLOY.md). It never blocks a tap and goes away by itself once the answer comes.
 */
export function ServerWakingNotice() {
  const waking = useServerWaking();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { s, row } = useI18n();
  const styles = useStyles();
  if (!waking) return null;
  return (
    <View style={[styles.wakingFrame, { top: insets.top + space.sm }]} pointerEvents="none">
      <View
        style={[styles.wakingPill, { flexDirection: row }]}
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={s.app.wakingUp}
      >
        <ActivityIndicator size="small" color={colors.signal} />
        <Txt role="label" style={styles.wakingText}>
          {s.app.wakingUp}
        </Txt>
      </View>
    </View>
  );
}

/**
 * "Demo data": an outlined pill shown whenever the app runs on built-in fake data
 * (no EXPO_PUBLIC_API_URL), so nobody mistakes the made-up businesses for real ones.
 * Draws nothing against the real backend.
 */
export function DemoDataPill() {
  const { colors } = useTheme();
  const { s, row } = useI18n();
  const styles = useStyles();
  if (!isMockMode) return null;
  return (
    <View style={[styles.demoPill, { flexDirection: row }]} accessible accessibilityLabel={s.app.demoDataLabel}>
      <FlaskConical color={colors.textMuted} size={size.iconSmall} strokeWidth={size.lineBold} />
      <Txt role="badge" color="textMuted">
        {s.app.demoData}
      </Txt>
    </View>
  );
}

/**
 * The short "why we ask" card before the phone's own location dialog, on the
 * first launch only (src/lib/location.tsx decides when). "Allow" shows the
 * phone's dialog; "Not now" (or closing) searches around Haret Hreik, and the
 * "Use my location" chip on Home can ask later.
 */
export function LocationIntroSheet() {
  const location = useLocation();
  const { colors } = useTheme();
  const { s, end, alignStart } = useI18n();
  const styles = useStyles();
  if (!location.intro) return null;
  return (
    <Sheet title={s.locationIntro.title} closeLabel={s.locationIntro.close} onClose={location.skip}>
      <View style={styles.introBlock}>
        {/* Haddak's signal rings spreading from the block's top end corner: "next to you". */}
        <SignalRings
          size={size.stateRings}
          color={colors.lineOnSurface}
          style={[styles.introRings, end(-size.stateRings / 3)]}
        />
        <View style={[styles.introIcon, { alignSelf: alignStart }]}>
          <MapPin color={colors.onSignal} size={size.icon} strokeWidth={size.lineBold} />
        </View>
        <Txt role="bodyLarge" color="onAccent">
          {s.locationIntro.body}
        </Txt>
      </View>
      <Button label={s.locationIntro.allow} onPress={location.allow} />
      <TextLink label={s.locationIntro.notNow} onPress={location.skip} style={styles.introLater} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  wakingFrame: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    alignItems: 'center',
  },
  // Small and quiet: it takes no taps (pointerEvents none), so it needs no 48 dp target.
  wakingPill: {
    alignItems: 'center',
    gap: space.sm,
    maxWidth: size.maxContent,
    minHeight: size.segment,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
    borderWidth: size.hairline,
    borderColor: c.border,
    boxShadow: elevation.float,
  },
  wakingText: {
    flexShrink: 1,
  },
  demoPill: {
    minHeight: size.badge,
    backgroundColor: c.surface,
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: size.hairline,
    borderColor: c.border,
  },
  // A pale-blue info block with ink words, like the Suggest intro: the pin on a signal-blue square.
  introBlock: {
    backgroundColor: c.accent,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: space.lg,
    overflow: 'hidden',
  },
  introRings: {
    position: 'absolute',
    top: -size.stateRings / 3,
  },
  introIcon: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.md,
    backgroundColor: c.signal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  introLater: {
    alignSelf: 'center',
  },
}));
