import english from './locales/en.json';

export type AppLanguage = 'id' | 'en';
let language: AppLanguage = 'id';
const messages: Record<string, string> = english;

export function getLanguage(): AppLanguage {
  return language;
}

export function setLanguage(value: AppLanguage): void {
  language = value;
}

export function t(text: string | TemplateStringsArray, ...values: unknown[]): string {
  const key = typeof text === 'string'
    ? text
    : text.reduce((result, part, index) => result + (index ? `{${index - 1}}` : '') + part, '');
  const message = language === 'en' ? messages[key] ?? key : key;
  if (typeof text === 'string') return message;
  const result = message.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)] ?? ''));
  return language === 'en'
    ? result.replace(/\b1 (selected )?(files|items|folders|suggestions|(?:task )?history entries)\b/g, (_, qualifier: string | undefined, unit: string) =>
        `1 ${qualifier ?? ''}${unit.endsWith('history entries') ? unit.replace('entries', 'entry') : unit.slice(0, -1)}`)
    : result;
}

/** Translate messages retained in the transfer history after a language change. */
export function localizeMessage(text: string): string {
  if (Object.prototype.hasOwnProperty.call(messages, text)) return t(text);
  for (const [source, translated] of Object.entries(messages)) {
    if (translated === text) return language === 'en' ? text : source;
    if (!source.includes('{')) continue;
    for (const pattern of [source, translated]) {
      const indexes: number[] = [];
      const escaped = pattern.split(/(\{\d+\})/).map((part) => {
        const match = /^\{(\d+)\}$/.exec(part);
        if (match) { indexes.push(Number(match[1])); return '(.*?)'; }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }).join('');
      const match = new RegExp(`^${escaped}$`).exec(text);
      if (!match) continue;
      const values: string[] = [];
      indexes.forEach((index, position) => { values[index] = match[position + 1]; });
      const target = language === 'en' ? translated : source;
      return target.replace(/\{(\d+)\}/g, (_, index: string) => values[Number(index)] ?? '');
    }
  }
  return text;
}
