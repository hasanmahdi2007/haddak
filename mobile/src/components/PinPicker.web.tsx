import { MapPin } from 'lucide-react-native';
import { View } from 'react-native';

import type { Coordinates } from '@/api';
import { useI18n } from '@/i18n';
import { makeStyles, radius, size, space, useTheme } from '@/theme';

import { SignalRings } from './SignalRings';
import { Txt } from './Txt';

interface Props {
  value: Coordinates;
  onChange: (next: Coordinates) => void;
  /** The line under the position; the web build's own line when left out. */
  note?: string;
}

/**
 * Web stand-in for the pin map. `react-native-maps` does not run in a browser,
 * and the web build is only used for screenshots, so this shows the chosen
 * position on a plain block: the ink pin at the centre of Haddak's signal rings
 * ("next to you"). "Use my location" under it still moves the pin.
 */
export function PinPicker({ value, note }: Props) {
  const { colors } = useTheme();
  const { s, f } = useI18n();
  const styles = useStyles();
  const coords = f(s.join.pinCoords, { lat: value.lat.toFixed(5), lng: value.lng.toFixed(5) });

  return (
    <View style={styles.frame} accessible accessibilityLabel={`${s.join.pinLabel} ${coords}`}>
      <View style={styles.stage}>
        <View style={styles.pinWrap}>
          <SignalRings size={size.pinRings} color={colors.lineOnSurface} style={styles.rings} />
          <View style={styles.pin}>
            <MapPin color={colors.onPrimary} size={size.iconLarge} strokeWidth={size.stroke} />
          </View>
        </View>
      </View>
      <View style={styles.words}>
        <Txt role="caption" color="textMuted" ltr center>
          {coords}
        </Txt>
        <Txt role="caption" color="textSubtle" center style={styles.note}>
          {note ?? s.join.pinWeb}
        </Txt>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  frame: {
    height: size.mapPicker,
    borderRadius: radius.lg,
    backgroundColor: c.surfaceInset,
    alignItems: 'center',
    padding: space.lg,
    overflow: 'hidden',
  },
  // The pin sits in the space above the words, the rings centred on it.
  stage: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rings: {
    position: 'absolute',
    top: (size.touch - size.pinRings) / 2,
    left: (size.touch - size.pinRings) / 2,
  },
  words: {
    alignItems: 'center',
    gap: space.xs,
  },
  pinWrap: {
    width: size.touch,
    height: size.touch,
  },
  pin: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: {
    maxWidth: size.measure,
  },
}));
