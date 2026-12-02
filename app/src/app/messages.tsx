import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../core/theme/ThemeProvider';
import { FONT, RADIUS, SPACE } from '../core/theme/typography';
import { listMessages, markMessagesRead, sendMessage, type Message } from '../modules/gym/repo';
import { primaryCoach, useGym } from '../modules/gym/store';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { goBack } from '../ui/nav';
import { Text } from '../ui/Text';
import { toast } from '../ui/Toast';

const POLL_MS = 15_000;

function time(iso: string) {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** The chat with the member's coaches: newest at the bottom, a box to type in, read receipts. */
export default function Messages() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const coach = useGym(primaryCoach);
  const coaches = useGym((s) => s.coaches);
  const me = useGym((s) => s.account?.userId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Message>>(null);

  const load = useCallback(async () => {
    try {
      const rows = await listMessages(200);
      setMessages(rows);
      setLoaded(true);
      if (rows.some((m) => m.sender_id !== me && !m.read_at)) await markMessagesRead();
    } catch (e) {
      setLoaded(true);
      toast(e instanceof Error ? e.message : 'Couldn’t load messages.');
    }
  }, [me]);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, POLL_MS);
      return () => clearInterval(t);
    }, [load]),
  );

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await sendMessage(text);
      setDraft('');
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Message not sent. Try again.');
    } finally {
      setSending(false);
    }
  };

  const nameOf = (id: string) => coaches.find((c) => c.id === id)?.name ?? 'Coach';
  const coachName = coach?.name ?? 'Your coach';
  const newestFirst = [...messages].reverse();

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.bar, { paddingTop: insets.top, borderBottomColor: colors.separator }]}>
        <PressableScale onPress={() => goBack(router)} hitSlop={12} feedback="selection" style={styles.back} accessibilityLabel="Back">
          <Icon name="chevronLeft" size={26} color={colors.accent} strokeWidth={2.4} />
        </PressableScale>
        <Text variant="headline" numberOfLines={1} style={{ flex: 1 }} align="center">
          {coachName}
        </Text>
        <View style={styles.back} />
      </View>
      <FlatList
        ref={list}
        inverted
        data={newestFirst}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: SPACE.lg, paddingTop: SPACE.md, gap: SPACE.sm, flexGrow: 1 }}
        ListFooterComponent={
          <View style={styles.header}>
            <Text variant="title2" align="center">
              {coachName}
            </Text>
            <Text variant="footnote" tone="tertiary" align="center">
              {loaded && messages.length === 0 ? 'No messages yet. Ask a question, share a win, or say hello.' : 'Messages with your coaches'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const mine = item.sender_id === me;
          const several = coaches.length > 1 && !mine;
          return (
            <View style={[styles.bubbleRow, { justifyContent: mine ? 'flex-end' : 'flex-start' }]}>
              <View style={[styles.bubble, { backgroundColor: mine ? colors.accent : colors.surfaceRaised }]}>
                {several && (
                  <Text variant="caption" weight="semibold" color={colors.accent}>
                    {nameOf(item.sender_id)}
                  </Text>
                )}
                <Text variant="body" color={mine ? colors.onAccent : colors.text} selectable>
                  {item.body}
                </Text>
                <Text variant="caption" color={mine ? colors.onAccent : colors.textTertiary} style={{ opacity: 0.8, alignSelf: 'flex-end' }}>
                  {`${time(item.created_at)}${mine && item.read_at ? ' · Seen' : ''}`}
                </Text>
              </View>
            </View>
          );
        }}
      />
      <View style={[styles.composer, { paddingBottom: insets.bottom + SPACE.sm, borderTopColor: colors.separator, backgroundColor: colors.background }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Write a message"
          placeholderTextColor={colors.textTertiary}
          multiline
          maxLength={4000}
          style={[styles.input, { backgroundColor: colors.fill, color: colors.text, fontFamily: FONT.regular }]}
          onKeyPress={(e) => {
            // Enter sends on a computer; Shift+Enter makes a new line.
            const ev = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
            if (Platform.OS === 'web' && ev.key === 'Enter' && !ev.shiftKey) {
              (e as unknown as { preventDefault: () => void }).preventDefault();
              send();
            }
          }}
          accessibilityLabel="Message"
        />
        <PressableScale feedback="light" onPress={send} disabled={!draft.trim() || sending} style={[styles.send, { backgroundColor: draft.trim() ? colors.accent : colors.fill }]} accessibilityLabel="Send">
          <Icon name="send" size={20} color={draft.trim() ? colors.onAccent : colors.textTertiary} />
        </PressableScale>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  header: { gap: 4, paddingVertical: SPACE.xl },
  bubbleRow: { flexDirection: 'row' },
  bubble: { maxWidth: '82%', borderRadius: RADIUS.lg, paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: SPACE.sm, paddingHorizontal: SPACE.md, paddingTop: SPACE.sm, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
