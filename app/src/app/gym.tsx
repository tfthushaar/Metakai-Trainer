import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '../core/theme/ThemeProvider';
import { RADIUS, SPACE } from '../core/theme/typography';
import { addDays, dateKey, parseDateKey } from '../lib/dates';
import { GymMark, postKind } from '../modules/gym/components';
import { leaderboard, listFeed, markFeedSeen, METRICS, rsvp, type BoardRow, type Metric, type Post } from '../modules/gym/repo';
import { useGym } from '../modules/gym/store';
import { savePrefs } from '../modules/gym/sync';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { Screen } from '../ui/Screen';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { toast } from '../ui/Toast';
import { Toggle } from '../ui/Toggle';

type Tab = 'news' | 'board';
type Period = 'week' | 'month';

const when = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });

function periodRange(p: Period): { from: string; to: string } {
  const today = dateKey();
  if (p === 'week') {
    // Weeks start on Monday.
    const dow = (parseDateKey(today).getDay() + 6) % 7;
    return { from: addDays(today, -dow), to: today };
  }
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

function PostCard({ post, onRsvp, onStandings }: { post: Post; onRsvp: (going: boolean) => void; onStandings: () => void }) {
  const { colors } = useTheme();
  const kind = postKind[post.kind];
  const ended = post.ends_at != null && new Date(post.ends_at) < new Date();
  return (
    <Card>
      <View style={styles.kindRow}>
        <View style={[styles.kind, { backgroundColor: post.kind === 'news' ? colors.fill : colors.accentSoft }]}>
          <Icon name={kind.icon} size={14} color={post.kind === 'news' ? colors.textSecondary : colors.accent} />
          <Text variant="caption" weight="semibold" color={post.kind === 'news' ? colors.textSecondary : colors.accent}>
            {post.pinned ? `${kind.label} · Pinned` : kind.label}
          </Text>
        </View>
        <Text variant="caption" tone="tertiary">
          {day(post.created_at)}
        </Text>
      </View>
      <Text variant="title3" style={{ marginTop: SPACE.sm }}>
        {post.title}
      </Text>
      {post.kind !== 'news' && post.starts_at && (
        <View style={styles.meta}>
          <Icon name="calendar" size={16} color={colors.textSecondary} />
          <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>
            {post.kind === 'competition' && post.ends_at ? `${day(post.starts_at)} – ${day(post.ends_at)}` : when(post.starts_at)}
            {post.location ? ` · ${post.location}` : ''}
          </Text>
        </View>
      )}
      {!!post.body && (
        <Text variant="body" tone="secondary" style={{ marginTop: SPACE.sm }}>
          {post.body}
        </Text>
      )}
      {post.kind === 'event' && !ended && (
        <View style={styles.actions}>
          <Button title={post.i_am_going ? 'You’re going ✓' : 'I’m going'} variant={post.i_am_going ? 'tinted' : 'filled'} size="md" full={false} onPress={() => onRsvp(!post.i_am_going)} />
          {post.going > 0 && (
            <Text variant="footnote" tone="secondary">
              {`${post.going} going`}
            </Text>
          )}
        </View>
      )}
      {post.kind === 'competition' && post.metric && (
        <View style={styles.actions}>
          <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
            {`Ranked by ${METRICS[post.metric].title.toLowerCase()}`}
          </Text>
          <Button title="See standings" variant="gray" size="md" full={false} onPress={onStandings} />
        </View>
      )}
    </Card>
  );
}

function Board({ initial }: { initial: { metric: Metric; from: string; to: string; title: string } | null }) {
  const { colors } = useTheme();
  const prefs = useGym((s) => s.prefs);
  const account = useGym((s) => s.account);
  const [metric, setMetric] = useState<Metric>(initial?.metric ?? 'sessions');
  const [period, setPeriod] = useState<Period>('week');
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  const [name, setName] = useState(prefs?.boardName ?? account?.name.split(' ')[0] ?? '');
  const [custom, setCustom] = useState(initial);
  const joined = prefs?.leaderboard ?? false;

  useEffect(() => {
    let live = true;
    setRows(null);
    const range = custom ?? periodRange(period);
    leaderboard(custom?.metric ?? metric, range.from, range.to)
      .then((r) => live && setRows(r))
      .catch((e) => {
        if (live) {
          setRows([]);
          toast(e instanceof Error ? e.message : 'Couldn’t load the leaderboard.');
        }
      });
    return () => {
      live = false;
    };
  }, [metric, period, custom, joined]);

  const join = async (on: boolean) => {
    try {
      await savePrefs({ leaderboard: on, boardName: name.trim() || null });
      toast(on ? 'You’re on the leaderboard' : 'You’ve left the leaderboard');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t save that.');
    }
  };

  const unit = METRICS[custom?.metric ?? metric].unit;
  return (
    <View style={{ gap: SPACE.md }}>
      {custom ? (
        <Card>
          <Text variant="headline">{custom.title}</Text>
          <Text variant="subhead" tone="secondary">{`${day(custom.from)} – ${day(custom.to)} · ${METRICS[custom.metric].title}`}</Text>
          <View style={{ marginTop: SPACE.md }}>
            <Button title="Back to the weekly board" variant="gray" size="sm" full={false} onPress={() => setCustom(null)} />
          </View>
        </Card>
      ) : (
        <>
          <View style={styles.chips}>
            {(Object.keys(METRICS) as Metric[]).map((m) => (
              <Chip key={m} label={METRICS[m].title} selected={metric === m} onPress={() => setMetric(m)} />
            ))}
          </View>
          <SegmentedControl<Period>
            value={period}
            onChange={setPeriod}
            segments={[
              { value: 'week', label: 'This week' },
              { value: 'month', label: 'This month' },
            ]}
          />
        </>
      )}

      <Card padded={false}>
        {rows == null ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : rows.length === 0 ? (
          <Text variant="subhead" tone="secondary" style={{ padding: SPACE.lg }}>
            Nobody on the board yet. Join in and be the first.
          </Text>
        ) : (
          rows.map((r, i) => (
            <View key={r.member_id} style={[styles.boardRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator }, r.is_me && { backgroundColor: colors.accentSoft }]}>
              <Text variant="headline" tabular style={styles.rank} color={r.rank <= 3 ? colors.accent : colors.textSecondary}>
                {r.rank}
              </Text>
              <Text variant="body" weight={r.is_me ? 'semibold' : 'regular'} style={{ flex: 1 }} numberOfLines={1}>
                {r.is_me ? `${r.name} (you)` : r.name}
              </Text>
              <Text variant="body" tabular weight="semibold">
                {`${Number(r.value).toLocaleString('en-US')} ${unit}`}
              </Text>
            </View>
          ))
        )}
      </Card>

      <Card>
        <View style={styles.joinRow}>
          <View style={{ flex: 1 }}>
            <Text variant="headline">Show me on the leaderboard</Text>
            <Text variant="footnote" tone="secondary">
              Others at your gym see the name below and your totals. Nothing else.
            </Text>
          </View>
          <Toggle value={joined} onChange={join} />
        </View>
        <View style={{ marginTop: SPACE.md }}>
          <TextField label="Name on the board" value={name} onChangeText={setName} maxLength={30} onEndEditing={() => joined && savePrefs({ boardName: name.trim() || null })} placeholder="First name or a nickname" />
        </View>
      </Card>
    </View>
  );
}

