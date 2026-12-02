import type { useRouter } from 'expo-router';

/**
 * Leaves the current screen. On the web a screen can be the first page opened (a reload, or a link
 * from a coach), with nothing to go back to; then it goes Home instead of doing nothing.
 */
export function goBack(router: ReturnType<typeof useRouter>) {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
