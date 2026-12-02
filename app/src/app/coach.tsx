import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getDb } from '../core/db/database';
import { useQuery } from '../core/db/useQuery';
import { useTheme } from '../core/theme/ThemeProvider';
import { SPACE } from '../core/theme/typography';
import { Avatar } from '../modules/gym/components';
import { listCheckins, listMessages, type CheckinRow, type Message } from '../modules/gym/repo';
import { coachName, primaryCoach, useGym } from '../modules/gym/store';
import { syncNow } from '../modules/gym/sync';
import { Button } from '../ui/Button';
import { Card, SectionHeader } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { ListGroup, ListRow } from '../ui/List';
import { Screen } from '../ui/Screen';
import { Text } from '../ui/Text';
import { Toggle } from '../ui/Toggle';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const ago = (iso: string) => {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
};

/** Everything from the member's coach in one place: messages, the plan, targets and check-ins. */
export default function CoachScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const gym = useGym((s) => s.gym);
  const coach = useGym(primaryCoach);
  const targets = useGym((s) => s.targets);
  const follow = useGym((s) => s.followCoachTargets);
  const unread = useGym((s) => s.unread);
  const account = useGym((s) => s.account);
  const setGym = useGym((s) => s.set);
  const [last, setLast] = useState<Message | null>(null);
  const [checkin, setCheckin] = useState<CheckinRow | null>(null);
  const plan = useQuery(['routines'], () =>
    getDb().getAllSync<{ id: string; name: string; weekdays: string }>("SELECT id, name, weekdays FROM routines WHERE source = 'coach' AND deleted_at IS NULL ORDER BY position, created_at"),
  );

  useFocusEffect(
    useCallback(() => {
      let live = true;
      syncNow();
      Promise.all([listMessages(1), listCheckins()])
        .then(([m, c]) => {
          if (!live) return;
          setLast(m[m.length - 1] ?? null);
          setCheckin(c[0] ?? null);
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, []),
  );

  if (!gym) {
    return (
      <Screen title="Coach" back>
        <Text tone="secondary">Join your gym to talk to your coach.</Text>
        <View style={{ marginTop: SPACE.xl }}>
          <Button title="Join or sign in" onPress={() => router.push('/settings/account')} />
        </View>
      </Screen>
    );
  }

  const title = coach?.name ?? 'Your coaches';
  const first = coach ? coach.name.split(' ')[0] : 'your coach';
  const replier = checkin?.replied_by ? coachName(useGym.getState(), checkin.replied_by) : null;
  const macro = (label: string, v: number | null, unit: string) => (v == null ? null : { label, text: `${v.toLocaleString('en-US')}${unit}` });
  const goals = targets
    ? [macro('Calories', targets.kcal, ''), macro('Protein', targets.protein, ' g'), macro('Carbs', targets.carbs, ' g'), macro('Fat', targets.fat, ' g'), macro('Water', targets.waterMl, ' ml'), macro('Steps', targets.steps, ''), macro('Sessions a week', targets.sessionsPerWeek, '')].filter(
        (x): x is { label: string; text: string } => x != null,
      )
    : [];

  return (
    <Screen title={title} subtitle={gym.name} back>
      <Card index={0} onPress={() => router.push('/messages')}>
        <View style={styles.row}>
          <Avatar name={coach?.name ?? gym.name} size={48} />
          <View style={{ flex: 1 }}>
            <Text variant="headline">{unread.messages > 0 ? `${unread.messages} new message${unread.messages > 1 ? 's' : ''}` : 'Messages'}</Text>
            <Text variant="subhead" tone="secondary" numberOfLines={2}>
              {last ? `${last.sender_id === account?.userId ? 'You: ' : ''}${last.body}` : `Say hello to ${first}.`}
            </Text>
          </View>
          <Icon name="chevronRight" size={18} color={colors.textTertiary} />
        </View>
        <View style={{ marginTop: SPACE.md }}>
          <Button title="Open chat" icon="message" size="md" onPress={() => router.push('/messages')} />
        </View>
      </Card>

      <SectionHeader title="Your plan" />
      {plan.length > 0 ? (
        <ListGroup footer="Your coach can update these. Changes arrive here by themselves.">
          {plan.map((r) => {
            const days = (JSON.parse(r.weekdays || '[]') as number[]).sort().map((d) => DAYS[d]);
            return <ListRow key={r.id} icon="dumbbell" title={r.name} subtitle={days.length ? days.join(', ') : 'Any day'} onPress={() => router.push({ pathname: '/routine', params: { id: r.id } })} />;
          })}
        </ListGroup>
      ) : (
        <Card>
          <Text variant="subhead" tone="secondary">
            {`When ${first} gives you a workout plan, it shows up here and in Train.`}
          </Text>
        </Card>
      )}

      {goals.length > 0 && (
        <>
          <SectionHeader title="Daily targets" />
          <Card>
            <View style={styles.goals}>
              {goals.map((g) => (
                <View key={g.label} style={styles.goal}>
                  <Text variant="caption" tone="secondary">
                    {g.label}
                  </Text>
                  <Text variant="headline" tabular>
                    {g.text}
                  </Text>
                </View>
              ))}
            </View>
            {!!targets?.note && (
              <Text variant="subhead" style={{ marginTop: SPACE.md }}>
                {targets.note}
              </Text>
            )}
            <View style={[styles.follow, { borderTopColor: colors.separator }]}>
              <View style={{ flex: 1 }}>
                <Text variant="body">Use these targets</Text>
                <Text variant="caption" tone="tertiary">
                  Your calories and macros follow your coach
                </Text>
              </View>
              <Toggle
                value={follow}
                onChange={(v) => {
                  setGym({ followCoachTargets: v, appliedTargetsAt: v ? null : useGym.getState().appliedTargetsAt });
                  if (v) syncNow();
                }}
              />
            </View>
          </Card>
        </>
      )}

      <SectionHeader title="Weekly check-in" />
      <Card onPress={() => router.push('/checkin')}>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: colors.accentSoft }]}>
            <Icon name="clipboard" size={20} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="headline">{checkin?.reply ? `${replier?.split(' ')[0] ?? 'Your coach'} replied` : 'Tell your coach how the week went'}</Text>
            <Text variant="subhead" tone="secondary" numberOfLines={3}>
              {checkin?.reply ? checkin.reply : checkin ? `Sent ${ago(checkin.created_at)}` : 'Takes a minute. Your numbers are added for you.'}
            </Text>
          </View>
          <Icon name="chevronRight" size={18} color={colors.textTertiary} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  goals: { flexDirection: 'row', flexWrap: 'wrap', rowGap: SPACE.md },
  goal: { minWidth: '33%', flexGrow: 1, gap: 2 },
  follow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, marginTop: SPACE.lg, paddingTop: SPACE.md, borderTopWidth: StyleSheet.hairlineWidth },
});
