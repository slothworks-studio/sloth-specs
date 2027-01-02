import { DEFAULT_SPEC_APP_URL } from './deepLinks';
import {
  ASSET_KINDS,
  COLOR_ROLES,
  COMPONENT_KINDS,
  CROSS_CUTTING_CATEGORIES,
  CURRENT_SCHEMA_VERSION,
  FEATURE_KINDS,
  RESOURCE_KINDS,
  SCALAR_TYPES,
  SPEC_STATUSES,
  STACK_CATEGORIES,
} from './types';

export function buildSlothSpecsJsonSchema(baseUrl = DEFAULT_SPEC_APP_URL): Record<string, unknown> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `${cleanBase}/schema/v${CURRENT_SCHEMA_VERSION}.json`,
    title: 'SlothSpecsProject',
    description:
      'Canonical JSON schema for <docsDir>/sloth-specs.json (Sloth Specs v6). Supports split layout (features/FEAT-XX.json, components/CMP-XX.json, shells/SHL-XX.json), 5-state lifecycle statuses with replacedBy, feature kind (ui|library|concept), and HTML Prototype assets.',
    type: 'object',
    required: [
      'schemaVersion',
      'id',
      'name',
      'slug',
      'updatedAt',
      'counters',
      'overview',
      'schemas',
      'resources',
      'roles',
      'modules',
    ],
    allOf: [
      {
        if: {
          not: {
            properties: { layout: { const: 'split' } },
            required: ['layout'],
          },
        },
        then: {
          required: ['features', 'shells', 'components'],
        },
      },
    ],
    properties: {
      $schema: { type: 'string' },
      schemaVersion: { type: 'integer', const: CURRENT_SCHEMA_VERSION },
      layout: {
        type: 'string',
        enum: ['split', 'single'],
        description:
          'When "split", features, components, and shells live in <docsDir>/features/FEAT-XX.json, components/CMP-XX.json, and shells/SHL-XX.json.',
      },
      id: { type: 'string', minLength: 1 },
      name: { type: 'string', minLength: 1 },
      slug: { type: 'string', minLength: 1 },
      updatedAt: { type: 'string', format: 'date-time' },
      specAppUrl: { type: 'string' },
      docsDir: {
        type: 'string',
        description:
          'Optional relative directory inside the repository holding generated Sloth Specs docs (e.g. "docs" or "docs/sloth-specs").',
      },
      counters: {
        type: 'object',
        description:
          'Monotonic ID counters per prefix (e.g. SCH, FEAT, AREA, DOC, SCR) and zero-padded feature keys for requirements (e.g. "REQ:05" for FEAT-05).',
        additionalProperties: { type: 'integer', minimum: 0 },
      },
      overview: {
        type: 'object',
        required: ['summary', 'stackItems', 'nonNegotiables', 'crossCuttingItems', 'decisions'],
        properties: {
          summary: { type: 'string' },
          stackItems: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'category', 'name'],
              properties: {
                id: { type: 'string', pattern: '^STK-\\d+$' },
                category: { type: 'string', enum: STACK_CATEGORIES },
                name: { type: 'string' },
              },
            },
          },
          nonNegotiables: { type: 'array', items: { type: 'string' } },
          crossCuttingItems: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'category', 'details'],
              properties: {
                id: { type: 'string', pattern: '^CCC-\\d+$' },
                category: { type: 'string', enum: CROSS_CUTTING_CATEGORIES },
                details: { type: 'string' },
              },
            },
          },
          decisions: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'title', 'decision', 'rationale'],
              properties: {
                id: { type: 'string', pattern: '^ADR-\\d+$' },
                title: { type: 'string' },
                decision: { type: 'string' },
                rationale: { type: 'string' },
              },
            },
          },
        },
      },
      terminology: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'term', 'meaning'],
          properties: {
            id: { type: 'string' },
            term: { type: 'string' },
            meaning: { type: 'string' },
          },
        },
      },
      pages: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'title', 'summary', 'content'],
          properties: {
            id: { type: 'string', pattern: '^DOC-\\d+$' },
            title: { type: 'string' },
            summary: { type: 'string' },
            content: { type: 'string' },
          },
        },
      },
      scripts: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'name', 'usage', 'command', 'notes'],
          properties: {
            id: { type: 'string', pattern: '^SCR-\\d+$' },
            name: { type: 'string' },
            usage: { type: 'string' },
            command: { type: 'string' },
            parameters: { type: 'string' },
            notes: { type: 'string' },
          },
        },
      },
      schemas: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'title', 'description', 'props'],
          properties: {
            id: { type: 'string', pattern: '^SCH-\\d+$' },
            title: { type: 'string' },
            description: { type: 'string' },
            props: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'name', 'type'],
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  type: { $ref: '#/$defs/TypeRef' },
                  notes: { type: 'string' },
                },
              },
            },
          },
        },
      },
      resources: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'title', 'kind', 'description', 'functions'],
          properties: {
            id: { type: 'string', pattern: '^RES-\\d+$' },
            title: { type: 'string' },
            kind: { type: 'string', enum: RESOURCE_KINDS },
            description: { type: 'string' },
            functions: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'name', 'description', 'inputs'],
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  description: { type: 'string' },
                  inputs: {
                    type: 'array',
                    items: {
                      type: 'object',
                      required: ['id', 'name', 'type'],
                      properties: {
                        id: { type: 'string' },
                        name: { type: 'string' },
                        type: { $ref: '#/$defs/TypeRef' },
                      },
                    },
                  },
                  returns: { $ref: '#/$defs/TypeRef' },
                },
              },
            },
          },
        },
      },
      roles: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'title', 'relationship', 'goals', 'permissions'],
          properties: {
            id: { type: 'string', pattern: '^ROLE-\\d+$' },
            title: { type: 'string' },
            relationship: { type: 'string' },
            goals: { type: 'string' },
            permissions: { type: 'string' },
            outOfScope: { type: 'string' },
          },
        },
      },
      features: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'title', 'description', 'priority', 'roleIds', 'schemaIds', 'resourceRefs', 'requirements'],
          properties: {
            id: { type: 'string', pattern: '^FEAT-\\d+$' },
            title: { type: 'string' },
            description: { type: 'string' },
            priority: { type: 'string', enum: ['must', 'should', 'nice'] },
            kind: { $ref: '#/$defs/FeatureKind', default: 'ui' },
            status: { $ref: '#/$defs/SpecStatus', default: 'open' },
            replacedBy: { type: 'array', items: { type: 'string' } },
            sortOrder: { type: 'number' },
            parentFeatureId: { type: 'string', pattern: '^FEAT-\\d+$' },
            roleIds: { type: 'array', items: { type: 'string' } },
            schemaIds: { type: 'array', items: { type: 'string' } },
            resourceRefs: { type: 'array', items: { type: 'string' } },
            requirements: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'text', 'schemaIds', 'resourceRefs', 'roleIds', 'componentIds'],
                properties: {
                  id: { type: 'string', pattern: '^REQ-\\d+\\.\\d+$' },
                  text: { type: 'string' },
                  status: { $ref: '#/$defs/SpecStatus', default: 'open' },
                  replacedBy: { type: 'array', items: { type: 'string' } },
                  tags: { type: 'array', items: { type: 'string' } },
                  schemaIds: { type: 'array', items: { type: 'string' } },
                  resourceRefs: { type: 'array', items: { type: 'string' } },
                  roleIds: { type: 'array', items: { type: 'string' } },
                  componentIds: { type: 'array', items: { type: 'string' } },
                },
              },
            },
          },
        },
      },
      shells: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'title', 'description', 'density', 'areas', 'navRules', 'roleIds', 'featureIds'],
          properties: {
            id: { type: 'string', pattern: '^SHL-\\d+$' },
            title: { type: 'string' },
            description: { type: 'string' },
            status: { $ref: '#/$defs/SpecStatus', default: 'open' },
            replacedBy: { type: 'array', items: { type: 'string' } },
            sortOrder: { type: 'number' },
            density: { type: 'string', enum: ['sm', 'md', 'lg'] },
            areas: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'name', 'x', 'y', 'w', 'h', 'featureIds', 'schemaIds'],
                properties: {
                  id: { type: 'string', pattern: '^AREA-\\d+$' },
                  name: { type: 'string' },
                  x: { type: 'integer', minimum: 0 },
                  y: { type: 'integer', minimum: 0 },
                  w: { type: 'integer', minimum: 1 },
                  h: { type: 'integer', minimum: 1 },
                  defaultComponentId: { type: 'string' },
                  featureIds: { type: 'array', items: { type: 'string' } },
                  schemaIds: { type: 'array', items: { type: 'string' } },
                },
              },
            },
            navRules: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'trigger', 'roleIds'],
                properties: {
                  id: { type: 'string' },
                  trigger: { type: 'string' },
                  roleIds: { type: 'array', items: { type: 'string' } },
                  targetShellId: { type: 'string' },
                  targetAreaId: { type: 'string' },
                  loadComponentId: { type: 'string' },
                  notes: { type: 'string' },
                },
              },
            },
            roleIds: { type: 'array', items: { type: 'string' } },
            featureIds: { type: 'array', items: { type: 'string' } },
            assetIds: { type: 'array', items: { type: 'string' } },
          },
        },
      },
      components: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'title', 'kind', 'description', 'density', 'blocks', 'featureIds', 'schemaIds'],
          properties: {
            id: { type: 'string', pattern: '^CMP-\\d+$' },
            title: { type: 'string' },
            kind: { type: 'string', enum: COMPONENT_KINDS },
            description: { type: 'string' },
            status: { $ref: '#/$defs/SpecStatus', default: 'open' },
            replacedBy: { type: 'array', items: { type: 'string' } },
            sortOrder: { type: 'number' },
            density: { type: 'string', enum: ['sm', 'md', 'lg'] },
            blocks: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'controlType', 'label', 'x', 'y', 'w', 'h', 'featureIds', 'reqIds'],
                properties: {
                  id: { type: 'string' },
                  controlType: { type: 'string' },
                  label: { type: 'string' },
                  x: { type: 'integer', minimum: 0 },
                  y: { type: 'integer', minimum: 0 },
                  w: { type: 'integer', minimum: 1 },
                  h: { type: 'integer', minimum: 1 },
                  schemaId: { type: 'string' },
                  schemaProp: { type: 'string' },
                  slotComponentId: { type: 'string' },
                  featureIds: { type: 'array', items: { type: 'string' } },
                  reqIds: { type: 'array', items: { type: 'string' } },
                  action: { type: 'object' },
                  notes: { type: 'string' },
                },
              },
            },
            featureIds: { type: 'array', items: { type: 'string' } },
            schemaIds: { type: 'array', items: { type: 'string' } },
            assetIds: { type: 'array', items: { type: 'string' } },
          },
        },
      },
      modules: {
        type: 'array',
        items: {
          type: 'object',
          required: [
            'id',
            'title',
            'platform',
            'description',
            'featureIds',
            'shellIds',
            'componentIds',
            'resourceIds',
            'schemaIds',
            'roleIds',
            'dependsOn',
          ],
          properties: {
            id: { type: 'string', pattern: '^MOD-\\d+$' },
            title: { type: 'string' },
            platform: { type: 'string' },
            description: { type: 'string' },
            doesNotOwn: { type: 'string' },
            featureIds: { type: 'array', items: { type: 'string' } },
            shellIds: { type: 'array', items: { type: 'string' } },
            componentIds: { type: 'array', items: { type: 'string' } },
            resourceIds: { type: 'array', items: { type: 'string' } },
            schemaIds: { type: 'array', items: { type: 'string' } },
            roleIds: { type: 'array', items: { type: 'string' } },
            dependsOn: {
              type: 'array',
              items: {
                type: 'object',
                required: ['moduleId'],
                properties: {
                  moduleId: { type: 'string', pattern: '^MOD-\\d+$' },
                  via: { type: 'string' },
                },
              },
            },
          },
        },
      },
      designSystem: {
        type: 'object',
        required: ['colors', 'tokens', 'rules', 'assets'],
        properties: {
          colors: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'name', 'role', 'lightHex'],
              properties: {
                id: { type: 'string', pattern: '^CLR-\\d+$' },
                name: { type: 'string' },
                role: { type: 'string', enum: COLOR_ROLES },
                lightHex: { type: 'string' },
                darkHex: { type: 'string' },
                usage: { type: 'string' },
              },
            },
          },
          tokens: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'name', 'category', 'value'],
              properties: {
                id: { type: 'string', pattern: '^TOK-\\d+$' },
                name: { type: 'string' },
                category: { type: 'string' },
                value: { type: 'string' },
                notes: { type: 'string' },
              },
            },
          },
          rules: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'title', 'text'],
              properties: {
                id: { type: 'string', pattern: '^RULE-\\d+$' },
                title: { type: 'string' },
                text: { type: 'string' },
                category: { type: 'string' },
              },
            },
          },
          assets: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'title', 'kind', 'filename', 'mimeType', 'byteSize'],
              properties: {
                id: { type: 'string', pattern: '^AST-\\d+$' },
                title: { type: 'string' },
                kind: { type: 'string', enum: ASSET_KINDS },
                filename: { type: 'string' },
                mimeType: { type: 'string' },
                assetPath: {
                  type: 'string',
                  description: 'Relative path inside the repo (e.g. docs/assets/AST-01-mockup.png).',
                },
                dataUrl: {
                  type: 'string',
                  description: 'Optional inline data URL (omitted in repo docs/sloth-specs.json; preserved in standalone backups).',
                },
                byteSize: { type: 'integer', minimum: 0 },
                width: { type: 'integer', minimum: 1 },
                height: { type: 'integer', minimum: 1 },
                notes: { type: 'string' },
              },
            },
          },
        },
      },
    },
    $defs: {
      SpecStatus: {
        type: 'string',
        enum: SPEC_STATUSES,
      },
      FeatureKind: {
        type: 'string',
        enum: FEATURE_KINDS,
      },
      TypeRef: {
        type: 'object',
        required: ['kind', 'isList', 'optional'],
        properties: {
          kind: { type: 'string', enum: ['scalar', 'ref'] },
          scalarType: { type: 'string', enum: SCALAR_TYPES },
          enumValues: { type: 'array', items: { type: 'string' } },
          refSchemaId: { type: 'string', pattern: '^SCH-\\d+$' },
          isList: { type: 'boolean' },
          optional: { type: 'boolean' },
        },
      },
    },
  };
}

