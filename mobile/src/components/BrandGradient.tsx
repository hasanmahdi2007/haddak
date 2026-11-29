import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

interface Props {
  from: string;
  to: string;
  /** `diagonal` runs from the top start corner to the bottom end corner; `across` runs start to end. */
  direction?: 'diagonal' | 'across';
  /** In Arabic the gradient runs from the right, like the reading. */
  rtl?: boolean;
}

/**
 * One of Haddak's brand gradients, filling its parent (which needs `overflow: 'hidden'` and
 * its own corner radius). Only the logo's own blends are used (DESIGN.md, Colour): midnight
 * into deep teal on the hero and the dark banners, aqua into pale aqua on the Jarak AI button.
 * Drawn with react-native-svg, which the app already ships; nothing to install.
 */
export function BrandGradient({ from, to, direction = 'diagonal', rtl = false }: Props) {
  // Each gradient needs its own id on the web, where every SVG shares one document.
  const id = `bg${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [x1, x2] = rtl ? ['1', '0'] : ['0', '1'];
  const y2 = direction === 'diagonal' ? '1' : '0';
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1={x1} y1="0" x2={x2} y2={y2}>
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
