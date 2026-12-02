import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../../core/theme/ThemeProvider';
import { SPACE } from '../../core/theme/typography';
import { CheckRow, GymMark } from '../../modules/gym/components';
import { openLegal } from '../../modules/gym/legal';
import { useGym } from '../../modules/gym/store';
import { joinGym, lookUpCode } from '../../modules/gym/sync';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { Toggle } from '../../ui/Toggle';

/** Joining a gym: one screen, plain words, the fewest fields that work. */
export default function Join() {
  const { colors } = useTheme();
  const pending = useGym((s) => s.pending);
  const setGym = useGym((s) => s.set);
  const [code, setCode] = useState(pending?.joinCode ?? '');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [minor, setMinor] = useState(false);
  const [guardian, setGuardian] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const findGym = async () => {
    setError(null);
    setChecking(true);
    try {
      const gym = await lookUpCode(code);
      if (gym) setGym({ pending: gym });
      else setError('That code doesn’t match a gym. Check it with your gym.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t check the code.');
    } finally {
      setChecking(false);
    }
  };

  const problem = !pending
    ? null
    : name.trim().length < 1
      ? 'Enter your name.'
      : identifier.trim().length < 5
        ? 'Enter your phone number or email.'
        : password.length < 8
          ? 'Use at least 8 characters for your password.'
          : minor && guardian.trim().length < 2
            ? 'Enter your parent or guardian’s name.'
            : !agree
              ? 'Tick the box to agree and join.'
              : null;

  const submit = async () => {
    if (!pending || problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await joinGym({ code: pending.joinCode, name: name.trim(), identifier: identifier.trim(), password, minor, guardian: guardian.trim() });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t join right now. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!pending) {
    return (
      <Screen title="Join your gym" back>
        <Text variant="body" tone="secondary">
          Enter the code your gym gave you. It’s also the last part of your gym’s link.
        </Text>
        <View style={styles.form}>
          <TextField label="Gym code" value={code} onChangeText={(t) => setCode(t.replace(/\s/g, '').toLowerCase())} autoCapitalize="none" autoCorrect={false} placeholder="e.g. ironhouse" onSubmitEditing={findGym} returnKeyType="next" />
          {error && (
            <Text variant="subhead" color={colors.danger}>
              {error}
            </Text>
          )}
          <Button title="Continue" onPress={findGym} loading={checking} disabled={code.length < 4} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title={`Join ${pending.name}`} back>
      <Card>
        <View style={styles.gym}>
          <GymMark name={pending.name} brand={pending.branding} size={48} />
          <View style={{ flex: 1 }}>
            <Text variant="headline">{pending.name}</Text>
            <Text variant="subhead" tone="secondary">
              {pending.trainerName ? `Coach: ${pending.trainerName}` : pending.city || 'Your gym'}
            </Text>
          </View>
        </View>
      </Card>

      <View style={styles.form}>
        <TextField label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" placeholder="First and last name" returnKeyType="next" />
        <TextField
          label="Phone number or email"
          value={identifier}
          onChangeText={setIdentifier}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          placeholder="98765 43210"
          returnKeyType="next"
        />
        <View>
          <TextField
            label="Create a password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            placeholder="At least 8 characters"
            returnKeyType="done"
          />
          <Button title={show ? 'Hide password' : 'Show password'} variant="plain" size="sm" full={false} onPress={() => setShow(!show)} />
        </View>

        <View style={styles.toggleRow}>
          <Text variant="body" style={{ flex: 1 }}>
            I’m under 18
          </Text>
          <Toggle value={minor} onChange={setMinor} />
        </View>
        {minor && (
          <TextField label="Parent or guardian’s name" value={guardian} onChangeText={setGuardian} placeholder="They agree to you joining" />
        )}

        <CheckRow checked={agree} onChange={setAgree}>
          <Text variant="subhead">
            {minor ? 'My parent or guardian and I agree' : 'I agree'} to the{' '}
            <Text variant="subhead" color={colors.accent} onPress={() => openLegal('terms')}>
              Terms
            </Text>{' '}
            and{' '}
            <Text variant="subhead" color={colors.accent} onPress={() => openLegal('privacy')}>
              Privacy Policy
            </Text>
            {`, and to ${pending.name}’s coaches seeing the data I choose to share. I can change this or delete my account at any time.`}
          </Text>
        </CheckRow>

        {error && (
          <Text variant="subhead" color={colors.danger}>
            {error}
          </Text>
        )}
        <Button title="Join" onPress={submit} loading={busy} />
        <Text variant="caption" tone="tertiary" align="center">
          Your data is stored in India. You choose what your coach can see.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACE.lg, marginTop: SPACE.xl },
  gym: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, minHeight: 44 },
});
