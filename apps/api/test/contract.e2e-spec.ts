import { type INestApplication } from '@nestjs/common';
import { type OpenAPIObject } from '@nestjs/swagger';
import {
  adminStatsSchema,
  alertPageSchema,
  alertSchema,
  alertZoneResponseSchema,
  authProvidersSchema,
  authTokensSchema,
  breedSchema,
  commentPageSchema,
  commentSchema,
  adminOrganizationPageSchema,
  adminOrganizationSchema,
  conversationPageSchema,
  conversationSchema,
  createFoundReportResponseSchema,
  createUploadResponseSchema,
  followerPageSchema,
  foundReportPageSchema,
  foundReportSchema,
  healthEntryPageSchema,
  healthEntrySchema,
  healthResponseSchema,
  mapResponseSchema,
  markAlertFoundResponseSchema,
  matchPageSchema,
  messagePageSchema,
  messageSchema,
  nearbyOrganizationPageSchema,
  nearbyPlacePageSchema,
  notificationPageSchema,
  ownerAnimalSchema,
  ownOrganizationSchema,
  photoSchema,
  postPageSchema,
  postSchema,
  privateUserSchema,
  publicAlertSchema,
  publicAnimalSchema,
  publicOrganizationPageSchema,
  publicOrganizationSchema,
  publicQrPageSchema,
  publicSightingCreatedSchema,
  qrInfoSchema,
  qrScanPageSchema,
  reportPageSchema,
  reportSchema,
  sightingPageSchema,
  sightingSchema,
  unreadCountSchema,
  upcomingHealthPageSchema,
} from '@patudos/shared';
import { z } from 'zod';
import { createOpenApiDocument } from '../src/app.setup.js';
import { createTestApp } from './create-app.js';

/**
 * Contract test: the OpenAPI document generated from the Nest DTOs must describe the same response
 * shapes the clients validate with the shared zod schemas. Property names, required-ness,
 * nullability, primitive types and enum values are compared recursively ($refs resolved).
 */

