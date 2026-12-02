import { useRouter } from 'expo-router';

import { clearAllData } from '../../core/db/database';
import { useSettings } from '../../core/store/settings';
import { useTheme } from '../../core/theme/ThemeProvider';
import { ListGroup, ListRow } from '../../ui/List';
import { Screen } from '../../ui/Screen';
import { Text } from '../../ui/Text';
import { Alert } from '../../ui/Alert';

export default function ManageData() {
  const router = useRouter();
  const { colors } = useTheme();
  const setSettings = useSettings((s) => s.set);

  const erase = () =>
    Alert.alert('Erase all data?', 'This removes your profile, goals, logs and photos from this phone. It cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Erase',
        style: 'destructive',
        onPress: async () => {
          clearAllData();
          setSettings({ authMode: 'none', onboarded: false });
        },
      },
    ]);

  return (
    <Screen title="Manage data" back>
      <Text variant="subhead" tone="secondary">
        Your data is kept on this device. Back it up to a file before switching devices.
      </Text>
      <ListGroup header="Backup">
        <ListRow icon="arrowUp" title="Backup file" onPress={() => router.push('/settings/backup')} />
      </ListGroup>
      <ListGroup>
        <ListRow title="Erase all data" destructive onPress={erase} chevron={false} />
      </ListGroup>
    </Screen>
  );
}
