import { agentReads, graphProbe, refreshAgents } from '../features/agents/index.js';
import { API_PINNED, apiCurl, apiLib, apiLoadSpec, apiPick, apiSend, apiState } from '../features/api-client/index.js';
import { editorProbe, openFile } from '../features/editor/index.js';
import { createEnv, moveToGroup, selectEnv } from '../features/environments/index.js';
import { gitStatus } from '../features/git/index.js';
import {
  ACTIONS,
  FORMATS,
  METHODS,
  PUBLIC,
  STARTERS,
  TYPES,
  UNITS,
  access,
  accessText,
  addProp,
  blankTrigger,
  cell,
  clone,
  columns,
  docCheck,
  docDiff,
  docFieldParse,
  docFieldText,
  docFields,
  docParts,
  docSkeleton,
  docStrip,
  entityNameError,
  fieldsFor,
  hasFlag,
  isObj,
  isRequired,
  jsonCheck,
  list,
  mdEnt,
  mdSchema,
  mdState,
  pretty,
  propType,
  readDoc,
  readSchema,
  removeProp,
  renameProp,
  schemaRows,
  schemaStats,
  setFlag,
  setPropType,
  setRequired,
  triggerErrors,
  triggerForm,
  triggerFromForm,
  triggerSummary,
} from '../features/master-data/index.js';
import { startJob } from '../features/output/index.js';
import { scanProjects } from '../features/projects/index.js';
import {
  closeSession,
  nativeFrame,
  nativeTerm,
  nsRaf,
  openSession,
  tailLines,
  toggleQuick,
} from '../features/terminal/index.js';
import { workspaceActions } from '../features/workspace/index.js';
import type { Desktop } from '../platform/desktop.js';
import { desktop } from '../platform/desktop.js';
import { setHttpTransport } from '../platform/http.js';
import { applyLayout } from './layout.js';
import { schedule } from './scheduler.js';
import { activeSession, currentWs, pickedProject, runningCount, selProject } from './selectors.js';
import { closePalette, openPalette } from './shell/palette.js';
import { render } from './shell/render.js';
import type { Env } from './state.js';
import { S, curEnv, rt, tx } from './state.js';

const MD = {
  ACTIONS,
  UNITS,
  METHODS,
  TYPES,
  FORMATS,
  PUBLIC,
  STARTERS,
  entityNameError,
  access,
  accessText,
  docFields,
  docFieldText,
  docFieldParse,
  docCheck,
  docStrip,
  docParts,
  isObj,
  propType,
  setPropType,
  renameProp,
  removeProp,
  addProp,
  hasFlag,
  setFlag,
  isRequired,
  setRequired,
  jsonCheck,
  clone,
  pretty,
  list,
  schemaRows,
  schemaStats,
  readSchema,
  readDoc,
  docDiff,
  docSkeleton,
  columns,
  cell,
  fieldsFor,
  blankTrigger,
  triggerSummary,
  triggerErrors,
  triggerForm,
  triggerFromForm,
};
const openEditor = (env: Env, root: string, path: string): Promise<void> => openFile(env, root, path);
const hooks = {
  API_PINNED,
  MD,
  S,
  activeSession,
  agents: { reads: agentReads, graph: graphProbe, refresh: refreshAgents },
  apiCurl,
  apiLib,
  apiLoadSpec,
  apiPick,
  apiSend,
  apiState,
  applyLayout,
  closePalette,
  closeSession,
  createEnv,
  curEnv,
  currentWs,
  get desktop(): Desktop | null {
    return desktop;
  },
  editor: editorProbe,
  gitStatus,
  mdEnt,
  mdSchema,
  mdState,
  moveToGroup,
  nativeFrame,
  nativeTerm,
  get nsRaf(): number {
    return nsRaf;
  },
  openEditor,
  openPalette,
  openSession,
  pickedProject,
  render,
  rt,
  runningCount,
  scanProjects,
  schedule,
  selProject,
  selectEnv,
  setHttpTransport,
  startJob,
  tailLines,
  toggleQuick,
  tx,
  workspaceActions,
};
export type MdNamespace = Readonly<typeof MD>;
export type LazyVtexTestHooks = Readonly<typeof hooks>;
Object.assign(window, { __lazyvtex: hooks });
