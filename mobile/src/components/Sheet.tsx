import { X } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n';
import { useReduceMotion } from '@/lib/useReduceMotion';
import { makeStyles, motion, radius, size, space } from '@/theme';

import { IconButton } from './IconButton';
import { Txt } from './Txt';

interface Props {
  title: string;
  /** Read by screen readers on the close button and on the dimmed page behind. */
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A bottom sheet: the page ground with round top corners and a grab handle, rising
 * over a dimmed screen. It holds one small task (write a review, report a listing,
 * share). Back, the X and a tap on the dimmed part all close it. Render it only while
 * it is open. Coming in, the dim fades in (200 ms) while the sheet rises 32 dp and
 * fades up (240 ms, ease-out); under Reduce Motion it is simply there.
 */
export function Sheet({ title, closeLabel, onClose, children }: Props) {
  const insets = useSafeAreaInsets();
  const { row } = useI18n();
  const styles = useStyles();
  const reduce = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: motion.enter,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [progress]);

  // The dim reaches full strength a little before the sheet lands.
  const dim = reduce ? 1 : progress.interpolate({ inputRange: [0, motion.base / motion.enter, 1], outputRange: [0, 1, 1] });
  const rise = reduce ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [space.xxxl, 0] });

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      {/* On Android the window itself shrinks above the keyboard; iOS needs the padding. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.frame}
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: dim }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            onPress={onClose}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + space.lg },
            reduce ? null : { opacity: progress, transform: [{ translateY: rise }] },
          ]}
          accessibilityViewIsModal
        >
          <View style={styles.handle} />
          <View style={[styles.head, { flexDirection: row }]}>
            <Txt role="headline" accessibilityRole="header" style={styles.title}>
              {title}
            </Txt>
            <IconButton icon={X} label={closeLabel} onPress={onClose} style={styles.close} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  frame: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    backgroundColor: c.scrim,
  },
  sheet: {
    width: '100%',
    maxWidth: size.maxContent,
    maxHeight: '92%',
    alignSelf: 'center',
    backgroundColor: c.background,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: space.sm,
  },
  // The grab handle: a short mid-grey bar (3:1, so it reads as something to hold).
  handle: {
    alignSelf: 'center',
    width: size.sheetHandleW,
    height: size.sheetHandleH,
    borderRadius: radius.pill,
    backgroundColor: c.outline,
  },
  head: {
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingTop: space.xs,
  },
  // The title lines up with the content under it (16 from the edge, like the page).
  title: {
    flex: 1,
    paddingHorizontal: space.sm,
  },
  // A white round close on the grey ground, like the white pills on Home.
  close: {
    backgroundColor: c.surface,
  },
  body: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    gap: space.md,
  },
}));
