import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { useFeature } from '../../core/store/settings';
import { useTheme } from '../../core/theme/ThemeProvider';
import { RADIUS, SPACE } from '../../core/theme/typography';
import { textOn } from '../../lib/color';
import { Card } from '../../ui/Card';
import { Icon, type IconName } from '../../ui/Icon';
import { PressableScale } from '../../ui/PressableScale';
import { Text } from '../../ui/Text';
import { listFeed, type Post } from './repo';
import { primaryCoach, useGym, useInGym, type GymBrand } from './store';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || 'G';

/** The gym's logo, or its initials on its own colour. */
export function GymMark({ name, brand, size = 56 }: { name: string; brand?: GymBrand; size?: number }) {
  const { colors } = useTheme();
  const [broken, setBroken] = useState(false);
  const bg = brand?.primary ?? colors.accent;
  if (brand?.logo_url && !broken) {
    return <Image source={{ uri: brand.logo_url }} onError={() => setBroken(true)} style={{ width: size, height: size, borderRadius: size * 0.24 }} resizeMode="cover" accessibilityLabel={`${name} logo`} />;
  }
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size * 0.24, backgroundColor: bg }]}>
      <Text weight="bold" color={textOn(bg)} style={{ fontSize: size * 0.38, lineHeight: size * 0.46 }}>
        {initials(name)}
      </Text>
    </View>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accentSoft }]}>
      <Text weight="semibold" color={colors.accent} style={{ fontSize: size * 0.4, lineHeight: size * 0.5 }}>
        {initials(name)}
      </Text>
    </View>
  );
}

/** A large tick box with its sentence, easy to hit and to read. */
export function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <PressableScale feedback="selection" scaleTo={0.99} onPress={() => onChange(!checked)} accessibilityRole="checkbox" accessibilityState={{ checked }} style={styles.checkRow}>
      <View style={[styles.box, { borderColor: checked ? colors.accent : colors.textTertiary, backgroundColor: checked ? colors.accent : 'transparent' }]}>
        {checked && <Icon name="check" size={16} color={colors.onAccent} strokeWidth={3} />}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </PressableScale>
  );
}

function Badge({ count }: { count: number }) {
  const { colors } = useTheme();
  if (count <= 0) return null;
  return (
    <View style={[styles.badge, { backgroundColor: colors.danger }]}>
      <Text variant="caption" weight="bold" color="#FFFFFF">
        {count > 9 ? '9+' : String(count)}
      </Text>
    </View>
  );
}

/** Today: the member's coach, with anything new from them. */
export function CoachTodayCard({ index }: { index: number }) {
  const router = useRouter();
  const { colors } = useTheme();
  const on = useFeature('trainer');
  const inGym = useInGym();
  const coach = useGym(primaryCoach);
  const unread = useGym((s) => s.unread);
  const targets = useGym((s) => s.targets);
  if (!on || !inGym) return null;
  const name = coach?.name ?? 'Your coaches';
  const line =
    unread.messages > 0
      ? `${unread.messages} new message${unread.messages > 1 ? 's' : ''}`
      : unread.replies > 0
        ? 'Replied to your check-in'
        : targets?.note
          ? targets.note
          : 'Message your coach or send your weekly check-in';
  return (
    <Card index={index} onPress={() => router.push('/coach')}>
      <View style={styles.row}>
        <View>
          <Avatar name={name} size={44} />
          <View style={styles.badgeSpot}>
            <Badge count={unread.messages + unread.replies} />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="headline" numberOfLines={1}>
            {name}
          </Text>
          <Text variant="subhead" tone={unread.messages + unread.replies > 0 ? 'primary' : 'secondary'} numberOfLines={2}>
            {line}
          </Text>
        </View>
        <Icon name="chevronRight" size={18} color={colors.textTertiary} />
      </View>
    </Card>
  );
}

const KIND: Record<Post['kind'], { label: string; icon: IconName }> = {
  news: { label: 'News', icon: 'bell' },
  event: { label: 'Event', icon: 'calendar' },
  competition: { label: 'Competition', icon: 'trophy' },
};

/** Today: the newest thing from the gym. */
export function GymTodayCard({ index }: { index: number }) {
  const router = useRouter();
  const { colors } = useTheme();
  const on = useFeature('gym');
  const inGym = useInGym();
  const gym = useGym((s) => s.gym);
  const unread = useGym((s) => s.unread.posts);
  const [post, setPost] = useState<Post | null>(null);

  useEffect(() => {
    if (!on || !inGym) return;
    let live = true;
    listFeed()
      .then((posts) => live && setPost(posts[0] ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [on, inGym, unread]);

  if (!on || !inGym || !gym) return null;
  return (
    <Card index={index} onPress={() => router.push('/gym')}>
      <View style={styles.row}>
        <View>
          <GymMark name={gym.name} brand={gym.branding} size={44} />
          <View style={styles.badgeSpot}>
            <Badge count={unread} />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="footnote" tone="secondary" numberOfLines={1}>
            {post ? `${gym.name} · ${KIND[post.kind].label}` : gym.name}
          </Text>
          <Text variant="headline" numberOfLines={2}>
            {post ? post.title : 'News, events and the leaderboard'}
          </Text>
        </View>
        <Icon name="chevronRight" size={18} color={colors.textTertiary} />
      </View>
    </Card>
  );
}

export const postKind = KIND;

/** Progress: the gym leaderboard. */
export function GymBoardCard() {
  const router = useRouter();
  const { colors } = useTheme();
  const on = useFeature('gym');
  const inGym = useInGym();
  const joined = useGym((s) => s.prefs?.leaderboard ?? false);
  if (!on || !inGym) return null;
  return (
    <Card onPress={() => router.push({ pathname: '/gym', params: { tab: 'board' } })}>
      <View style={styles.row}>
        <View style={[styles.iconCircle, { backgroundColor: colors.fill }]}>
          <Icon name="trophy" size={18} color={colors.text} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="headline">Gym leaderboard</Text>
          <Text variant="footnote" tone="secondary">
            {joined ? 'See where you stand this week' : 'Compare with others at your gym'}
          </Text>
        </View>
        <Icon name="chevronRight" size={18} color={colors.textTertiary} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  iconCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.md, paddingVertical: SPACE.sm },
  box: { width: 26, height: 26, borderRadius: RADIUS.sm, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  badgeSpot: { position: 'absolute', top: -4, right: -6 },
});
