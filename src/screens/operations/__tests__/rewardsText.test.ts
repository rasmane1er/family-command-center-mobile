import en from '../../../i18n/locales/en/ops';
import ar from '../../../i18n/locales/ar/_core';
import de from '../../../i18n/locales/de/_core';
import es from '../../../i18n/locales/es/_core';
import fr from '../../../i18n/locales/fr/_core';
import it_ from '../../../i18n/locales/it/_core';
import ja from '../../../i18n/locales/ja/_core';
import ko from '../../../i18n/locales/ko/_core';
import pt from '../../../i18n/locales/pt/_core';
import zh from '../../../i18n/locales/zh/_core';
import { readFileSync } from 'fs';
import { join } from 'path';

const languages: Record<string, any> = { ar, de, es, fr, it: it_, ja, ko, pt, zh };
const english = en.rewards as Record<string, string>;
const blanks = (text: string) => (text.match(/{{\w+}}/g) ?? []).sort();

it.each(Object.keys(languages))('has every rewards text in %s, with the same blanks', (language) => {
  const rewards = languages[language].rewards as Record<string, string>;
  for (const key of Object.keys(english)) {
    expect([key, blanks(rewards[key] ?? 'missing')]).toEqual([key, blanks(english[key])]);
    expect(rewards[key]).toBeTruthy();
  }
});

it('has English text for every key the screen and starter rewards use', () => {
  const source = readFileSync(join(__dirname, '../RewardsScreen.tsx'), 'utf8')
    + readFileSync(join(__dirname, '../../../store/useFamilyStore.ts'), 'utf8');
  const used = [...source.matchAll(/'rewards\.(\w+)'/g)].map((m) => m[1]);
  expect(used.length).toBeGreaterThan(20);
  expect(used.filter((key) => !english[key])).toEqual([]);
});