type Schema = Record<string, unknown> & {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  allOf?: Schema[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  enum?: unknown[];
  nullable?: boolean;
  additionalProperties?: boolean | Schema;
};

type Kind = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'unknown';

type Method = 'get' | 'post' | 'put' | 'patch';
interface Contract {
  method: Method;
  path: string;
  status: string;
  schema: z.ZodType;
}

/** Same shape the mobile app validates auth responses with (apps/mobile/src/api/auth.ts). */
const authResponseSchema = z.object({
  user: privateUserSchema,
  tokens: authTokensSchema,
});

const c = (
  method: Method,
  path: string,
  status: string,
  schema: z.ZodType,
): Contract => ({ method, path, status, schema });

const CONTRACTS: Contract[] = [
  // Required by the DevOps baseline (the main client screens).
  c('get', '/v1/alerts/{id}', '200', alertSchema),
  c('get', '/v1/found-reports/{id}', '200', foundReportSchema),
  c('get', '/v1/alerts/{id}/matches', '200', matchPageSchema),
  c('get', '/v1/conversations', '200', conversationPageSchema),
  c('get', '/v1/me/notifications', '200', notificationPageSchema),
  c('get', '/v1/map', '200', mapResponseSchema),
  c('get', '/v1/public/alerts/{slug}', '200', publicAlertSchema),
  c('get', '/v1/posts/{id}', '200', postSchema),
  c('get', '/v1/animals/{id}', '200', publicAnimalSchema),
  c('get', '/v1/me', '200', privateUserSchema),
  // The rest of the JSON responses the clients parse.
  c('post', '/v1/auth/login', '200', authResponseSchema),
  c('post', '/v1/auth/register', '201', authResponseSchema),
  c('post', '/v1/auth/google', '200', authResponseSchema),
  c('get', '/v1/auth/providers', '200', authProvidersSchema),
  c('post', '/v1/uploads', '201', createUploadResponseSchema),
  c('get', '/v1/photos/{id}', '200', photoSchema),
  c('get', '/v1/me/alert-zone', '200', alertZoneResponseSchema),
  c('get', '/v1/me/notifications/unread-count', '200', unreadCountSchema),
  c('get', '/v1/breeds', '200', z.array(breedSchema)),
  c('get', '/v1/me/animals', '200', z.array(ownerAnimalSchema)),
  c('post', '/v1/animals', '201', ownerAnimalSchema),
  c('get', '/v1/animals/{id}/followers', '200', followerPageSchema),
  c('get', '/v1/me/blocks', '200', followerPageSchema),
  c('get', '/v1/feed/following', '200', postPageSchema),
  c('get', '/v1/feed/nearby', '200', postPageSchema),
  c('get', '/v1/animals/{id}/posts', '200', postPageSchema),
  c('get', '/v1/posts/{id}/comments', '200', commentPageSchema),
  c('post', '/v1/posts/{id}/comments', '201', commentSchema),
  c('get', '/v1/alerts/nearby', '200', alertPageSchema),
  c('get', '/v1/me/alerts', '200', alertPageSchema),
  c('post', '/v1/alerts/{id}/found', '200', markAlertFoundResponseSchema),
  c('post', '/v1/alerts/{id}/sightings', '201', sightingSchema),
  c('get', '/v1/alerts/{id}/sightings', '200', sightingPageSchema),
  c('post', '/v1/found-reports', '201', createFoundReportResponseSchema),
  // Health booklet (owner-only).
  c('get', '/v1/animals/{id}/health', '200', healthEntryPageSchema),
  c('post', '/v1/animals/{id}/health', '201', healthEntrySchema),
  c('get', '/v1/animals/{id}/health/{entryId}', '200', healthEntrySchema),
  c('patch', '/v1/animals/{id}/health/{entryId}', '200', healthEntrySchema),
  c('get', '/v1/me/health/upcoming', '200', upcomingHealthPageSchema),
  c('patch', '/v1/me', '200', privateUserSchema),
  c('get', '/v1/found-reports/nearby', '200', foundReportPageSchema),
  c('get', '/v1/me/found-reports', '200', foundReportPageSchema),
  c('get', '/v1/found-reports/{id}/matches', '200', matchPageSchema),
  c('get', '/v1/conversations/{id}', '200', conversationSchema),
  c('get', '/v1/conversations/{id}/messages', '200', messagePageSchema),
  c('post', '/v1/conversations/{id}/messages', '201', messageSchema),
  c(
    'post',
    '/v1/public/alerts/{slug}/sightings',
    '201',
    publicSightingCreatedSchema,
  ),
  c(
    'post',
    '/v1/public/alerts/{slug}/have-it',
    '201',
    publicSightingCreatedSchema,
  ),
  c('get', '/v1/public/qr/{token}', '200', publicQrPageSchema),
  c('post', '/v1/public/qr/{token}/found', '201', publicSightingCreatedSchema),
  c('get', '/v1/animals/{id}/qr', '200', qrInfoSchema),
  c('post', '/v1/animals/{id}/qr/regenerate', '200', qrInfoSchema),
  c('get', '/v1/animals/{id}/qr/scans', '200', qrScanPageSchema),
  c('get', '/v1/admin/reports', '200', reportPageSchema),
  c('get', '/v1/admin/reports/{id}', '200', reportSchema),
  c('get', '/v1/me/organization', '200', ownOrganizationSchema),
  c('post', '/v1/me/organization', '201', ownOrganizationSchema),
  c('patch', '/v1/me/organization', '200', ownOrganizationSchema),
  c('get', '/v1/organizations/nearby', '200', nearbyOrganizationPageSchema),
  c('get', '/v1/places/nearby', '200', nearbyPlacePageSchema),
  c('get', '/v1/organizations/{slug}', '200', publicOrganizationSchema),
  c(
    'get',
    '/v1/organizations/{slug}/found-reports',
    '200',
    foundReportPageSchema,
  ),
  c(
    'get',
    '/v1/public/organizations/{slug}',
    '200',
    publicOrganizationPageSchema,
  ),
  c('get', '/v1/admin/organizations', '200', adminOrganizationPageSchema),
  c('get', '/v1/admin/stats', '200', adminStatsSchema),
  c('get', '/v1/admin/organizations/{id}', '200', adminOrganizationSchema),
  c('patch', '/v1/admin/organizations/{id}', '200', adminOrganizationSchema),
  c('get', '/health', '200', healthResponseSchema),
];

function resolveRef(doc: OpenAPIObject, schema: Schema): Schema {
  let current = schema;
  const seen = new Set<string>();
  while (current.$ref) {
    const ref = current.$ref;
    if (seen.has(ref)) throw new Error(`Circular $ref ${ref}`);
    seen.add(ref);
    const name = ref.replace('#/components/schemas/', '');
    const target = doc.components?.schemas?.[name] as Schema | undefined;
    if (!target) throw new Error(`Unresolved $ref ${ref}`);
    current = target;
  }
  return current;
}

const isNullSchema = (s: Schema) => s.type === 'null';

/** Strips nullable wrappers (OpenAPI `nullable`/single `allOf`, JSON Schema `anyOf [X, null]`). */
function unwrap(
  doc: OpenAPIObject | null,
  input: Schema,
): { schema: Schema; nullable: boolean } {
  let schema = doc ? resolveRef(doc, input) : input;
  let nullable = schema.nullable === true;
  if (Array.isArray(schema.type) && schema.type.includes('null')) {
    nullable = true;
    const rest = schema.type.filter((t) => t !== 'null');
    schema = { ...schema, type: rest.length === 1 ? rest[0] : rest };
  }
  for (const key of ['allOf', 'anyOf', 'oneOf'] as const) {
    const branches = schema[key];
    if (!branches) continue;
    const nonNull = branches.filter((b) => !isNullSchema(b));
    if (nonNull.length !== branches.length) nullable = true;
    const [only] = nonNull;
    if (nonNull.length === 1 && only) {
      const inner = unwrap(doc, only);
      return { schema: inner.schema, nullable: nullable || inner.nullable };
    }
  }
  return { schema, nullable };
}

function kindOf(schema: Schema): Kind {
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  if (type === 'integer' || type === 'number') return 'number';
  if (
    type === 'string' ||
    type === 'boolean' ||
    type === 'array' ||
    type === 'object'
  )
    return type;
  if (schema.properties) return 'object';
  if (schema.items) return 'array';
  if (schema.enum?.every((v) => typeof v === 'string')) return 'string';
  return 'unknown';
}

interface Result {
  issues: string[];
  /** Properties present on both sides; guards against a vacuous pass. */
  compared: number;
}

function compare(
  doc: OpenAPIObject,
  path: string,
  zodIn: Schema,
  apiIn: Schema,
  result: Result,
) {
  const { issues } = result;
  const zod = unwrap(null, zodIn);
  const api = unwrap(doc, apiIn);
  if (zod.nullable !== api.nullable) {
    issues.push(
      `${path}: nullable in zod=${zod.nullable}, in API=${api.nullable}`,
    );
  }
  const zodKind = kindOf(zod.schema);
  const apiKind = kindOf(api.schema);
  if (zodKind === 'unknown' && apiKind === 'unknown') return;
  if (zodKind !== apiKind) {
    issues.push(`${path}: type in zod=${zodKind}, in API=${apiKind}`);
    return;
  }
  if (!!zod.schema.enum !== !!api.schema.enum) {
    issues.push(
      `${path}: enum only in ${zod.schema.enum ? 'zod' : 'the API'} (${[...(zod.schema.enum ?? api.schema.enum ?? [])].join(',')})`,
    );
  } else if (zod.schema.enum && api.schema.enum) {
    const zodValues = [...zod.schema.enum].map(String).sort();
    const apiValues = [...api.schema.enum].map(String).sort();
    if (zodValues.join('|') !== apiValues.join('|')) {
      issues.push(
        `${path}: enum in zod=[${zodValues.join(',')}], in API=[${apiValues.join(',')}]`,
      );
    }
  }
  if (zodKind === 'array') {
    if (zod.schema.items && api.schema.items) {
      compare(doc, `${path}[]`, zod.schema.items, api.schema.items, result);
    } else if (zod.schema.items || api.schema.items) {
      issues.push(
        `${path}: array item type only declared in ${zod.schema.items ? 'zod' : 'the API'}`,
      );
    }
    return;
  }
  if (zodKind !== 'object') return;
  // Free-form records (e.g. notification payloads: additionalProperties) have no fixed
  // properties to compare. Any other object must declare its properties on both sides.
  const isRecord = (s: Schema) =>
    !s.properties && s.additionalProperties !== undefined;
  if (!zod.schema.properties || !api.schema.properties) {
    if (isRecord(zod.schema) && !api.schema.properties) return;
    issues.push(
      `${path}: object properties only declared in ${zod.schema.properties ? 'zod' : api.schema.properties ? 'the API' : 'neither side'}`,
    );
    return;
  }

  const zodRequired = new Set(zod.schema.required ?? []);
  const apiRequired = new Set(api.schema.required ?? []);
  for (const [key, zodProp] of Object.entries(zod.schema.properties)) {
    const apiProp = api.schema.properties[key];
    const propPath = path ? `${path}.${key}` : key;
    if (!apiProp) {
      issues.push(
        `${propPath}: in zod (${zodRequired.has(key) ? 'required' : 'optional'}) but missing from the API DTO`,
      );
      continue;
    }
    if (zodRequired.has(key) !== apiRequired.has(key)) {
      issues.push(
        `${propPath}: required in zod=${zodRequired.has(key)}, in API=${apiRequired.has(key)}`,
      );
    }
    result.compared += 1;
    compare(doc, propPath, zodProp, apiProp, result);
  }
  for (const key of Object.keys(api.schema.properties)) {
    if (!(key in zod.schema.properties)) {
      issues.push(
        `${path ? `${path}.` : ''}${key}: declared by the API DTO but missing from the zod schema`,
      );
    }
  }
}

function toJsonSchema(schema: z.ZodType): Schema {
  return z.toJSONSchema(schema, {
    io: 'output',
    unrepresentable: 'any',
    target: 'draft-2020-12',
  }) as Schema;
}

function responseSchema(
  doc: OpenAPIObject,
  { method, path, status }: Contract,
): Schema | undefined {
  const operation = doc.paths[path]?.[method];
  const response = operation?.responses?.[status] as
    { content?: Record<string, { schema?: Schema }> } | undefined;
  return response?.content?.['application/json']?.schema;
}

describe('OpenAPI ↔ shared zod contract (e2e)', () => {
  let app: INestApplication;
  let doc: OpenAPIObject;

  beforeAll(async () => {
    app = await createTestApp();
    doc = createOpenApiDocument(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(CONTRACTS)(
    '$method $path $status matches the shared schema',
    (contract) => {
      const apiSchema = responseSchema(doc, contract);
      expect(
        apiSchema,
        `${contract.method.toUpperCase()} ${contract.path} declares no ${contract.status} JSON schema`,
      ).toBeDefined();

      const result: Result = { issues: [], compared: 0 };
      compare(
        doc,
        '',
        toJsonSchema(contract.schema),
        apiSchema as Schema,
        result,
      );
      expect(result.issues).toEqual([]);
      expect(result.compared).toBeGreaterThan(0);
    },
  );

  it('detects drift (self-check of the comparison)', () => {
    const contract = c('get', '/v1/alerts/{id}', '200', alertSchema);
    const drifted = alertSchema.omit({ shareUrl: true }).extend({
      extra: z.string(),
      description: z.string(),
      owner: alertSchema.shape.owner.extend({ nickname: z.string() }),
      // One-sided shapes: no enum, a free-form record, an untyped array.
      status: z.string(),
      animal: z.record(z.string(), z.unknown()),
      photos: z.array(z.unknown()),
    });
    const result: Result = { issues: [], compared: 0 };
    compare(
      doc,
      '',
      toJsonSchema(drifted),
      responseSchema(doc, contract) as Schema,
      result,
    );
    expect(result.issues).toEqual(
      expect.arrayContaining([
        'extra: in zod (required) but missing from the API DTO',
        'shareUrl: declared by the API DTO but missing from the zod schema',
        'description: nullable in zod=false, in API=true',
        'owner.nickname: in zod (required) but missing from the API DTO',
        'status: enum only in the API (ACTIVE,FOUND,CANCELLED)',
        'animal: object properties only declared in the API',
        'photos[]: type in zod=unknown, in API=object',
      ]),
    );
  });
});
