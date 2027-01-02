export type ScalarType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'datetime'
  | 'enum'
  | 'binary'
  | 'any';

export interface TypeRef {
  kind: 'scalar' | 'ref';
  scalarType?: ScalarType;     // when kind === 'scalar'
  enumValues?: string[];       // optional when scalarType === 'enum'
  refSchemaId?: string;        // when kind === 'ref' (e.g. 'SCH-02')
  isList: boolean;             // renders as Type[]
  optional: boolean;           // renders as Type?
}

export interface SchemaProp {
  id: string;
  name: string;
  type: TypeRef;
  notes?: string;
}

export interface SchemaDef {
  id: string;                  // 'SCH-01'
  title: string;
  description: string;
  props: SchemaProp[];
}

export type ResourceKind =
  | 'External API'
  | 'Device Sensor'
  | 'Local Service'
  | 'Database/Store'
  | 'Hardware/IO'
  | 'Other';

export interface TypedParam {
  id: string;
  name: string;
  type: TypeRef;
}

export interface ResourceFunction {
  id: string;                  // 'FN-01' (display ref: `${resource.id}.${fn.name}`)
  name: string;                // identifier-safe slug, e.g. 'fetchReadings'
  description: string;
  inputs: TypedParam[];
  returns?: TypeRef;
}

export interface ResourceDef {
  id: string;                  // 'RES-01'
  title: string;
  kind: ResourceKind;
  description: string;
  functions: ResourceFunction[];
}

export interface RoleDef {
  id: string;                  // 'ROLE-01'
  title: string;
  relationship: string;        // relationship to system/app/solution
  goals: string;
  permissions: string;         // what they can do
  outOfScope?: string;         // what they cannot do
}

export type SpecStatus = 'proposed' | 'open' | 'done' | 'deferred' | 'superseded';

export const SPEC_STATUSES: SpecStatus[] = [
  'proposed',
  'open',
  'done',
  'deferred',
  'superseded',
];

export type RequirementStatus = SpecStatus;

export type FeatureKind = 'ui' | 'library' | 'concept';

export const FEATURE_KINDS: FeatureKind[] = ['ui', 'library', 'concept'];

export interface RequirementDef {
  id: string;                  // 'REQ-01.1'
  text: string;                // supports inline @ID chips
  status?: SpecStatus;         // defaults to 'open'
  replacedBy?: string[];       // required when status === 'superseded'
  tags?: string[];             // lightweight virtual grouping labels
  schemaIds: string[];
  resourceRefs: string[];      // 'RES-01' or 'RES-01.fnName'
  roleIds: string[];
  componentIds: string[];
}

export interface FeatureDef {
  id: string;                  // 'FEAT-01'
  title: string;
  description: string;         // supports inline @ID chips
  priority: 'must' | 'should' | 'nice';
  kind?: FeatureKind;          // defaults to 'ui'
  status?: SpecStatus;         // defaults to 'open'
  replacedBy?: string[];       // required when status === 'superseded'
  sortOrder?: number;          // display order preserved across split JSON files
  parentFeatureId?: string;    // optional 1-level parent feature
  roleIds: string[];
  schemaIds: string[];
  resourceRefs: string[];
  requirements: RequirementDef[];
}

export type GridDensity = 'sm' | 'md' | 'lg';

export interface GridRect {
  x: number;                   // 0-indexed column
  y: number;                   // 0-indexed row
  w: number;                   // width in square cells (>= 1)
  h: number;                   // height in square cells (>= 1)
}

export interface ShellArea extends GridRect {
  id: string;                  // 'AREA-01'
  name: string;                // e.g. 'TopBar', 'Sidebar', 'Main', 'Inspector'
  defaultComponentId?: string; // 'CMP-01'
  featureIds: string[];
  schemaIds: string[];
}

export interface NavRule {
  id: string;
  trigger: string;             // e.g. 'On app launch', 'When unauthenticated', 'Route /settings'
  roleIds: string[];
  targetShellId?: string;
  targetAreaId?: string;
  loadComponentId?: string;
  notes?: string;
}

