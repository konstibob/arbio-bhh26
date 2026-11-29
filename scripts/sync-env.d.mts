export interface WorktreePorts {
  convex: number;
  convexSite: number;
  web: number;
}

export const ports: WorktreePorts;
export function defaultPortsFor(dir?: string, env?: NodeJS.ProcessEnv): WorktreePorts;
export function isPortFree(port: number): Promise<boolean>;
export function resolveAvailablePorts(
  dir?: string,
  env?: NodeJS.ProcessEnv,
): Promise<WorktreePorts & { fallback: boolean }>;
export function readWorktreePorts(dir?: string, env?: NodeJS.ProcessEnv): WorktreePorts;
export function syncWebEnv(resolved?: WorktreePorts): void;
