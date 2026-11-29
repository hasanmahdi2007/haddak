import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { useI18n } from "@/i18n";
import { elevation, makeStyles, radius, size, space, useTheme } from "@/theme";

import { Button, type ButtonVariant } from "./Button";
import { FadeUp } from "./FadeUp";
import { Illustration, type IllustrationName, type Tint } from "./Illustration";
import { TextLink } from "./TextLink";
import { Txt } from "./Txt";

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
  /**
   * A 3D picture instead of the line icon (Fresh design): shown on a big soft tinted
   * disc. Empty and "nothing yet" states use one; errors keep the line icon.
   */
  picture?: IllustrationName;
  /** The tint behind the picture (default pale blue). */
  tint?: Tint;
}

/**
 * Empty, error and "coming soon" states: what happened, why, and one way forward.
 * With a `picture`, a 3D illustration sits on a soft tinted disc; otherwise the blue
 * line icon sits on a white disc with a small yellow dot. An error uses the error
 * colours. The whole state fades up when it appears.
 */
export function StateView({
  icon: Icon,
  title,
  body,
  actionLabel,
  onAction,
  actionVariant = "primary",
  secondaryLabel,
  onSecondary,
  alert = false,
  picture,
  tint = "tintBlue",
}: Props) {
  const { colors } = useTheme();
  const { end } = useI18n();
  const styles = useStyles();
  return (
    <FadeUp style={styles.wrap}>
      <View
        accessibilityRole={alert ? "alert" : undefined}
        style={styles.inner}
      >
        {picture && !alert ? (
          <View style={[styles.pictureDisc, { backgroundColor: colors[tint] }]}>
            <Illustration name={picture} size={size.statePicture} />
          </View>
        ) : (
          <View style={[styles.disc, alert ? styles.discAlert : null]}>
            <Icon
              color={alert ? colors.onDangerSoft : colors.primary}
              size={size.stateIcon}
              strokeWidth={size.stroke}
            />
            {alert ? null : <View style={[styles.dot, end(space.xs)]} />}
          </View>
        )}
        <View style={styles.text}>
          <Txt role="headline" center accessibilityRole="header">
            {title}
          </Txt>
          <Txt color="textMuted" center>
            {body}
          </Txt>
        </View>
        {actionLabel && onAction ? (
          <Button
            label={actionLabel}
            onPress={onAction}
            variant={actionVariant}
            style={styles.action}
          />
        ) : null}
        {secondaryLabel && onSecondary ? (
          <TextLink
            label={secondaryLabel}
            onPress={onSecondary}
            style={styles.secondary}
          />
        ) : null}
      </View>
    </FadeUp>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: {
    paddingHorizontal: space.xxl,
    paddingVertical: space.huge,
  },
  inner: {
    alignItems: "center",
    gap: space.xl,
  },
  pictureDisc: {
    width: size.statePictureDisc,
    height: size.statePictureDisc,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  disc: {
    width: size.stateDisc,
    height: size.stateDisc,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: elevation.card,
  },
  discAlert: {
    backgroundColor: c.dangerSoft,
    boxShadow: "none",
  },
  dot: {
    position: "absolute",
    top: space.xs,
    width: space.lg,
    height: space.lg,
    borderRadius: radius.pill,
    backgroundColor: c.signature,
    borderWidth: size.lineBold,
    borderColor: c.surface,
  },
  text: {
    gap: space.xs,
    maxWidth: size.measure,
  },
  action: {
    alignSelf: "stretch",
    marginTop: space.xs,
  },
  // Pulled up towards the button: the link's own 48 dp box already gives it air.
  secondary: {
    marginTop: -space.md,
  },
}));
