import type { API, Logging } from 'homebridge';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import { vi } from 'vitest';

export function createLog(): Logging {
  return Object.assign(vi.fn(), {
    prefix: 'Test', info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), log: vi.fn(),
  }) as unknown as Logging;
}

/**
 * Create the real API of the installed Homebridge (1.x: lib, 2.x: dist).
 */
export async function createApi(): Promise<API> {
  const root = resolve(__dirname, '../node_modules/homebridge');
  const file = ['dist/api.js', 'lib/api.js'].map((name) => resolve(root, name)).find(existsSync);
  const { HomebridgeAPI } = await import(/* @vite-ignore */ pathToFileURL(file!).href);
  return new HomebridgeAPI();
}
