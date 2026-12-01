import type { Env, Job } from './state.js';

export type JobEndListener = (env: Env, job: Job, selected: boolean) => void;
export type EnvListener = (env: Env) => void;
export type StatusListener = () => void;

const jobEndListeners: JobEndListener[] = [];
const envRemoveListeners: EnvListener[] = [];
const statusListeners: StatusListener[] = [];

export function onJobEnd(listener: JobEndListener): void {
  jobEndListeners.push(listener);
}
export function emitJobEnd(env: Env, job: Job, selected: boolean): void {
  for (const listener of jobEndListeners) listener(env, job, selected);
}
export function onEnvRemove(listener: EnvListener): void {
  envRemoveListeners.push(listener);
}
export function emitEnvRemove(env: Env): void {
  for (const listener of envRemoveListeners) listener(env);
}
export function onStatusChange(listener: StatusListener): void {
  statusListeners.push(listener);
}
export function emitStatusChange(): void {
  for (const listener of statusListeners) listener();
}
