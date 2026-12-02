import { Linking, Platform } from 'react-native';

import { MEMBER_APP_URL } from './api';

/** The legal pages ship with the web app (app/public/legal); phones open the published copies. */
export type LegalPage = 'privacy' | 'terms' | 'grievance';

export const legalUrl = (page: LegalPage) => `${Platform.OS === 'web' ? '' : MEMBER_APP_URL}/legal/${page}.html`;

export function openLegal(page: LegalPage) {
  const url = legalUrl(page);
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
  else Linking.openURL(url).catch(() => {});
}
