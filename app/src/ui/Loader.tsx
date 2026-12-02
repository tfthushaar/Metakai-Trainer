import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';

import { useSettings } from '../core/store/settings';

/**
 * Loading: a barbell whose plates slide on one by one, a small lift, then the plates come off.
 * Drawn in one colour (the theme's text by default) so it suits any gym's look.
 */
const CYCLE_MS = 1800;

function Plate({ t, delay, w, h, k, color }: { t: SharedValue<number>; delay: number; w: number; h: number; k: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const v = t.value - delay;
    return {
      opacity: interpolate(v, [0, 0.18, 0.72, 0.9], [0, 1, 1, 0], Extrapolation.CLAMP),
      transform: [{ scaleY: interpolate(v, [0, 0.18, 0.72, 0.9], [0.3, 1, 1, 0.3], Extrapolation.CLAMP) }],
    };
  });
  return <Animated.View style={[{ width: w * k, height: h * k, borderRadius: 1.5 * k, backgroundColor: color, marginHorizontal: 1 * k }, style]} />;
}

export function Loader({ color, size = 96 }: { color: string; size?: number }) {
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const t = useSharedValue(reduceMotion ? 0.4 : 0);
  const k = size / 120;

  useEffect(() => {
    if (reduceMotion) return;
    t.value = withRepeat(withTiming(1, { duration: CYCLE_MS, easing: Easing.inOut(Easing.ease) }), -1, false);
  }, [reduceMotion, t]);

  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(t.value, [0, 0.3, 0.48, 0.66, 1], [0, 0, -6 * k, 0, 0]) }] }));
  const plates = (side: 'left' | 'right') => {
    const set = [
      { delay: 0.14, w: 4, h: 16 },
      { delay: 0.07, w: 5, h: 22 },
      { delay: 0, w: 5, h: 28 },
    ];
    const ordered = side === 'left' ? set : [...set].reverse();
    return ordered.map((p) => <Plate key={`${side}-${p.h}`} t={t} delay={p.delay} w={p.w} h={p.h} k={k} color={color} />);
  };

  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ width: size, height: 48 * k, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[styles.row, lift]}>
        <View style={[styles.bar, { width: size * 0.9, height: 2 * k, borderRadius: k, backgroundColor: color }]} />
        <View style={styles.row}>{plates('left')}</View>
        <View style={{ width: 2 * k, height: 10 * k, borderRadius: k, backgroundColor: color, marginHorizontal: 2 * k }} />
        <View style={{ width: 32 * k }} />
        <View style={{ width: 2 * k, height: 10 * k, borderRadius: k, backgroundColor: color, marginHorizontal: 2 * k }} />
        <View style={styles.row}>{plates('right')}</View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', alignSelf: 'center' },
});
