/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * react-native-web's Alert.alert does nothing, which once left every confirmation dead in the web
 * app. Screens must use ui/Alert, which draws its own dialog on the web.
 */
const SRC = join(__dirname, '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('dialogs', () => {
  it('come from ui/Alert, never straight from react-native', () => {
    const offenders = sources(SRC)
      .filter((file) => !file.endsWith(join('ui', 'Alert.ts')))
      .filter((file) => /import\s*\{[^}]*\bAlert\b[^}]*\}\s*from\s*'react-native'/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});
