import { onJobEnd } from '../../app/events.js';
import { setGitSlot } from '../../app/providers.js';
import { afterJob } from './service.js';
import { pullRequestBlock } from './ui/block.js';

export function registerPullRequests(): void {
  setGitSlot(pullRequestBlock);
  onJobEnd(afterJob);
}
