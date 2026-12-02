import { useState } from 'react';
import { Platform } from 'react-native';

import { exportBackup, pickAndRestoreBackup } from '../../core/backup';
import { ListGroup, ListRow } from '../../ui/List';
import { Screen } from '../../ui/Screen';
import { Text } from '../../ui/Text';
import { toast } from '../../ui/Toast';
import { Toggle } from '../../ui/Toggle';
import { Alert } from '../../ui/Alert';

export default function BackupSettings() {
  const [withPhotos, setWithPhotos] = useState(true);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);

  const doExport = async () => {
    setBusy('export');
    try {
      const { records, photos } = await exportBackup(withPhotos);
      toast(`Backup ready · ${records.toLocaleString('en-US')} records${photos ? `, ${photos} photos` : ''}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not create the backup.');
    } finally {
      setBusy(null);
    }
  };

  const doImport = () =>
    Alert.alert('Restore a backup?', 'Records from the file are merged into this phone. Where both have the same record, the newer one is kept. Your profile, current goal and settings come from the backup.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Choose file',
        onPress: async () => {
          setBusy('import');
          try {
            const result = await pickAndRestoreBackup();
            if (result) toast(`Restored ${result.records.toLocaleString('en-US')} records${result.photos ? ` and ${result.photos} photos` : ''}`);
          } catch (e) {
            toast(e instanceof Error ? e.message : 'Could not restore that file.');
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

  return (
    <Screen title="Backup file" back>
      <Text variant="subhead" tone="secondary">
        A copy of everything you’ve logged, in one file. Signed in to your gym, your data is also kept in your account, so it follows you to any device.
      </Text>

      <ListGroup header="Backup file" footer="Save the file anywhere, such as Files, email or another cloud. Restoring merges it into this device.">
        {Platform.OS !== 'web' && <ListRow title="Include progress photos" accessory={<Toggle value={withPhotos} onChange={setWithPhotos} />} />}
        <ListRow icon="arrowUp" title={busy === 'export' ? 'Preparing…' : 'Export backup file'} onPress={busy ? undefined : doExport} chevron={false} />
        <ListRow icon="arrowDown" title={busy === 'import' ? 'Restoring…' : 'Restore from file'} onPress={busy ? undefined : doImport} chevron={false} />
      </ListGroup>
    </Screen>
  );
}
