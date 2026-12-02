import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useFeature } from '../../core/store/settings';
import { useTheme } from '../../core/theme/ThemeProvider';
import { SPACE } from '../../core/theme/typography';
import type { Checkin } from '../../lib/checkin';
import { Button } from '../../ui/Button';
import { Card, SectionHeader } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { toast } from '../../ui/Toast';
import { listCheckins, markRepliesSeen, sendCheckin, type CheckinRow } from './repo';
import { coachName, primaryCoach, useGym, useInGym } from './store';

/** One tap per question, in everyday words. */
const QUESTIONS: { id: string; question: string; options: string[] }[] = [
  { id: 'week', question: 'How did this week go?', options: ['Great', 'Good', 'Okay', 'Hard'] },
  { id: 'plan', question: 'Did you stick to the plan?', options: ['Mostly', 'About half', 'Not much'] },
  { id: 'energy', question: 'Energy', options: ['Low', 'Okay', 'High'] },
  { id: 'hunger', question: 'Hunger', options: ['Low', 'Okay', 'High'] },
  { id: 'sleep', question: 'Sleep', options: ['Poor', 'Okay', 'Good'] },
];

/** The weekly check-in, sent to the member's coach with this week's numbers attached. */
export function CheckinSend({ week, targetKcal, targetProtein }: { week: Checkin; targetKcal: number; targetProtein: number }) {
  const { colors } = useTheme();
  const on = useFeature('trainer');
  const inGym = useInGym();
  const coach = useGym(primaryCoach);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [sent, setSent] = useState<CheckinRow | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!on || !inGym) return;
    listCheckins()
      .then((rows) => {
        const mine = rows.find((r) => r.week_start === week.weekStart) ?? null;
        setSent(mine);
        if (mine) {
          setAnswers(Object.fromEntries(Object.entries(mine.answers).filter(([, v]) => typeof v === 'string')) as Record<string, string>);
          setNote(typeof mine.answers.note === 'string' ? mine.answers.note : '');
        }
        const unseen = rows.filter((r) => r.reply && !r.seen_at).map((r) => r.id);
        markRepliesSeen(unseen).catch(() => {});
      })
      .catch(() => {});
  }, [on, inGym, week.weekStart]);

  if (!on || !inGym) return null;
  const coachFirst = (coach?.name ?? 'your coach').split(' ')[0];

  const send = async () => {
    setBusy(true);
    try {
      const stats = {
        weekStart: week.weekStart,
        weekEnd: week.weekEnd,
        verdict: week.verdict,
        headline: week.headline,
        weeklyChangeKg: week.weeklyChangeKg,
        plannedWeeklyKg: week.plannedWeeklyKg,
        avgKcal: week.avgKcal == null ? null : Math.round(week.avgKcal),
        targetKcal,
        targetProtein,
        daysLogged: week.daysLogged,
        proteinDaysHit: week.proteinDaysHit,
        workouts: week.workouts,
        plannedWorkouts: week.plannedWorkouts,
      };
      await sendCheckin(week.weekStart, { ...answers, note: note.trim() || null }, stats);
      setSent({ id: sent?.id ?? '', week_start: week.weekStart, answers: { ...answers, note }, stats, created_at: new Date().toISOString(), reply: sent?.reply ?? null, replied_by: sent?.replied_by ?? null, replied_at: sent?.replied_at ?? null, seen_at: sent?.seen_at ?? null });
      toast(`Sent to ${coachFirst}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t send. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SectionHeader title={`Send to ${coachFirst}`} />
      {sent?.reply && (
        <Card style={{ marginBottom: SPACE.md }}>
          <Text variant="footnote" tone="secondary">{`${coachName(useGym.getState(), sent.replied_by)?.split(' ')[0] ?? 'Your coach'} replied`}</Text>
          <Text variant="body" style={{ marginTop: 4 }}>
            {sent.reply}
          </Text>
        </Card>
      )}
      <Card>
        <View style={{ gap: SPACE.lg }}>
          {QUESTIONS.map((q) => (
            <View key={q.id} style={{ gap: SPACE.sm }}>
              <Text variant="headline">{q.question}</Text>
              <View style={styles.chips}>
                {q.options.map((o) => (
                  <Chip key={o} label={o} selected={answers[q.id] === o} onPress={() => setAnswers((a) => ({ ...a, [q.id]: o }))} />
                ))}
              </View>
            </View>
          ))}
          <TextField label="Anything for your coach?" value={note} onChangeText={setNote} multiline maxLength={1500} placeholder="A win, a problem, or a question" style={{ minHeight: 72 }} />
          <Text variant="caption" tone="tertiary">
            This week’s weight trend, calories, protein and workouts are added for you.
          </Text>
          <Button title={sent ? 'Update check-in' : 'Send check-in'} onPress={send} loading={busy} disabled={Object.keys(answers).length === 0 && !note.trim()} />
          {sent && (
            <Text variant="footnote" color={colors.success} align="center">
              {`Sent ${new Date(sent.created_at).toLocaleDateString([], { weekday: 'long' })}`}
            </Text>
          )}
        </View>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
