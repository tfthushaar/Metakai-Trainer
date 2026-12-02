import { Alert as NativeAlert } from 'react-native';

/**
 * Confirmations and notices. Phones use the system dialog. Import Alert from here, never from
 * 'react-native': react-native-web's Alert does nothing, so the web build has its own (Alert.web.tsx).
 */
export const Alert = NativeAlert;

/** Draws web dialogs; phones show system dialogs, so there is nothing to draw. */
export function AlertHost() {
  return null;
}
