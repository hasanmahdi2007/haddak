import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

// The two d's of the wordmark (Logo.tsx), cut out of its drawing box: 224 x 150 units.
const BOX_X = 248;
const BOX_Y = 50;
const BOX_W = 224;
const BOX_H = 150;

interface Props {
  /** Height in dp; the width follows. */
  height: number;
  /** The first d. */
  color: string;
  /** The second, lit d. Defaults to `color` (a one-colour stamp). */
  lit?: string;
  /** 0 to 1, for a watermark. */
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Haddak's brand mark: the logo's two d's standing side by side, like two neighbours
 * (حدّك, "next to you"), the second one lit. A small stamp in the corner of a banner and
 * a large faint watermark behind its picture. Pure decoration: screen readers skip it.
 */
export function BrandMark({ height, color, lit, opacity = 1, style }: Props) {
  const width = (height * BOX_W) / BOX_H;
  return (
    <View
      style={[{ width, height, opacity }, style]}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={height} viewBox={`${BOX_X} ${BOX_Y} ${BOX_W} ${BOX_H}`}>
        <G fill="none" strokeWidth={26} strokeLinecap="round">
          <Circle cx={298} cy={150} r={37} stroke={color} />
          <Path d="M335 63 V187" stroke={color} />
          <Circle cx={422} cy={150} r={37} stroke={lit ?? color} />
          <Path d="M459 63 V187" stroke={lit ?? color} />
        </G>
      </Svg>
    </View>
  );
}
