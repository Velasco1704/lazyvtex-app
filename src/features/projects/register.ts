import { onJobEnd } from '../../app/events.js';
import { scanAfterJob } from './service.js';

export function registerProjects(): void {
  onJobEnd(scanAfterJob);
}
