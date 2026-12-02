import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useSettings } from '../../core/store/settings';
import { useTheme } from '../../core/theme/ThemeProvider';
import { SPACE } from '../../core/theme/typography';
import { GymMark } from '../../modules/gym/components';
import { useGym, type PendingGym } from '../../modules/gym/store';
import { lookUpCode, switchGym } from '../../modules/gym/sync';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Text } from '../../ui/Text';
import { toast } from '../../ui/Toast';
import { Loader } from '../../ui/Loader';

/**
 * A gym's link: /join/<code>. It opens the welcome screen in the gym's colours, ready to join. Someone
 * already signed in is offered the switch instead.
 */
export default function GymLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const setGym = useGym((s) => s.set);
  const [failed, setFailed] = useState<string | null>(null);
  const [found, setFound] = useState<PendingGym | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const gym = await lookUpCode(String(code ?? ''));
        if (!live) return;
        if (!gym) {
          setFailed('This gym link isn’t valid any more. Ask your gym for a new one.');
          return;
        }
        const { account, gym: current } = useGym.getState();
        const { authMode, onboarded } = useSettings.getState();
        if (!account) {
          setGym({ pending: gym });
          // Someone trying the app on their own sees the gym's welcome after they start again from the menu.
          if (authMode === 'none') router.replace('/');
          else setFound(gym);
          return;
        }
        if (current?.id === gym.id) {
          toast(`You’re already in ${gym.name}`);
          router.replace(onboarded ? '/(tabs)' : '/');
          return;
        }
        setFound(gym);
      } catch (e) {
        if (live) setFailed(e instanceof Error ? e.message : 'Couldn’t open this link.');
      }
    })();
    return () => {
      live = false;
    };
  }, [code, router, setGym]);

  const join = () => {
    if (!found) return;
    const { account, gym: current } = useGym.getState();
    if (!account) {
      // Using the app without an account: start again from the gym's welcome. Their logs come along.
      useSettings.getState().set({ authMode: 'none' });
      router.replace('/');
      return;
    }
    Alert.alert(
      current ? `Move to ${found.name}?` : `Join ${found.name}?`,
      current ? `You’ll leave ${current.name}. Your own logs stay with you; messages and plans from ${current.name} are removed.` : 'Your logs stay with you.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: current ? 'Move' : 'Join',
          onPress: async () => {
            try {
              await switchGym(found.joinCode);
              toast(`Welcome to ${found.name}`);
              router.replace('/(tabs)');
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Couldn’t join the gym.');
            }
          },
        },
      ],
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {failed ? (
        <>
          <Text variant="title3" align="center">
            {failed}
          </Text>
          <Button title="Open the app" variant="gray" full={false} onPress={() => router.replace('/')} />
        </>
      ) : found ? (
        <>
          <GymMark name={found.name} brand={found.branding} size={96} />
          <Text variant="title1" align="center">
            {found.name}
          </Text>
          <Button title={useGym.getState().account ? `Join ${found.name}` : 'Continue'} full={false} onPress={join} />
          <Button title="Not now" variant="plain" full={false} onPress={() => router.replace('/')} />
        </>
      ) : (
        <Loader color={colors.text} size={72} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.lg, padding: SPACE.xl },
});
