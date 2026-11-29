import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { brand } from '@/theme';

// The wordmark's drawing box (assets/brand/haddak-wordmark.svg): 743 x 190 units.
const VIEW_W = 743;
const VIEW_H = 190;

interface Props {
  /** Height in dp; the width follows. */
  height: number;
  /** `light` for white or grey grounds (midnight letters), `dark` for midnight grounds. */
  tone?: 'light' | 'dark';
  /** Read by screen readers. */
  label: string;
}

/**
 * The Haddak wordmark (2026-11-29): "haddak" in one rounded monoline. The two d's stand
 * side by side, like two neighbours (حدّك, "next to you"), and the second one is lit in
 * aqua with a soft glow behind it. Same drawing as assets/brand/haddak-wordmark.svg.
 * Always reads left to right, in both languages, like any logo.
 */
export function Logo({ height, tone = 'light', label }: Props) {
  const width = (height * VIEW_W) / VIEW_H;
  const letters = tone === 'light' ? 'url(#hdk-ink)' : brand.ground;
  const lit = tone === 'light' ? 'url(#hdk-aqua)' : brand.aqua;

  return (
    // The label sits on a plain View: on the web, accessibility props on the drawing itself
    // would leak into the page's markup.
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width, height }}>
      <Svg width={width} height={height} viewBox={`-20 30 ${VIEW_W} ${VIEW_H}`}>
        <Defs>
          <LinearGradient id="hdk-ink" x1="0" y1="0" x2="703" y2="0" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={brand.midnight} />
            <Stop offset="0.55" stopColor={brand.deepTeal} />
            <Stop offset="1" stopColor={brand.teal} />
          </LinearGradient>
          <LinearGradient id="hdk-aqua" x1="0" y1="63" x2="0" y2="200" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={brand.teal} />
            <Stop offset="1" stopColor={brand.aqua} />
          </LinearGradient>
          <RadialGradient id="hdk-glow" cx="0.5" cy="0.5" r="0.5">
            <Stop
              offset="0"
              stopColor={tone === 'light' ? brand.glow : brand.aqua}
              stopOpacity={tone === 'light' ? 0.95 : 0.35}
            />
            <Stop offset="1" stopColor={tone === 'light' ? brand.glow : brand.aqua} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={400} cy={145} rx={190} ry={110} fill="url(#hdk-glow)" />
        <G fill="none" stroke={letters} strokeWidth={26} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M13 63 V187 M13 150 A37 37 0 0 1 87 150 V187" />
          <Circle cx={174} cy={150} r={37} />
          <Path d="M211 113 V187" />
          <Circle cx={298} cy={150} r={37} />
          <Path d="M335 63 V187" />
          <Circle cx={546} cy={150} r={37} />
          <Path d="M583 113 V187" />
          <Path d="M633 63 V187 M633 152 L683 113 M652 138 L688 187" />
        </G>
        <G fill="none" stroke={lit} strokeWidth={26} strokeLinecap="round">
          <Circle cx={422} cy={150} r={37} />
          <Path d="M459 63 V187" />
        </G>
      </Svg>
    </View>
  );
}
