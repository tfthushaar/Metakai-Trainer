import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { exportBackup } from '../../core/backup';
import { useSettings } from '../../core/store/settings';
import { SPACE } from '../../core/theme/typography';
import { SHARE_CATEGORIES, type ShareCategory } from '../../lib/gymShare';
import { gymCloud } from '../../modules/gym/api';
import { GymMark } from '../../modules/gym/components';
import { openLegal } from '../../modules/gym/legal';
import { DEFAULT_PREFS, primaryCoach, useGym } from '../../modules/gym/store';
import { deleteMemberAccount, leaveGym, saveName, savePrefs, signOutMember, switchGym, syncNow } from '../../modules/gym/sync';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { ListGroup, ListRow } from '../../ui/List';
import { Screen } from '../../ui/Screen';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { toast } from '../../ui/Toast';
import { Toggle } from '../../ui/Toggle';

const ago = (iso: string | null) => {
  if (!iso) return 'Not yet';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  return new Date(iso).toLocaleString([], { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' });
};

/** The member's gym account: who they are, what they share, and every way out. */
export default function AccountSettings() {
  const router = useRouter();
  const account = useGym((s) => s.account);
  const gym = useGym((s) => s.gym);
  const coach = useGym(primaryCoach);
  const prefs = useGym((s) => s.prefs) ?? DEFAULT_PREFS;
  const sync = useGym((s) => s.sync);
  const gymTheme = useGym((s) => s.gymTheme);
  const follow = useGym((s) => s.followCoachTargets);
  const setGym = useGym((s) => s.set);
  const [name, setName] = useState(account?.name ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (label: string, task: () => Promise<unknown>, done?: string) => {
    setBusy(label);
    try {
      await task();
      if (done) toast(done);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
    }
  };

  if (!gymCloud || !account) {
    return (
      <Screen title="Gym account" back>
        <Text variant="body" tone="secondary">
          Join your gym to keep your data safe in your account, use it on any device, and share your progress with your coach.
        </Text>
        {gymCloud && (
          <View style={{ gap: SPACE.md, marginTop: SPACE.xl }}>
            <Button
              title="Join my gym"
              onPress={() => {
                // What's already logged here comes along into the new account.
                useSettings.getState().set({ authMode: 'none' });
                router.replace('/join');
              }}
            />
            <Button
              title="I already have an account"
              variant="gray"
              onPress={() => {
                useSettings.getState().set({ authMode: 'none' });
                router.replace('/signin');
              }}
            />
          </View>
        )}
        <Button title="Privacy policy" variant="plain" onPress={() => openLegal('privacy')} />
      </Screen>
    );
  }

  const toggleShare = (id: ShareCategory, on: boolean) => {
    const shared = on ? [...new Set([...prefs.shared, id])] : prefs.shared.filter((c) => c !== id);
    run('share', () => savePrefs({ shared }));
  };

  const confirmLeave = () =>
    Alert.alert(`Leave ${gym?.name}?`, 'Your own logs stay in your account. Messages, plans and check-ins from this gym are removed, and its coaches can no longer see your data.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => run('leave', leaveGym, 'You’ve left the gym') },
    ]);

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'Your data is safe in your account. This device is cleared, and signing in again brings it back.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', onPress: () => run('signout', signOutMember) },
    ]);

  const confirmDelete = () =>
    Alert.alert('Delete your account?', 'This permanently deletes your account and everything in it, on our servers and on this device. It can’t be undone. Download your data first if you want a copy.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete forever', style: 'destructive', onPress: () => run('delete', deleteMemberAccount) },
    ]);

  return (
    <Screen title="Gym account" back>
      {gym ? (
        <Card index={0}>
          <View style={styles.row}>
            <GymMark name={gym.name} brand={gym.branding} size={52} />
            <View style={{ flex: 1 }}>
              <Text variant="headline">{gym.name}</Text>
              <Text variant="subhead" tone="secondary">
                {coach ? `Coach: ${coach.name}` : gym.city || 'Your gym'}
              </Text>
            </View>
          </View>
        </Card>
      ) : (
        <Card index={0}>
          <Text variant="headline">You’re not in a gym</Text>
          <Text variant="subhead" tone="secondary" style={{ marginBottom: SPACE.md }}>
            Enter your gym’s code to join. Your logs stay with you.
          </Text>
          <TextField label="Gym code" value={code} onChangeText={(t) => setCode(t.replace(/\s/g, '').toLowerCase())} autoCapitalize="none" autoCorrect={false} placeholder="e.g. ironhouse" />
          <View style={{ marginTop: SPACE.md }}>
            <Button title="Join" onPress={() => run('join', () => switchGym(code), 'Welcome to your gym')} loading={busy === 'join'} disabled={code.length < 4} />
          </View>
        </Card>
      )}

      <ListGroup header="Sync" footer={sync.status === 'error' && sync.error ? sync.error : 'Your logs are saved on this device first, then in your account, so nothing is lost offline.'}>
        <ListRow icon={sync.status === 'error' ? 'cloudOff' : 'cloud'} title={sync.status === 'syncing' ? 'Syncing…' : 'Last synced'} value={sync.status === 'syncing' ? undefined : ago(sync.lastSyncedAt)} />
        <ListRow icon="refresh" title="Sync now" onPress={() => syncNow()} chevron={false} />
      </ListGroup>

      {gym && (
        <ListGroup header="What your coach can see" footer="Your name, age, height and goal are always shared so your coach can help. Turn anything else off at any time.">
          {SHARE_CATEGORIES.map((c) => (
            <ListRow key={c.id} title={c.title} subtitle={c.detail} accessory={<Toggle value={prefs.shared.includes(c.id)} onChange={(v) => toggleShare(c.id, v)} disabled={busy === 'share'} />} />
          ))}
        </ListGroup>
      )}

      <ListGroup
        header="Your cloud copy"
        footer={prefs.backupAll ? 'Everything you log is kept in your account, so it comes back on a new device. Only what you share above reaches your coach.' : 'Only what you share is kept in your account. The rest stays on this device.'}
      >
        <ListRow title="Back up everything" accessory={<Toggle value={prefs.backupAll} onChange={(v) => run('backup', () => savePrefs({ backupAll: v }))} />} />
      </ListGroup>

      {gym && (
        <ListGroup header="Preferences">
          <ListRow title="Follow my coach’s targets" subtitle="Calories, macros and water" accessory={<Toggle value={follow} onChange={(v) => setGym({ followCoachTargets: v, appliedTargetsAt: v ? null : useGym.getState().appliedTargetsAt })} />} />
          <ListRow title={`Use ${gym.name}’s colours`} accessory={<Toggle value={gymTheme} onChange={(v) => setGym({ gymTheme: v })} />} />
          <ListRow title="Gym leaderboard" value={prefs.leaderboard ? 'On' : 'Off'} onPress={() => router.push({ pathname: '/gym', params: { tab: 'board' } })} />
        </ListGroup>
      )}

      <ListGroup header="You">
        <View style={{ padding: SPACE.lg, gap: SPACE.sm }}>
          <TextField label="Your name" value={name} onChangeText={setName} maxLength={60} />
          {name.trim() !== account.name && name.trim().length > 0 && <Button title="Save name" size="sm" full={false} onPress={() => run('name', () => saveName(name), 'Name saved')} />}
        </View>
        <ListRow title="Signed in as" value={account.email.endsWith('@phone.metakai.app') ? `+${account.email.split('@')[0]}` : account.email} />
      </ListGroup>

      <ListGroup header="Your data and rights" footer="You can see, download, correct and delete your data at any time. Your data is stored in India.">
        <ListRow icon="arrowDown" title="Download my data" onPress={() => run('export', () => exportBackup(false), 'Your data is ready')} />
        <ListRow icon="shield" title="Privacy policy" onPress={() => openLegal('privacy')} />
        <ListRow icon="info" title="Terms" onPress={() => openLegal('terms')} />
        <ListRow icon="mail" title="Questions or complaints" subtitle={gym?.privacyContact ?? 'Grievance officer'} onPress={() => (gym?.privacyContact?.includes('@') ? Linking.openURL(`mailto:${gym.privacyContact}`).catch(() => openLegal('grievance')) : openLegal('grievance'))} />
      </ListGroup>

      <ListGroup>
        {gym && <ListRow title={`Leave ${gym.name}`} destructive onPress={confirmLeave} chevron={false} />}
        <ListRow title={busy === 'signout' ? 'Signing out…' : 'Sign out'} onPress={confirmSignOut} chevron={false} />
        <ListRow title={busy === 'delete' ? 'Deleting…' : 'Delete my account'} destructive onPress={confirmDelete} chevron={false} />
      </ListGroup>
      <Text variant="caption" tone="tertiary" align="center" style={{ marginTop: SPACE.lg }}>
        Powered by Metakai
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
});
