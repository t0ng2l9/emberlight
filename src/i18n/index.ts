import enUS from '../locales/en-US.json';
import zhCN from '../locales/zh-CN.json';

export type LocaleId = 'zh-CN' | 'en-US';

const TABLES: Record<LocaleId, Record<string, string>> = {
  'zh-CN': zhCN,
  'en-US': enUS,
};

let currentLocale: LocaleId = 'zh-CN';

export function getLocale(): LocaleId {
  return currentLocale;
}

export function setLocale(locale: LocaleId): void {
  currentLocale = locale === 'en-US' ? 'en-US' : 'zh-CN';
}

export function t(key: string, params?: Record<string, string | number>): string {
  const raw = TABLES[currentLocale][key] ?? TABLES['zh-CN'][key] ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`,
  );
}

export function getLocaleKeys(locale: LocaleId): string[] {
  return Object.keys(TABLES[locale]).sort();
}
