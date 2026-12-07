import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Keyboard, PanResponder, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '../../hooks/useAppTheme';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import type { AppTheme } from '../../types/theme.types';
import { MAX_CONTENT_WIDTH } from '../../utils/responsive';

export interface BottomSheetProps {
  /** The heights the sheet rests at, smallest first, in dp: e.g. a peek, half the screen, nearly all of it. */
  snapPoints: readonly number[];
  /** Which of them it rests at now. The screen holds it, so it can open the sheet wider itself. */
  index: number;
  onIndexChange: (index: number) => void;
  /** Always in view, under the grab handle: the sheet is dragged by it. Buttons in it still take taps. */
  header?: ReactNode;
  /** The scrolling body's own content style (gutter, rhythm). */
  contentStyle?: StyleProp<ViewStyle>;
  /** Read to screen readers on the grab handle, e.g. "Resize the panel". A tap on it steps to the next height. */
  handleLabel: string;
  /** Names what the body shows. When it changes, the body starts again from its top. */
  resetKey?: string;
  children: ReactNode;
}

/** No Figma reference: a 40 x 4dp grab handle in a 24dp band, the usual size for one. */
const HANDLE_WIDTH = 40;
const HANDLE_HEIGHT = 4;
const HANDLE_BAND = 24;
const STROKE = 1;
/** A drag starts once a finger has moved this far, more down or up than sideways: less is a tap on the header. */
const DRAG_SLOP = 6;
/** How far ahead a flick is followed, in milliseconds of its speed, when choosing where the sheet comes to rest. */
const FLICK_REACH_MS = 180;

/**
 * A sheet drawn up from the bottom over a full-screen view such as a map, in the app's navy. It rests at the heights
 * in `snapPoints` and is dragged between them by its handle and header; its body scrolls. Opening the keyboard draws
 * it up all the way, so the field being typed in stays in view.
 *
 * The sheet is as tall as its largest height and slides down to show less, so moving it never lays the body out
 * again; the body is padded by the part below the screen, so its end can always be scrolled into view.
 */
export function BottomSheet({ snapPoints, index, onIndexChange, header, contentStyle, handleLabel, resetKey, children }: BottomSheetProps) {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const reduceMotion = useReduceMotion();
  const last = snapPoints.length - 1;
  const tallest = snapPoints[last] ?? 0;
  const at = Math.min(Math.max(index, 0), last);
  /** How far the sheet is slid down at each resting height. */
  const offsets = useMemo(() => snapPoints.map((height) => tallest - height), [snapPoints, tallest]);
  const offset = offsets[at] ?? 0;

  // Lazy state rather than a ref: stable across renders, and readable during render without tripping the rules of React.
  const [slide] = useState(() => new Animated.Value(offset));

  useEffect(() => {
    if (reduceMotion) {
      slide.setValue(offset);
      return;
    }
    const animation = Animated.spring(slide, { toValue: offset, useNativeDriver: true, bounciness: 0, speed: 14 });
    animation.start();
    return () => animation.stop();
  }, [offset, reduceMotion, slide]);

  const body = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    body.current?.scrollTo({ y: 0, animated: false });
  }, [resetKey]);

  useEffect(() => {
    if (at === last) return;
    const subscription = Keyboard.addListener('keyboardDidShow', () => onIndexChange(last));
    return () => subscription.remove();
  }, [at, last, onIndexChange]);

  // Made again when the sheet comes to rest somewhere else, never during a drag: a drag is measured from where it
  // rests (`offset`), by how far the finger has gone.
  const pan = useMemo(() => {
    /** Where a drag of `dy` has the sheet: between all the way up and its smallest height. */
    const draggedTo = (dy: number) => Math.min(Math.max(offset + dy, 0), offsets[0] ?? 0);
    const settle = (dy: number, velocity: number) => {
      const aim = draggedTo(dy) + velocity * FLICK_REACH_MS;
      let nearest = 0;
      offsets.forEach((candidate, i) => {
        if (Math.abs(candidate - aim) < Math.abs(offsets[nearest] - aim)) nearest = i;
      });
      if (nearest === at) {
        // Back to where it was: no prop changes, so the sheet is sent there by hand.
        Animated.spring(slide, { toValue: offset, useNativeDriver: true, bounciness: 0, speed: 14 }).start();
      } else {
        onIndexChange(nearest);
      }
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > DRAG_SLOP && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderGrant: () => {
        slide.stopAnimation();
      },
      onPanResponderMove: (_, gesture) => {
        slide.setValue(draggedTo(gesture.dy));
      },
      onPanResponderRelease: (_, gesture) => settle(gesture.dy, gesture.vy),
      onPanResponderTerminate: (_, gesture) => settle(gesture.dy, 0),
    });
  }, [slide, offset, offsets, at, onIndexChange]);

  return (
    <View style={styles.dock} pointerEvents="box-none">
      <Animated.View style={[styles.sheet, { height: tallest, transform: [{ translateY: slide }] }]}>
        <View {...pan.panHandlers}>
          <Pressable
            onPress={() => onIndexChange(at === last ? 0 : at + 1)}
            accessibilityRole="button"
            accessibilityLabel={handleLabel}
            style={styles.handleBand}
          >
            <View style={styles.handle} />
          </Pressable>
          {header}
        </View>
        <ScrollView
          ref={body}
          style={styles.body}
          // The part of the sheet below the screen's edge: without it the body's end could not be scrolled up into view.
          contentContainerStyle={[contentStyle, { paddingBottom: offset + theme.spacing.lg }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    dock: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      justifyContent: 'flex-end',
      alignItems: 'center',
    },
    sheet: {
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      borderTopLeftRadius: theme.borderRadius.xl,
      borderTopRightRadius: theme.borderRadius.xl,
      borderWidth: STROKE,
      borderBottomWidth: 0,
      borderColor: theme.colors.bubbleStroke,
      backgroundColor: theme.colors.sheetFill,
      overflow: 'hidden',
    },
    handleBand: {
      height: HANDLE_BAND,
      alignItems: 'center',
      justifyContent: 'center',
    },
    handle: {
      width: HANDLE_WIDTH,
      height: HANDLE_HEIGHT,
      borderRadius: HANDLE_HEIGHT / 2,
      backgroundColor: theme.colors.sheetHandle,
    },
    body: {
      flex: 1,
    },
  });
}
