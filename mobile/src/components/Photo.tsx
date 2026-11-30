import { Image } from 'expo-image';
import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { isAllowedImage } from '@/lib/imageHosts';
import { makeStyles, motion, size, useTheme } from '@/theme';

import { CategoryIcon, useCategoryArt, useCategoryHue } from './CategoryIcon';

interface Props {
  uri: string | null;
  /** Category icon key, drawn in white on the group's colour when there is no photo or it fails to load. */
  fallbackIcon: string;
  /** The provider's category, so the fallback takes its group's colour exactly (else it is found by the icon). */
  categoryId?: number;
  fallbackIconSize?: number;
  /** Describe the photo for screen readers; leave out when it is decorative. */
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A provider photo. Many providers will have none, so the fallback is a designed state:
 * the category's white line icon on its group's solid colour, like the category squares
 * on Home (a neutral slate square when the group is not known yet), or, once the picture set
 * has the category, its picture on a pale wash of that colour. It also sits under
 * a photo while it loads, so the photo fades in over colour, never over grey.
 * Only pictures from our own storage (or still on the phone) are loaded; any other
 * link shows the fallback (src/lib/imageHosts.ts).
 */
export function Photo({ uri, fallbackIcon, categoryId, fallbackIconSize = size.tileIcon, label, style }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const hue = useCategoryHue(fallbackIcon, categoryId);
  const art = useCategoryArt(fallbackIcon, categoryId);
  // With a picture, the colour becomes a pale wash (about 14%, 8-digit hex) behind it.
  const ground = art ? (hue ? `${hue}24` : colors.surfaceTint) : hue;
  const [failed, setFailed] = useState(false);
  const showImage = isAllowedImage(uri) && !failed;

  return (
    <View
      style={[styles.frame, ground ? { backgroundColor: ground } : null, style]}
      accessible={Boolean(label)}
      accessibilityRole={label ? 'image' : undefined}
      accessibilityLabel={label}
    >
      {art ? (
        <Image source={art} contentFit="contain" style={styles.art} accessible={false} />
      ) : (
        <CategoryIcon icon={fallbackIcon} color={colors.onPrimary} size={fallbackIconSize} />
      )}
      {showImage ? (
        <Image
          source={{ uri: uri ?? undefined }}
          style={styles.image}
          contentFit="cover"
          transition={motion.base}
          onError={() => setFailed(true)}
        />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  // The neutral square: a slate tint of the ink, white on it 6:1.
  frame: {
    backgroundColor: c.textSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // The category picture keeps a little air inside the frame.
  art: {
    width: '88%',
    height: '88%',
  },
  image: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
}));
