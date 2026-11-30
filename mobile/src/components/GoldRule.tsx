import { View } from 'react-native';

import { useI18n } from '@/i18n';
import { makeStyles, radius, size, space } from '@/theme';

/**
 * A short gold line under a section heading: one of the small golden details that bring the
 * logo's warm glow into the app (founder, 2026-11-30: "add some subtle small yellow golden
 * details"). It sits at the heading's start edge in both languages. Decorative only.
 */
export function GoldRule() {
  const { alignStart } = useI18n();
  const styles = useStyles();
  return (
    <View
      style={[styles.rule, { alignSelf: alignStart }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    />
  );
}

const useStyles = makeStyles((c) => ({
  rule: {
    width: size.goldRule,
    height: size.goldRuleH,
    marginTop: space.xs,
    borderRadius: radius.pill,
    backgroundColor: c.gold,
  },
}));
