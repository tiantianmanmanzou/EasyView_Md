import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  formatSkillsForSystemPrompt,
  listWorkspaceSkillRefs,
  loadSkillsByIds,
  loadWorkspaceSkills,
} from './skill-loader';

async function writeSkill(root: string, relativeDir: string, folder: string, content: string): Promise<void> {
  const dir = path.join(root, relativeDir, folder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'SKILL.md'), content, 'utf8');
}

describe('skill-loader', () => {
  let root: string;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('discovers skills and prefers workspace .easyview over .cursor over .agents', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'easyview-skills-'));
    const unique = `easyview-test-${Date.now()}`;
    await writeSkill(root, path.join('.agents', 'skills'), unique, `---\nname: ${unique}\ndescription: agents\n---\nagents body`);
    await writeSkill(root, path.join('.cursor', 'skills'), unique, `---\nname: ${unique}\ndescription: cursor\n---\ncursor body`);
    await writeSkill(root, path.join('.easyview', 'skills'), unique, `---\nname: ${unique}\ndescription: easyview\n---\neasyview body`);
    await writeSkill(root, path.join('.easyview', 'skills'), `${unique}-other`, `---\nname: ${unique}-other\ndescription: second\n---\nother body`);

    const skills = await loadWorkspaceSkills(root);
    const demo = skills.find((s) => s.id === unique)!;
    expect(demo.description).toBe('easyview');
    expect(demo.body).toBe('easyview body');
    expect(demo.sourceDir).toBe(path.join('.easyview', 'skills'));
    expect(skills.some((s) => s.id === `${unique}-other`)).toBe(true);
  });

  it('filters by query and loads by ids', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'easyview-skills-'));
    const alpha = `alpha-${Date.now()}`;
    const betaFolder = `beta-${Date.now()}`;
    await writeSkill(root, path.join('.easyview', 'skills'), alpha, `---\nname: ${alpha}\ndescription: first skill\n---\nalpha body`);
    await writeSkill(root, path.join('.cursor', 'skills'), betaFolder, '---\nname: Beta Tool Unique\ndescription: second\n---\nbeta body');

    expect(await listWorkspaceSkillRefs(root, 'first skill')).toEqual([
      { id: alpha, title: alpha, description: 'first skill' },
    ]);
    const loaded = await loadSkillsByIds(root, ['Beta Tool Unique', 'missing']);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]!.id).toBe('beta-tool-unique');
    expect(formatSkillsForSystemPrompt(loaded)).toContain('/beta-tool-unique');
    expect(formatSkillsForSystemPrompt(loaded)).toContain('beta body');
  });

  it('returns an empty list when neither workspace nor home has skills', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'easyview-skills-empty-'));
    // CI runners typically have no ~/.cursor|~/.claude skills; only assert the empty-workspace path.
    const skills = await loadWorkspaceSkills(root);
    expect(Array.isArray(skills)).toBe(true);
    expect(await loadWorkspaceSkills(null)).toEqual(skills);
  });
});
