import { Sparkles } from 'lucide-react-native';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { makeStyles, radius, size, useTheme } from '@/theme';

/**
 * The Jarak AI mark: a small amber square with an ink sparkle, beside the
 * assistant's name on Home, in its own screen bar, beside its own words and at the
 * centre of the "Looking…" rings. Amber (`signature`) is kept for its four jobs
 * (Jarak AI, Sponsored, offers, Available now). Decorative: the name next to it
 * already says what it is, so screen readers skip it.
 */
export function JarakMark({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.mark, style]} accessible={false} importantForAccessibility="no-hide-descendants">
      <Sparkles color={colors.onSignature} size={size.iconSmall} strokeWidth={size.lineBold} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  mark: {
    width: size.jarakMark,
    height: size.jarakMark,
    borderRadius: radius.sm,
    backgroundColor: c.signature,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