export interface ShellDef {
  id: string;                  // 'SHL-01'
  title: string;
  description: string;
  status?: SpecStatus;         // defaults to 'open'
  replacedBy?: string[];       // required when status === 'superseded'
  sortOrder?: number;          // display order preserved across split JSON files
  density: GridDensity;
  areas: ShellArea[];
  navRules: NavRule[];
  roleIds: string[];
  featureIds: string[];
  assetIds?: string[];         // linked design system mockup/reference assets
}

export type ControlType =
  | 'heading'
  | 'button'
  | 'input'
  | 'select'
  | 'toggle'
  | 'list'
  | 'card'
  | 'nav'
  | 'tabs'
  | 'media'
  | 'hotspot'
  | 'slot';

export type BlockAction =
  | { type: 'load_component'; targetAreaId: string; componentId: string; targetShellId?: string }
  | { type: 'switch_shell'; targetShellId: string }
  | { type: 'open_modal'; componentId: string }
  | { type: 'call_resource'; resourceRef: string };

export interface WireframeBlock extends GridRect {
  id: string;
  controlType: ControlType;
  label: string;
  schemaId?: string;           // optional binding to SCH-XX
  schemaProp?: string;         // optional property name within SCH-XX
  slotComponentId?: string;    // optional nested child Component when controlType === 'slot'
  featureIds: string[];
  reqIds: string[];
  action?: BlockAction;        // click-through interaction rule
  notes?: string;
}

export type ComponentKind = 'Page' | 'Menu/Nav' | 'Form' | 'Modal/Sheet' | 'Widget/Panel';

export interface ComponentDef {
  id: string;                  // 'CMP-01'
  title: string;
  kind: ComponentKind;
  description: string;
  status?: SpecStatus;         // defaults to 'open'
  replacedBy?: string[];       // required when status === 'superseded'
  sortOrder?: number;          // display order preserved across split JSON files
  density: GridDensity;
  blocks: WireframeBlock[];
  featureIds: string[];
  schemaIds: string[];
  assetIds?: string[];         // linked design system mockup/reference assets
}

export interface ModuleDependency {
  moduleId: string;            // target MOD-XX
  via?: string;                // e.g. 'HTTPS / JSON', 'BLE', 'Local IPC'
}

export interface ModuleDef {
  id: string;                  // 'MOD-01'
  title: string;
  platform: string;            // e.g. 'Web PWA', 'Android Tablet', 'Linux Daemon', 'Cloud API', 'Edge/MCU', 'Shared Lib'
  description: string;
  doesNotOwn?: string;
  featureIds: string[];
  shellIds: string[];
  componentIds: string[];
  resourceIds: string[];
  schemaIds: string[];
  roleIds: string[];
  dependsOn: ModuleDependency[];
}

export interface DecisionRecord {
  id: string;                  // 'ADR-01'
  title: string;
  decision: string;
  rationale: string;
}

export type StackCategory =
  | 'Frontend'
  | 'Backend'
  | 'Database / Storage'
  | 'Auth / Identity'
  | 'Infrastructure / Deploy'
  | 'Mobile / Desktop'
  | 'Hardware / Firmware'
  | 'Messaging / Protocol'
  | 'Observability / Testing'
  | 'Other';

export const STACK_CATEGORIES: StackCategory[] = [
  'Frontend',
  'Backend',
  'Database / Storage',
  'Auth / Identity',
  'Infrastructure / Deploy',
  'Mobile / Desktop',
  'Hardware / Firmware',
  'Messaging / Protocol',
  'Observability / Testing',
  'Other',
];

export interface StackEntry {
  id: string;                  // 'STK-01'
  category: StackCategory;
  name: string;
}

export type CrossCuttingCategory =
  | 'Authentication & Authorization'
  | 'Error Handling & Retry'
  | 'Testing Strategy'
  | 'Security & Privacy'
  | 'Logging & Observability'
  | 'Performance & Caching'
  | 'Offline & Sync'
  | 'Accessibility & i18n'
  | 'Compliance & Audit'
  | 'Other';

