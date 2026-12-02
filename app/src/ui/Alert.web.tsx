import { useEffect } from 'react';
import { Pressable, StyleSheet, View, type AlertButton, type AlertOptions } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { create } from 'zustand';

import { useTheme } from '../core/theme/ThemeProvider';
import { RADIUS, SPACE } from '../core/theme/typography';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

/**
 * react-native-web's Alert.alert is an empty function, so every confirmation (erase, restore,
 * delete) silently did nothing in the browser. This draws the same dialog inside the app: the same
 * call, the same buttons and styles, Escape or a tap outside for Cancel.
 */
interface Dialog {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
}

const useDialogs = create<{ queue: Dialog[]; next: number }>(() => ({ queue: [], next: 1 }));

function close(id: number, button?: AlertButton) {
  useDialogs.setState((s) => ({ queue: s.queue.filter((d) => d.id !== id) }));
  // Run after the dialog is gone, so a handler that opens another dialog isn't removed with this one.
  if (button?.onPress) setTimeout(() => button.onPress!(), 0);
}

/** What a tap outside or Escape means: the Cancel button, if there is one and dismissing is allowed. */
function dismiss(d: Dialog) {
  if (d.options?.cancelable === false) return;
  const cancel = d.buttons.find((b) => b.style === 'cancel');
  if (!cancel && d.buttons.length > 1) return;
  close(d.id, cancel ?? d.buttons[0]);
  d.options?.onDismiss?.();
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    useDialogs.setState((s) => ({
      next: s.next + 1,
      queue: [...s.queue, { id: s.next, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], options }],
    }));
  },
};

export function AlertHost() {
  const { colors } = useTheme();
  const dialog = useDialogs((s) => s.queue[0]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss(dialog);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog]);

  if (!dialog) return null;
  const stacked = dialog.buttons.length > 2;
  return (
    <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(120)} style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => dismiss(dialog)} accessibilityLabel="Close" />
      <Animated.View
        key={dialog.id}
        entering={ZoomIn.duration(160)}
        role="alertdialog"
        aria-modal
        aria-label={dialog.title}
        style={[styles.card, { backgroundColor: colors.surfaceRaised }]}
      >
        <View style={styles.body}>
          <Text variant="headline" align="center">
            {dialog.title}
          </Text>
          {!!dialog.message && (
            <Text variant="subhead" tone="secondary" align="center">
              {dialog.message}
            </Text>
          )}
        </View>
        <View style={[styles.buttons, { flexDirection: stacked ? 'column' : 'row', borderTopColor: colors.separator }]}>
          {dialog.buttons.map((b, i) => (
            <PressableScale
              key={`${b.text}-${i}`}
              feedback="selection"
              scaleTo={0.98}
              accessibilityRole="button"
              onPress={() => close(dialog.id, b)}
              style={[
                styles.button,
                !stacked && { flex: 1 },
                i > 0 && (stacked ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator } : { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.separator }),
              ]}
            >
              <Text variant="body" weight={b.style === 'cancel' ? 'semibold' : 'medium'} color={b.style === 'destructive' ? colors.danger : colors.accent} align="center">
                {b.text ?? 'OK'}
              </Text>
            </PressableScale>
          ))}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: SPACE.xl, zIndex: 1000 },
  card: { width: '100%', maxWidth: 320, borderRadius: RADIUS.xl, overflow: 'hidden' },
  body: { padding: SPACE.xl, gap: SPACE.sm },
  buttons: { borderTopWidth: StyleSheet.hairlineWidth },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACE.md },
});
