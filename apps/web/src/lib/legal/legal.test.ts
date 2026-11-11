import { describe, expect, it } from 'vitest';
import {
  ALERT_ZONE_FUZZ_BOUNDS_M,
  LEGAL_PATHS,
  LEGAL_VERSION,
  POINT_FUZZ_BOUNDS_M,
  POST_LOCATION_FUZZ_BOUNDS_M,
} from '@patudos/shared';
import { LEGAL_PLACEHOLDERS } from './placeholders';
import { DRAFT_LEGAL_VERSIONS, LEGAL_DRAFT } from './status';
import { privacyPolicy } from './privacy';
import { termsOfUse } from './terms';
import { documentLinks, documentTexts, placeholdersIn } from './text';
import type { LegalDocument } from './types';

const docs: [string, LegalDocument][] = [
  ['privacy', privacyPolicy],
  ['terms', termsOfUse],
];

const fullText = (doc: LegalDocument) => documentTexts(doc).join('\n');
const sectionText = (doc: LegalDocument, id: string) => {
  const section = doc.sections.find((s) => s.id === id);
  if (!section) throw new Error(`no section ${id}`);
  return fullText({ ...doc, title: '', description: '', intro: [], sections: [section] });
};

describe.each(docs)('%s document', (_name, doc) => {
  it('has unique lowercase ASCII section ids', () => {
    const ids = doc.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it('has a heading and content in every section', () => {
    for (const section of doc.sections) {
      expect(section.heading.trim()).not.toBe('');
      expect(section.blocks.length).toBeGreaterThan(0);
    }
  });

  it('has tables whose rows match the columns', () => {
    for (const section of doc.sections)
      for (const block of section.blocks)
        if (block.type === 'table') {
          expect(block.caption.trim()).not.toBe('');
          for (const row of block.rows) expect(row).toHaveLength(block.columns.length);
        }
  });

  it('only links to the legal pages, their anchors or https sites', () => {
    const anchors = {
      [LEGAL_PATHS.privacy]: new Set(privacyPolicy.sections.map((s) => s.id)),
      [LEGAL_PATHS.terms]: new Set(termsOfUse.sections.map((s) => s.id)),
    } as Record<string, Set<string>>;
    for (const href of documentLinks(doc)) {
      if (href.startsWith('https://')) continue;
      const [path, hash] = href.split('#');
      expect(Object.keys(anchors)).toContain(path);
      if (hash) expect(anchors[path!]!.has(hash)).toBe(true);
    }
  });

  it('never claims the data stays in the EU', () => {
    expect(fullText(doc)).not.toMatch(/ficam na UE|dados na UE|só na UE|apenas na UE/i);
  });
});

describe('placeholders (decision 184)', () => {
  it('are exactly LEGAL_PLACEHOLDERS, no more, no less', () => {
    expect(placeholdersIn(privacyPolicy, termsOfUse)).toEqual([...LEGAL_PLACEHOLDERS].sort());
  });

  // Decision 226: the banner and noindex go only once every placeholder is filled, and the
  // final text never reuses the version draft-time accounts recorded.
  it.runIf(!LEGAL_DRAFT)('are all filled and the version is new once the draft ends', () => {
    expect(LEGAL_PLACEHOLDERS).toHaveLength(0);
    expect(DRAFT_LEGAL_VERSIONS).not.toContain(LEGAL_VERSION);
  });

  it('LEGAL_PLACEHOLDERS has no duplicates', () => {
    expect(new Set(LEGAL_PLACEHOLDERS).size).toBe(LEGAL_PLACEHOLDERS.length);
  });
});

describe('privacy policy', () => {
  const ids = privacyPolicy.sections.map((s) => s.id);

  it('has the sections of the spec, in order', () => {
    expect(ids).toEqual([
      'quem-somos',
      'apagar-conta',
      'dados',
      'publico',
      'localizacao',
      'partilha',
      'transferencias',
      'conservacao',
      'direitos',
      'menores',
      'seguranca',
      'cookies',
      'alteracoes',
    ]);
  });

  it('puts a highlighted deletion section second, naming the app (Play requirement)', () => {
    const section = privacyPolicy.sections[1]!;
    expect(section.id).toBe('apagar-conta');
    expect(section.highlight).toBe(true);
    const text = sectionText(privacyPolicy, 'apagar-conta');
    expect(text).toContain('Patudos');
    expect(text).toContain('[EMAIL DE PRIVACIDADE]');
    expect(text).toMatch(/Perfil → Apagar conta/);
    expect(text).toMatch(/14 dias/);
    expect(text).toMatch(/anonimizad/);
  });

  // Google sign-in (decision 252): a sign-in method, the Google account link and how to delete.
  it('covers "Continuar com o Google": deletion, the data and the third party', () => {
    const deletion = sectionText(privacyPolicy, 'apagar-conta');
    expect(deletion).toMatch(/se entraste com o Google, com a tua conta Google/);
    expect(deletion).toContain('a ligação à tua conta Google');
    expect(deletion).toMatch(/não apaga a tua conta Google/);
    expect(documentLinks(privacyPolicy)).toContain('https://myaccount.google.com/connections');
    const data = sectionText(privacyPolicy, 'dados');
    expect(data).toContain('Conta Google ligada');
    // The ID token carries the photo URL and, for Workspace, the domain (review CODE-5/PROD-7).
    expect(data).toMatch(/fotografia de perfil, que não usamos nem guardamos/);
    expect(data).toMatch(/domínio da organização/);
    expect(data).not.toMatch(/não recebemos a fotografia/);
    // Linking drops a password set before (decision 265) and the email says so.
    expect(data).toMatch(
      /apagamos essa palavra-passe, terminamos as outras sessões e avisamos-te por email/,
    );
    expect(sectionText(privacyPolicy, 'partilha')).toContain('aviso de ligação ao Google');
    expect(data).toMatch(/Se entraste só com o Google, não há palavra-passe/);
    const sharing = sectionText(privacyPolicy, 'partilha');
    expect(sharing).toContain('Iniciar sessão com o Google');
    expect(documentLinks(privacyPolicy)).toContain('https://policies.google.com/privacy');
    expect(sectionText(privacyPolicy, 'transferencias')).toMatch(/início de sessão com o Google/);
  });

  it('names every processor and third party', () => {
    const text = sectionText(privacyPolicy, 'partilha');
    for (const name of [
      'Expo',
      'Firebase Cloud Messaging',
      'Iniciar sessão com o Google',
      'Google Maps',
      'OpenStreetMap',
      'Sentry',
      '[FORNECEDOR DE EMAIL]',
      '[FORNECEDOR DE ALOJAMENTO]',
      '[FORNECEDOR DE ARMAZENAMENTO]',
    ])
      expect(text).toContain(name);
  });

  // Decision 223: the distances come from the API's fuzz parameters (shared), never typed by hand.
  it('states the location fuzz distances the API applies', () => {
    const text = sectionText(privacyPolicy, 'localizacao');
    const tens = (m: number) => Math.round(m / 10) * 10;
    const km1 = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
    expect(text).toContain(
      `entre cerca de ${tens(ALERT_ZONE_FUZZ_BOUNDS_M.min)} e ${tens(ALERT_ZONE_FUZZ_BOUNDS_M.max)} m do local real`,
    );
    expect(text).toContain(
      `entre cerca de ${tens(POST_LOCATION_FUZZ_BOUNDS_M.min)} m e ${km1(POST_LOCATION_FUZZ_BOUNDS_M.max)} km do local real`,
    );
    const points = `${POINT_FUZZ_BOUNDS_M.min} a ${POINT_FUZZ_BOUNDS_M.max} m`;
    expect(text).toContain(points);
    expect(sectionText(privacyPolicy, 'publico')).toContain(points);
    // No other distance in metres than the ones above (and the 100 m grid / 500 m cell).
    const metres = [...text.matchAll(/(\d+) m\b/g)].map((m) => Number(m[1]));
    for (const m of metres) expect([80, 100, 200, 300, 320, 500]).toContain(m);
  });

  it('tells site visitors how their browser location is used', () => {
    const text = sectionText(privacyPolicy, 'localizacao');
    expect(text).toMatch(/No site, a localização só é pedida pelo navegador/);
    expect(text).toMatch(/não é guardada nem registada/);
    expect(sectionText(privacyPolicy, 'dados')).toContain('Localização do navegador');
  });

  it('names the CNPD and links to it', () => {
    expect(sectionText(privacyPolicy, 'direitos')).toContain('CNPD');
    expect(documentLinks(privacyPolicy)).toContain('https://www.cnpd.pt');
  });

  it('says there is no analytics or advertising and no cookies on the site', () => {
    expect(sectionText(privacyPolicy, 'seguranca')).toMatch(/analítica/);
    expect(sectionText(privacyPolicy, 'cookies')).toMatch(/não usa cookies/);
  });

  it('only states the retention periods the code or the server enforce', () => {
    const text = sectionText(privacyPolicy, 'conservacao');
    const periods = [...text.matchAll(/(\d+)\s*(dias|minutos|meses|anos)/g)].map(
      (m) => `${m[1]} ${m[2]}`,
    );
    // 30 dias: refresh token TTL and HealthReminderLog; 15 minutos: reset code;
    // 14 dias: on-server backups and logs (docs/operacoes.md §3, §8);
    // 7 dias: PhotoCleanupCron margin for unlinked photos (#55).
    expect(new Set(periods)).toEqual(new Set(['30 dias', '15 minutos', '14 dias', '7 dias']));
  });
});

describe('terms of use', () => {
  it('has the sections of the spec, in order', () => {
    expect(termsOfUse.sections.map((s) => s.id)).toEqual([
      'objeto',
      'conta',
      'organizacoes',
      'conduta',
      'conteudo',
      'perdidos-achados',
      'saude',
      'moderacao',
      'fim',
      'responsabilidade',
      'lei',
      'alteracoes',
      'contacto',
    ]);
  });

  it('links to the privacy policy', () => {
    expect(documentLinks(termsOfUse)).toContain(LEGAL_PATHS.privacy);
  });

  it('carries the lost & found and health disclaimers', () => {
    expect(sectionText(termsOfUse, 'perdidos-achados')).toMatch(/não garante/);
    expect(sectionText(termsOfUse, 'perdidos-achados')).toMatch(/recompensa/i);
    expect(sectionText(termsOfUse, 'saude')).toMatch(/não substitui/i);
    expect(sectionText(termsOfUse, 'organizacoes')).toMatch(/não é um aval/i);
  });

  it('names Portuguese law', () => {
    expect(sectionText(termsOfUse, 'lei')).toMatch(/lei portuguesa/);
  });
});
