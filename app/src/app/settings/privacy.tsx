import { useEffect, useState } from 'react';

import { authenticate, biometricsAvailable } from '../../core/AppLock';
import { useSettings } from '../../core/store/settings';
import { ListGroup, ListRow } from '../../ui/List';
import { Screen } from '../../ui/Screen';
import { toast } from '../../ui/Toast';
import { Toggle } from '../../ui/Toggle';
import { openLegal } from '../../modules/gym/legal';
import { useRouter } from 'expo-router';

export default function Privacy() {
  const appLock = useSettings((s) => s.appLock);
  const set = useSettings((s) => s.set);
  const [available, setAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    biometricsAvailable().then(setAvailable);
  }, []);

  const toggle = async (on: boolean) => {
    // Confirm the user can unlock before turning the lock on, and before turning it off.
    if (await authenticate(on ? 'Confirm to turn on app lock' : 'Confirm to turn off app lock')) set({ appLock: on });
    else toast('Authentication cancelled');
  };

  const router = useRouter();
  return (
    <Screen title="Privacy" back>
      <ListGroup
        footer={
          available === false
            ? 'Set up a fingerprint, face unlock or screen lock on this phone to use app lock.'
            : 'Asks for your fingerprint or face when the app opens, and after 30 seconds in the background.'
        }
      >
        <ListRow title="App lock" icon="user" accessory={<Toggle value={appLock} onChange={toggle} disabled={!available} />} />
      </ListGroup>

      <ListGroup header="Your data" footer="Account data is stored in India (Mumbai). Your coaches see only the categories you share; change that, download your data or delete your account in Gym account.">
        <ListRow title="Saved on this device first" subtitle="Everything you log works offline and is saved here before anything else." />
        <ListRow title="Your gym account" subtitle="Signed in to your gym, your logs are also kept in your account so they follow you to any device." onPress={() => router.push('/settings/account')} />
        <ListRow title="Photos stay on this device" subtitle="Progress photos are kept inside the app. They are never uploaded or shared with your coach." />
        <ListRow title="AI requests" subtitle="Only the meal text or photo you ask AI to read is sent, never your name, profile or weight." />
        <ListRow title="Privacy policy" onPress={() => openLegal('privacy')} />
      </ListGroup>
    </Screen>
  );
}
