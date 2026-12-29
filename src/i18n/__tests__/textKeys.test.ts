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

it.each(['en', 'fr', 'es', 'ar', 'zh', 'pt', 'de', 'it', 'ja', 'ko'])('has the welcome cards and two-step sign-in in %s', (lng) => {
  const welcome = readFileSync(join(root, 'src/screens/onboarding/WelcomeScreen.tsx'), 'utf8');
  const cards = [...welcome.matchAll(/(?:titleKey|descKey): '(\w+)'/g)].map((m) => `onboarding.screens.welcome.${m[1]}`);
  const signIn = readFileSync(join(root, 'src/screens/auth/MfaChallengeScreen.tsx'), 'utf8');
  const steps = [...signIn.matchAll(/'(auth\.screens\.mfaChallenge\.\w+)'/g)].map((m) => m[1]);

  expect(cards.length).toBeGreaterThan(10);
  expect(steps.length).toBeGreaterThan(5);
  expect(cards.filter((key) => !has(key, lng, ['onboarding']))).toEqual([]);
  expect(steps.filter((key) => !has(key, lng, ['auth']))).toEqual([]);
});
