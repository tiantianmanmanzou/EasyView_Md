import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderPlantUmlLocally } from './plantuml';

afterEach(() => vi.unstubAllEnvs());

describe('local PlantUML renderer', () => {
  it('requires an explicitly configured JAR', async () => {
    vi.stubEnv('EASYVIEW_PLANTUML_JAR', '');
    await expect(renderPlantUmlLocally('Alice -> Bob')).rejects.toThrow('EASYVIEW_PLANTUML_JAR');
  });

  it('rejects a JAR whose digest does not match the pinned sandboxed renderer', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'easyview-plantuml-'));
    try {
      const jar = path.join(directory, 'plantuml.jar');
      await writeFile(jar, 'untrusted JAR');
      vi.stubEnv('EASYVIEW_PLANTUML_JAR', jar);
      await expect(renderPlantUmlLocally('Alice -> Bob')).rejects.toThrow('could not be verified');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
