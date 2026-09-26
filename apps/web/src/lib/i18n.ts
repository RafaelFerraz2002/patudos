import { ptPT } from '@patudos/shared/i18n';

/**
 * Minimal translator for the public web pages (pt-PT only): resolves a dotted key in the
 * shared dictionary and replaces `{{var}}` placeholders. Missing keys return the key itself,
 * like i18next, so a typo is visible on the page instead of crashing it.
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  let node: unknown = ptPT;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object' || !(part in node)) return key;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? interpolate(node, vars) : key;
}

/** Replaces `{{var}}` placeholders; unknown ones are left as they are. */
export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}