export const CROSS_CUTTING_CATEGORIES: CrossCuttingCategory[] = [
  'Authentication & Authorization',
  'Error Handling & Retry',
  'Testing Strategy',
  'Security & Privacy',
  'Logging & Observability',
  'Performance & Caching',
  'Offline & Sync',
  'Accessibility & i18n',
  'Compliance & Audit',
  'Other',
];

export interface CrossCuttingEntry {
  id: string;                  // 'CCC-01'
  category: CrossCuttingCategory;
  details: string;             // supports inline @ID mentions
}

export const MIN_SUPPORTED_SCHEMA_VERSION = 1 as const;
export const CURRENT_SCHEMA_VERSION = 6 as const;
export type SchemaVersion = typeof CURRENT_SCHEMA_VERSION;

export interface ProjectOverview {
  summary: string;
  stackItems: StackEntry[];
  /** @deprecated Legacy fixed-slot tech stack retained for backwards-compatible JSON imports */
  stack?: {
    frontend: string;
    backend: string;
    database: string;
    auth: string;
    deployment: string;
  };
  nonNegotiables: string[];
  crossCuttingItems: CrossCuttingEntry[];
  /** @deprecated Legacy fixed-slot cross-cutting concerns retained for backwards-compatible JSON imports */
  crossCutting?: {
    auth: string;
    errorHandling: string;
    testing: string;
    security: string;
  };
  decisions: DecisionRecord[];
}

export type ColorRole =
  | 'Brand'
  | 'Surface'
  | 'Text'
  | 'Border'
  | 'Accent'
  | 'Status'
  | 'Other';

export const COLOR_ROLES: ColorRole[] = [
  'Brand',
  'Surface',
  'Text',
  'Border',
  'Accent',
  'Status',
  'Other',
];

export interface ColorSwatch {
  id: string;                  // 'CLR-01'
  name: string;
  role: ColorRole;
  lightHex: string;
  darkHex?: string;
  usage?: string;
}

export const DEFAULT_TOKEN_CATEGORIES: string[] = [
  'Typography',
  'Spacing',
  'Radius',
  'Border',
  'Shadow',
  'Motion',
  'Layout',
  'Z-Index',
  'Other',
];

export interface DesignToken {
  id: string;                  // 'TOK-01'
  name: string;                // custom token name, e.g. '--radius-card'
  category: string;            // preset or custom category
  value: string;
  notes?: string;
}

export interface DesignRule {
  id: string;                  // 'RULE-01'
  title: string;
  text: string;                // supports @ID mentions
  category?: string;
}

export type AssetKind =
  | 'Mockup'
  | 'Prototype'
  | 'Reference'
  | 'Icon'
  | 'Diagram'
  | 'Screenshot'
  | 'Other';

export const ASSET_KINDS: AssetKind[] = [
  'Mockup',
  'Prototype',
  'Reference',
  'Icon',
  'Diagram',
  'Screenshot',
  'Other',
];

export interface DesignAsset {
  id: string;                  // 'AST-01'
  title: string;
  kind: AssetKind;
  filename: string;
  mimeType: string;
  dataUrl: string;
  /** Relative repository path when externalized out of docs/sloth-specs.json (e.g. "docs/assets/AST-01-mockup.png") */
  assetPath?: string;
  byteSize: number;
  width?: number;
  height?: number;
  notes?: string;
}

export interface DesignSystemDef {
  colors: ColorSwatch[];
  tokens: DesignToken[];
  rules: DesignRule[];
  assets: DesignAsset[];
}

export interface TerminologyEntry {
  id: string;
  term: string;
  meaning: string;
}

export interface DocPageDef {
  id: string;                  // 'DOC-01'
  title: string;
  summary: string;
  content: string;             // Markdown, supports @ID mentions
}

