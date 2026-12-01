import type { EnvRef, MdEntityState, MdSchemaEntry, MdState } from '../../app/state.js';
import { rt } from '../../app/state.js';

declare module '../../app/state.js' {
  interface JsonSchemaProperty {
    type?: string | string[];
    properties?: Record<string, JsonSchemaProperty>;
    required?: string[];
    items?: JsonSchemaProperty;
    enum?: unknown[];
    format?: string;
    pattern?: string;
    minLength?: number;
    maxLength?: number;
    minimum?: number;
    maximum?: number;
    title?: string;
    description?: string;
    default?: unknown;
    $ref?: string;
    [keyword: string]: unknown;
  }
  interface MdSecurity {
    allowGetAll?: boolean;
    publicRead?: string[];
    publicWrite?: string[];
    publicFilter?: string[];
    publicJsonSchema?: boolean;
    [keyword: string]: unknown;
  }
  type MdActionType = 'http' | 'email' | 't-email' | 'save';
  type MdTimeUnit = 'addMinutes' | 'addHours' | 'addDays' | 'addMonths' | 'addYears';
  type MdTimeOffset = Partial<Record<MdTimeUnit, number>>;
  interface MdActionFields {
    uri?: string;
    method?: string;
    headers?: unknown;
    body?: unknown;
    provider?: string;
    subject?: string;
    to?: string[];
    bcc?: string[];
    replyTo?: string;
    template?: string;
    dataEntity?: string;
    json?: unknown;
    [key: string]: unknown;
  }
  interface MdHttpAction extends MdActionFields {
    type: 'http';
  }
  interface MdEmailAction extends MdActionFields {
    type: 'email';
  }
  interface MdTemplateEmailAction extends MdActionFields {
    type: 't-email';
  }
  interface MdSaveAction extends MdActionFields {
    type: 'save';
  }
  type MdTriggerAction = MdHttpAction | MdEmailAction | MdTemplateEmailAction | MdSaveAction;
  interface MdTriggerRetry {
    times: number;
    delay?: MdTimeOffset;
    [key: string]: unknown;
  }
  interface MdTriggerRunAt {
    dateTime: string;
    increment?: MdTimeOffset;
    [key: string]: unknown;
  }
  interface MdTrigger {
    name?: string;
    active?: boolean;
    condition?: string;
    action?: MdTriggerAction;
    retry?: MdTriggerRetry;
    runAt?: MdTriggerRunAt;
    weight?: number;
    [key: string]: unknown;
  }
  interface MdSchema extends JsonSchemaProperty {
    'v-indexed'?: string[];
    'v-default-fields'?: string[];
    'v-cache'?: boolean;
    'v-immediate-indexing'?: boolean;
    'v-security'?: MdSecurity;
    'v-triggers'?: MdTrigger[];
  }
  interface MdSchemaEntry {
    readonly name: string;
    readonly schema: MdSchema;
  }
  interface MdEntity {
    readonly acronym: string;
    readonly name: string | null;
    readonly primaryKeyType: string | null;
    readonly allowGetAll: boolean;
  }
  type MdDocument = Record<string, unknown>;
  type MdDocMode = 'form' | 'json';
  interface MdDocFields {
    busy: boolean;
    text: string;
    value: MdDocument;
    err: string | null;
    mode: MdDocMode;
    drafts: Record<string, string>;
    bad: Record<string, string>;
  }
  interface MdSavedDoc extends MdDocFields {
    readonly id: string;
    readonly isNew: false;
    orig: MdDocument | null;
  }
  interface MdNewDoc extends MdDocFields {
    readonly id: null;
    readonly isNew: true;
    orig: MdDocument;
  }
  type MdDocState = MdSavedDoc | MdNewDoc;
  interface MdSearchResult {
    readonly rows: MdDocument[];
    readonly from: number;
    readonly total: number | null;
    readonly time?: number;
    readonly err?: string;
  }
  type MdEditMode = 'visual' | 'json';
  interface MdEdit {
    name: string;
    readonly isNew: boolean;
    mode: MdEditMode;
    schema: MdSchema;
    text: string;
    orig: string;
    err: string | null;
    open: Record<number, boolean>;
    drafts: Record<string, string>;
    starter?: string;
  }
  interface MdCreate {
    entity: string;
    readonly ed: MdEdit;
  }
  interface MdTriggerDraft {
    readonly schema: string;
    readonly list: MdTrigger[];
    dirty: boolean;
  }
  interface TriggerForm {
    name: string;
    active: boolean;
    condition: string;
    type: MdActionType;
    uri: string;
    method: string;
    headers: string;
    body: string;
    provider: string;
    subject: string;
    to: string;
    bcc: string;
    replyTo: string;
    template: string;
    dataEntity: string;
    json: string;
    retry: boolean;
    retryTimes: string;
    retryUnit: string;
    retryAmount: string;
    runAt: boolean;
    runDate: string;
    runUnit: string;
    runAmount: string;
    weight: string;
  }
  interface MdTriggerEdit {
    readonly i: number;
    base: MdTrigger;
    form: TriggerForm;
    raw: boolean;
    rawText: string;
    errors: string[];
  }
  interface MdIndex {
    readonly name: string;
    readonly fields?: string;
    readonly multiple?: boolean;
  }
  interface MdQuery {
    where: string;
    fields: string;
    sort: string;
    page: number;
  }
  interface MdIndexForm {
    name: string;
    fields: string;
    multiple: boolean;
  }
  interface MdEntityState {
    schemas: MdSchemaEntry[] | null;
    err: string | null;
    busy: boolean;
    schema: string | null;
    q: MdQuery;
    res: MdSearchResult | null;
    resBusy: boolean;
    doc: MdDocState | null;
    edit: MdEdit | null;
    draft: MdTriggerDraft | null;
    trig: MdTriggerEdit | null;
    idx: MdIndex[] | null;
    idxErr: string | null;
    idxBusy: boolean;
    idxForm: MdIndexForm;
    docMode: MdDocMode | null;
  }
  interface MdScan {
    running: boolean;
    finished: boolean;
    stopped: boolean;
  }
  type MdView = 'documents' | 'schemas' | 'triggers' | 'indices';
  interface MdState {
    readonly account: string;
    ents: MdEntity[] | null;
    err: string | null;
    busy: boolean;
    filter: string;
    sel: string | null;
    view: MdView;
    e: Record<string, MdEntityState>;
    create: MdCreate | null;
    added: string[];
    scan: MdScan;
    onlyOpen: boolean;
  }
  interface EnvRuntime {
    md?: MdState;
  }
}

export const mdSeg = (s: string): string => encodeURIComponent(s);
export function mdState(env: EnvRef): MdState {
  const r = rt(env),
    acc = r.session.account || '';
  if (!r.md || r.md.account !== acc)
    r.md = {
      account: acc,
      ents: null,
      err: null,
      busy: false,
      filter: '',
      sel: null,
      view: 'documents',
      e: {},
      create: null,
      added: [],
      scan: { running: false, finished: false, stopped: false },
      onlyOpen: false,
    };
  return r.md;
}
export function mdEnt(md: MdState, acr: string): MdEntityState {
  return (md.e[acr] ||= {
    schemas: null,
    err: null,
    busy: false,
    schema: null,
    q: { where: '', fields: '', sort: '', page: 0 },
    res: null,
    resBusy: false,
    doc: null,
    edit: null,
    draft: null,
    trig: null,
    idx: null,
    idxErr: null,
    idxBusy: false,
    idxForm: { name: '', fields: '', multiple: false },
    docMode: null,
  });
}
export const mdSchema = (es: MdEntityState): MdSchemaEntry | null =>
  (es.schemas || []).find((x) => x.name === es.schema) || (es.schemas || [])[0] || null;
