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
      .filter((file) => !file.endsWith(join('ui', 'Alert.tsx')))
      .filter((file) => /import\s*\{[^}]*\bAlert\b[^}]*\}\s*from\s*'react-native'/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});

describe('leaving a screen', () => {
  it('goes through goBack, which still works when the screen was the first page opened on the web', () => {
    const offenders = sources(SRC)
      .filter((file) => !file.endsWith(join('ui', 'nav.ts')))
      .filter((file) => /router\.back\(\)/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));
    expect(offenders).toEqual([]);
  });
});

describe('platform files', () => {
  it('share their twin’s extension, or the bundler silently picks the wrong one', () => {
    // Metro tries each extension in turn, so Alert.ts would win over Alert.web.tsx on the web.
    const files = sources(SRC);
    const mismatched = files
      .filter((f) => /\.(web|android|ios)\.tsx?$/.test(f))
      .filter((f) => {
        const ext = f.endsWith('.tsx') ? '.tsx' : '.ts';
        const base = f.replace(/\.(web|android|ios)\.tsx?$/, '');
        const other = ext === '.tsx' ? '.ts' : '.tsx';
        return files.includes(base + other) && !files.includes(base + ext);
      })
      .map((f) => relative(SRC, f));
    expect(mismatched).toEqual([]);
  });
});
