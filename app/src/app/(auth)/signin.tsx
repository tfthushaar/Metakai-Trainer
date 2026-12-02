import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../../core/theme/ThemeProvider';
import { SPACE } from '../../core/theme/typography';
import { useGym } from '../../modules/gym/store';
import { signInMember } from '../../modules/gym/sync';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';

export default function SignIn() {
  const { colors } = useTheme();
  const gymName = useGym((s) => s.pending?.name ?? null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (identifier.trim().length < 5 || password.length < 1) {
      setError('Enter your phone number or email, and your password.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await signInMember(identifier, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t sign in. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Sign in" subtitle={gymName ?? undefined} back>
      <Text variant="body" tone="secondary">
        Use the phone number or email you joined with. Your workouts and logs come back on this device.
      </Text>
      <View style={styles.form}>
        <TextField label="Phone number or email" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username" placeholder="98765 43210" returnKeyType="next" />
        <View>
          <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoComplete="current-password" textContentType="password" onSubmitEditing={submit} returnKeyType="go" />
          <Button title={show ? 'Hide password' : 'Show password'} variant="plain" size="sm" full={false} onPress={() => setShow(!show)} />
        </View>
        {error && (
          <Text variant="subhead" color={colors.danger}>
            {error}
          </Text>
        )}
        <Button title="Sign in" onPress={submit} loading={busy} />
        <Text variant="footnote" tone="tertiary" align="center">
          Forgot your password? Ask your gym or coach to set a new one for you.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACE.lg, marginTop: SPACE.xl },
});