export interface ScriptDef {
  id: string;                  // 'SCR-01'
  name: string;
  usage: string;               // free-text, NO enum/dropdown
  command: string;
  parameters?: string;
  notes: string;               // Markdown, supports @ID mentions
}

export interface SlothSpecsProject {
  schemaVersion: SchemaVersion;
  id: string;
  name: string;
  slug: string;
  updatedAt: string;
  specAppUrl?: string;
  /** Optional relative docs directory inside repo (e.g. 'docs' or 'docs/sloth-specs') */
  docsDir?: string;
  counters: Record<string, number>; // monotonic counters per ID prefix so deleted IDs are never reused
  overview: ProjectOverview;
  terminology?: TerminologyEntry[];
  pages?: DocPageDef[];
  scripts?: ScriptDef[];
  schemas: SchemaDef[];
  resources: ResourceDef[];
  roles: RoleDef[];
  features: FeatureDef[];
  shells: ShellDef[];
  components: ComponentDef[];
  modules: ModuleDef[];
  designSystem?: DesignSystemDef;
}

export type NavSection =
  | 'overview'
  | 'terminology'
  | 'pages'
  | 'scripts'
  | 'queue'
  | 'graph'
  | 'schemas'
  | 'resources'
  | 'roles'
  | 'features'
  | 'uiux'
  | 'design'
  | 'modules'
  | 'health'
  | 'export';

export type WorkItemKind = 'bug' | 'change' | 'draft';
export type WorkItemStatus = 'open' | 'queued' | 'in_progress' | 'done';

export interface WorkItem {
  id: string;                 // 'WI-01' (kind-neutral monotonic ID)
  kind: WorkItemKind;
  status: WorkItemStatus;
  title: string;
  description: string;        // Markdown + inline @ID mentions
  linkedIds: string[];        // Explicit tagged spec IDs
  expectedBehavior?: string;  // Optional repro / expected behavior (mainly for bugs)
  resolutionNote?: string;    // Optional fix / spec-update note
  createdAt: string;
  updatedAt: string;
}

export type UiUxTab = 'shells' | 'components' | 'preview';
export type DesignTab = 'palette' | 'tokens' | 'rules' | 'assets';

export const SCALAR_TYPES: ScalarType[] = [
  'string',
  'number',
  'boolean',
  'datetime',
  'enum',
  'binary',
  'any',
];

export const RESOURCE_KINDS: ResourceKind[] = [
  'External API',
  'Device Sensor',
  'Local Service',
  'Database/Store',
  'Hardware/IO',
  'Other',
];

export const COMPONENT_KINDS: ComponentKind[] = [
  'Page',
  'Menu/Nav',
  'Form',
  'Modal/Sheet',
  'Widget/Panel',
];

export const CONTROL_TYPES: Array<{ type: ControlType; label: string; shortLabel: string }> = [
  { type: 'heading', label: 'Heading / Text', shortLabel: 'Text' },
  { type: 'button', label: 'Button / Action', shortLabel: 'Btn' },
  { type: 'input', label: 'Text Input', shortLabel: 'Input' },
  { type: 'select', label: 'Select / Dropdown', shortLabel: 'Select' },
  { type: 'toggle', label: 'Toggle / Checkbox', shortLabel: 'Toggle' },
  { type: 'list', label: 'List / Table', shortLabel: 'List' },
  { type: 'card', label: 'Card', shortLabel: 'Card' },
  { type: 'nav', label: 'Nav / Menu', shortLabel: 'Nav' },
  { type: 'tabs', label: 'Tabs', shortLabel: 'Tabs' },
  { type: 'media', label: 'Media / Chart', shortLabel: 'Media' },
  { type: 'hotspot', label: 'Hotspot / Region', shortLabel: 'Hotspot' },
  { type: 'slot', label: 'Slot', shortLabel: 'Slot' },
];

export const PLATFORM_PRESETS: string[] = [
  'Web PWA',
  'Android Tablet',
  'Linux Daemon',
  'Cloud API',
  'Edge/MCU',
  'Shared Lib',
  'CLI',
];
