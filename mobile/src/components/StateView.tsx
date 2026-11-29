import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';

import { elevation, makeStyles, radius, size, space, useTheme } from '@/theme';

import { Button, type ButtonVariant } from './Button';
import { FadeUp } from './FadeUp';
import { SignalRings } from './SignalRings';
import { TextLink } from './TextLink';
import { Txt } from './Txt';

interface Props {
  icon: LucideIcon;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  actionVariant?: ButtonVariant;
  /** A second, quieter way forward, drawn as a text link under the button. */
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** Errors are announced to screen readers as alerts and drawn in the error colours. */
  alert?: boolean;
}

/**
 * Empty, error and "coming soon" states: what happened, why, and one way forward.
 * The blue line icon sits on a white disc at the centre of fine signal rings (Haddak's
 * mark); an error uses the error colours and no rings. The state fades up when it appears.
 */
export function StateView({
  icon: Icon,
  title,
  body,
  actionLabel,
  onAction,
  actionVariant = 'primary',
  secondaryLabel,
  onSecondary,
  alert = false,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <FadeUp style={styles.wrap}>
      <View accessibilityRole={alert ? 'alert' : undefined} style={styles.inner}>
        <View style={styles.mark}>
          {alert ? null : <SignalRings size={size.stateRings} color={colors.lineOnSurface} style={styles.rings} />}
          <View style={[styles.disc, alert ? styles.discAlert : null]}>
            <Icon color={alert ? colors.onDangerSoft : colors.signal} size={size.stateIcon} strokeWidth={size.stroke} />
          </View>
        </View>
        <View style={styles.text}>
          <Txt role="headline" center accessibilityRole="header">
            {title}
          </Txt>
          <Txt color="textMuted" center>
            {body}
          </Txt>
        </View>
        {actionLabel && onAction ? (
          <Button label={actionLabel} onPress={onAction} variant={actionVariant} style={styles.action} />
        ) : null}
        {secondaryLabel && onSecondary ? (
          <TextLink label={secondaryLabel} onPress={onSecondary} style={styles.secondary} />
        ) : null}
      </View>
    </FadeUp>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingHorizontal: space.xxl,
    paddingVertical: space.xxxl,
  },
  inner: {
    alignItems: 'center',
    gap: space.lg,
  },
  // The rings are wider than the disc and fade into the page; the box keeps the layout tight.
  mark: {
    width: size.stateRings,
    height: size.stateDisc + space.huge,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rings: {
    position: 'absolute',
  },
  disc: {
    width: size.stateDisc,
    height: size.stateDisc,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: elevation.card,
  },
  discAlert: {
    backgroundColor: c.dangerSoft,
    boxShadow: 'none',
  },
  text: {
    gap: space.xs,
    maxWidth: size.measure,
  },
  action: {
    alignSelf: 'stretch',
    marginTop: space.xs,
  },
  // Pulled up towards the button: the link's own 48 dp box already gives it air.
  secondary: {
    marginTop: -space.md,
  },
}));
