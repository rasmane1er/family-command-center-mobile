import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import i18n from '../index';

// A lookup with no text shows its own name on screen, as the welcome page and
// the two-step sign-in screen did.
const root = join(__dirname, '../../..');
const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (name === '__tests__' || name === 'locales') return [];
  return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(name) ? [path] : [];
});
const NAMESPACES = ['common', 'settings', 'dashboard', 'family', 'finance', 'ops', 'ai', 'health', 'auth', 'onboarding'];
const has = (key: string, lng: string, namespaces: string[]) => namespaces.some((ns) => [undefined, 2].some((count) =>
  (i18n.t(key, { lng, ns, fallbackLng: false, fallbackNS: false, returnObjects: true, ...(count ? { count } : {}) } as any) as unknown) !== key));

it('has English text for every lookup written out in a screen', () => {
  const missing: string[] = [];
  for (const file of [...walk(join(root, 'src')), join(root, 'App.tsx')]) {
    const source = readFileSync(file, 'utf8');
    const declared = [...source.matchAll(/useTranslation\(\s*(\[[^\]]*\]|'[^']*')?/g)]
      .flatMap((m) => [...(m[1] ?? "'common'").matchAll(/'([^']+)'/g)].map((x) => x[1]));
    const namespaces = declared.length ? [...declared, 'common'] : NAMESPACES;
    for (const m of source.matchAll(/(?<![\w.])(?:i18n\.)?t\(\s*'((?:\\.|[^'])+)'\s*(\)|,\s*(['"`]|\{[^}]*defaultValue)?)/g)) {
      if (!m[3] && !has(m[1], 'en', namespaces)) missing.push(`${relative(root, file)}: ${m[1]}`);
    }
  }
  expect(missing).toEqual([]);
});

// Everything someone reads between opening the app and reaching the dashboard.
// Comparing the English list with each language also covers lookups that the
// code builds from parts, which the check above can't see.
const english: Record<string, any> = {
  auth: require('../locales/en/auth').default.auth.screens,
  onboarding: require('../locales/en/onboarding').default.onboarding.screens,
  family: { joinFamily: require('../locales/en/family').default.family.screens.joinFamily },
};
const leaves = (node: any, path: string): string[] => Object.entries(node).flatMap(([key, value]) =>
  typeof value === 'object' && value ? leaves(value, `${path}.${key}`) : [`${path}.${key.replace(/_(zero|one|two|few|many|other)$/, '')}`]);

it.each(['en', 'fr', 'es', 'ar', 'zh', 'pt', 'de', 'it', 'ja', 'ko'])('has every sign-in and setup line in %s', (lng) => {
  const missing = Object.entries(english).flatMap(([ns, tree]) =>
    [...new Set(leaves(tree, `${ns}.screens`))].filter((key) => !has(key, lng, [ns])));
  expect(missing).toEqual([]);
});

it('uses a sign-in error message that exists', () => {
  const store = readFileSync(join(root, 'src/store/useAuthStore.ts'), 'utf8');
  const used = [...store.matchAll(/authError\(([^)]*)\)/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]));

  expect(used.length).toBeGreaterThan(10);
  expect(used.filter((key) => !has(`auth.screens.errors.${key}`, 'en', ['auth']))).toEqual([]);
});
