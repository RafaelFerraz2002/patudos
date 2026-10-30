import { type Sex } from '@patudos/shared';
import { ptPT } from '@patudos/shared/i18n';

type Vars = Record<string, string | number | undefined> & { context?: string };

/**
 * Minimal translator for the public web pages (pt-PT only): resolves a dotted key in the
 * shared dictionary and replaces `{{var}}` placeholders. Missing keys return the key itself,
 * like i18next, so a typo is visible on the page instead of crashing it. `context` works like
 * i18next's: `key_<context>` when it exists, else `key`.
 */
export function t(key: string, vars?: Vars): string {
  const value = (vars?.context && lookup(`${key}_${vars.context}`)) || lookup(key);
  return value === undefined ? key : interpolate(value, vars);
}

function lookup(key: string): string | undefined {
  let node: unknown = ptPT;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object' || !(part in node)) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

/** `context` for copy about an animal, as in the app (`apps/mobile/src/i18n/sex-context.ts`). */
export function sexContext(sex: Sex | null | undefined): 'male' | 'female' | undefined {
  if (sex === 'FEMALE') return 'female';
  if (sex === 'MALE') return 'male';
  return undefined;
}

/** Replaces `{{var}}` placeholders; unknown ones are left as they are. */
export function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    vars[name] !== undefined ? String(vars[name]) : match,
  );
}
