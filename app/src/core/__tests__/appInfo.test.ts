import appJson from '../../../app.json';
import { APP_ID, APP_LINK, APP_NAME, APP_SCHEME, appLink } from '../appInfo';

describe('app identity', () => {
  it('matches app.json, so links and health-app records point at this app', () => {
    expect(appJson.expo.scheme).toBe(APP_SCHEME);
    expect(appJson.expo.name).toBe(APP_NAME);
    expect(appJson.expo.android.package).toBe(APP_ID);
    expect(appJson.expo.ios.bundleIdentifier).toBe(APP_ID);
  });

  it('builds links on the app scheme', () => {
    expect(APP_LINK).toBe(`${APP_SCHEME}://`);
    expect(appLink('log-food')).toBe(`${APP_SCHEME}://log-food`);
    expect(appLink()).toBe(APP_LINK);
  });
});
