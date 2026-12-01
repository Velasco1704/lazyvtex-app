import { onJobEnd } from '../../app/events.js';
import { setGitGlance } from '../../app/providers.js';
import { gitInfo, resetAfterJob } from './service.js';
import { branchChip } from './ui/pane.js';

export function registerGit(): void {
  setGitGlance({ gitInfo, branchChip });
  onJobEnd(resetAfterJob);
}