/** The gym: news, events and competitions from the staff, and the leaderboard. */
export default function GymScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ tab?: string }>();
  const gym = useGym((s) => s.gym);
  const [tab, setTab] = useState<Tab>(params.tab === 'board' ? 'board' : 'news');
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [standings, setStandings] = useState<{ metric: Metric; from: string; to: string; title: string } | null>(null);

  const load = useCallback(() => {
    listFeed()
      .then((p) => {
        setPosts(p);
        markFeedSeen().catch(() => {});
      })
      .catch((e) => {
        setPosts((prev) => prev ?? []);
        toast(e instanceof Error ? e.message : 'Couldn’t load the feed.');
      });
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!gym) {
    return (
      <Screen title="Gym" back>
        <Text tone="secondary">Join your gym to see its news, events and leaderboard.</Text>
      </Screen>
    );
  }

  const toggleRsvp = async (post: Post, going: boolean) => {
    setPosts((ps) => ps?.map((p) => (p.id === post.id ? { ...p, i_am_going: going, going: p.going + (going ? 1 : -1) } : p)) ?? null);
    try {
      await rsvp(post.id, going);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t save that.');
      load();
    }
  };

  return (
    <Screen title={gym.name} back accessory={<GymMark name={gym.name} brand={gym.branding} size={40} />}>
      <SegmentedControl<Tab>
        value={tab}
        onChange={setTab}
        segments={[
          { value: 'news', label: 'News & events' },
          { value: 'board', label: 'Leaderboard' },
        ]}
      />
      <View style={{ marginTop: SPACE.lg, gap: SPACE.md }}>
        {tab === 'board' ? (
          <Board key={standings ? `${standings.metric}-${standings.from}` : 'weekly'} initial={standings} />
        ) : posts == null ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : posts.length === 0 ? (
          <Card>
            <Text variant="subhead" tone="secondary">
              Nothing from the gym yet. News, events and competitions will show up here.
            </Text>
          </Card>
        ) : (
          posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              onRsvp={(going) => toggleRsvp(p, going)}
              onStandings={() => {
                if (!p.metric || !p.starts_at || !p.ends_at) return;
                const end = p.ends_at.slice(0, 10) < dateKey() ? p.ends_at.slice(0, 10) : dateKey();
                setStandings({ metric: p.metric, from: p.starts_at.slice(0, 10), to: end, title: p.title });
                setTab('board');
              }}
            />
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  kindRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.pill },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: SPACE.sm },
  actions: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, marginTop: SPACE.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  center: { padding: SPACE.xl, alignItems: 'center' },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, paddingHorizontal: SPACE.lg, paddingVertical: 12 },
  rank: { width: 28 },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
});
