import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { makeStyles, opacity, size, space } from '@/theme';

import { Txt } from './Txt';

interface Props {
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * A quiet secondary action: signal-blue words in a 48 dp touch target, like "See all" on
 * Home (blue means a link; 5.4:1 on the ground, 5.9:1 on white). Never on an amber block.
 */
export function TextLink({ label, onPress, style }: Props) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.target, pressed ? styles.pressed : null, style]}
    >
      <Txt role="action" color="signal" center>
        {label}
      </Txt>
    </Pressable>
  );
}

const useStyles = makeStyles(() => ({
  target: {
    minHeight: size.touch,
    minWidth: size.touch,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: opacity.pressed,
  },
}));
