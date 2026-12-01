import { registerEditor } from '../features/editor/index.js';
import { registerEnvironments } from '../features/environments/index.js';
import { registerGit } from '../features/git/index.js';
import { startJob } from '../features/output/index.js';
import { registerProjects } from '../features/projects/index.js';
import { registerPullRequests } from '../features/pull-requests/index.js';
import { registerTerminal } from '../features/terminal/index.js';
import { bindHost } from '../platform/host.js';
import { onToast } from '../ui/toast.js';
import { setJobRunner } from './actions.js';
import { setMenuRenderer } from './menu.js';
import { setModalRenderer } from './modal.js';
import { setRender } from './scheduler.js';
import { renderMenu } from './shell/menu.js';
import { renderModal } from './shell/modals.js';
import { render } from './shell/render.js';
import { S, rt } from './state.js';

export function registerFeatures(): void {
  registerEnvironments();
  registerProjects();
  registerGit();
  registerTerminal();
  registerEditor();
  registerPullRequests();
}
export function wire(): void {
  bindHost(S, rt);
  onToast((shown) => (S.toast = shown));
  setRender(render);
  setModalRenderer(renderModal);
  setMenuRenderer(renderMenu);
  setJobRunner(startJob);
  registerFeatures();
}