export function buildWorkQueueJsonSchema(baseUrl = DEFAULT_SPEC_APP_URL): Record<string, unknown> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `${cleanBase}/schema/work-queue-v1.json`,
    title: 'SlothSpecsWorkQueue',
    description:
      'Local gitignored work queue schema for .sloth-specs/work-queue.json synced between Sloth Specs and local coding agents.',
    type: 'object',
    required: ['schemaVersion', 'counter', 'items'],
    properties: {
      $schema: { type: 'string' },
      schemaVersion: { type: 'integer', const: 1 },
      projectSlug: { type: 'string' },
      updatedAt: { type: 'string', format: 'date-time' },
      counter: { type: 'integer', minimum: 0 },
      items: {
        type: 'array',
        items: {
          type: 'object',
          required: ['id', 'kind', 'status', 'title', 'description', 'linkedIds', 'createdAt', 'updatedAt'],
          properties: {
            id: { type: 'string', pattern: '^WI-\\d+$' },
            kind: { type: 'string', enum: ['bug', 'change', 'draft'] },
            status: { type: 'string', enum: ['open', 'queued', 'in_progress', 'done'] },
            title: { type: 'string' },
            description: { type: 'string' },
            linkedIds: { type: 'array', items: { type: 'string' } },
            expectedBehavior: { type: 'string' },
            resolutionNote: { type: 'string' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  };
}
