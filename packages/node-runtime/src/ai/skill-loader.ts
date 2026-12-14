/**
 * Discovers Cursor / Claude Code / Codex style skills.
 *
 * Workspace roots win over home roots on id collision.
 * Built-in Cursor skills (`~/.cursor/skills-cursor`) are lowest priority.
 */

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AiChatSkillRef } from '@easyview/contracts';

export interface LoadedAiChatSkill extends AiChatSkillRef {
  /** Full markdown body after optional YAML frontmatter. */
  body: string;
  sourceDir: string;
}

/** Relative to a workspace root. Earlier = higher priority when merging. */
const WORKSPACE_SKILL_ROOTS = [
  path.join('.easyview', 'skills'),
  path.join('.cursor', 'skills'),
  path.join('.claude', 'skills'),
  path.join('.agents', 'skills'),
  path.join('.codex', 'skills'),
] as const;

/** Absolute under homedir. Earlier = higher priority. */
const HOME_SKILL_ROOTS = [
  path.join('.easyview', 'skills'),
  path.join('.cursor', 'skills'),
  path.join('.claude', 'skills'),
  path.join('.agents', 'skills'),
  path.join('.codex', 'skills'),
  path.join('.cursor', 'skills-cursor'),
] as const;

function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: raw.trim() };
  const meta: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key) meta[key] = value;
  }
  return { meta, body: match[2]!.trim() };
}

function normalizeSkillId(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

async function readSkillFile(filePath: string, folderName: string, sourceDir: string): Promise<LoadedAiChatSkill | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    const id = normalizeSkillId(meta.name || meta.id || folderName);
    if (!id || !body) return null;
    return {
      id,
      title: (meta.title || meta.name || folderName).trim() || id,
      description: (meta.description || '').trim(),
      body,
      sourceDir,
    };
  } catch {
    return null;
  }
}

async function scanAbsoluteRoot(absRoot: string, sourceLabel: string): Promise<LoadedAiChatSkill[]> {
  try {
    const entries = await fs.readdir(absRoot, { withFileTypes: true });
    const skills: LoadedAiChatSkill[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.')) continue;
      const skillFile = path.join(absRoot, entry.name, 'SKILL.md');
      const skill = await readSkillFile(skillFile, entry.name, sourceLabel);
      if (skill) skills.push(skill);
    }
    return skills;
  } catch {
    return [];
  }
}

function mergeSkills(layers: LoadedAiChatSkill[][]): LoadedAiChatSkill[] {
  // layers[0] is highest priority; walk low→high so high overwrites.
  const byId = new Map<string, LoadedAiChatSkill>();
  for (const layer of [...layers].reverse()) {
    for (const skill of layer) byId.set(skill.id, skill);
  }
  return [...byId.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/** Load all skills; workspace overrides home; home skills-cursor is last resort. */
export async function loadWorkspaceSkills(workspaceRootPath: string | null): Promise<LoadedAiChatSkill[]> {
  const home = os.homedir();
  const layers: LoadedAiChatSkill[][] = [];

  if (workspaceRootPath) {
    for (const relativeRoot of WORKSPACE_SKILL_ROOTS) {
      layers.push(await scanAbsoluteRoot(path.resolve(workspaceRootPath, relativeRoot), relativeRoot));
    }
  }
  for (const relativeRoot of HOME_SKILL_ROOTS) {
    layers.push(await scanAbsoluteRoot(path.join(home, relativeRoot), `~/${relativeRoot}`));
  }
  return mergeSkills(layers);
}

export async function listWorkspaceSkillRefs(
  workspaceRootPath: string | null,
  query = '',
): Promise<AiChatSkillRef[]> {
  const q = query.trim().toLowerCase();
  const skills = await loadWorkspaceSkills(workspaceRootPath);
  return skills
    .filter((skill) => {
      if (!q) return true;
      return (
        skill.id.includes(q)
        || skill.title.toLowerCase().includes(q)
        || skill.description.toLowerCase().includes(q)
      );
    })
    .map(({ id, title, description }) => ({ id, title, description }));
}

export async function loadSkillsByIds(
  workspaceRootPath: string | null,
  skillIds: readonly string[],
): Promise<LoadedAiChatSkill[]> {
  if (skillIds.length === 0) return [];
  const wanted = new Set(skillIds.map(normalizeSkillId).filter(Boolean));
  const all = await loadWorkspaceSkills(workspaceRootPath);
  return all.filter((skill) => wanted.has(skill.id));
}

export function formatSkillsForSystemPrompt(skills: readonly LoadedAiChatSkill[]): string {
  if (skills.length === 0) return '';
  const blocks = skills.map((skill) => {
    const header = `## Skill: ${skill.title} (\`/${skill.id}\`)`;
    const desc = skill.description ? `\n${skill.description}` : '';
    return `${header}${desc}\n\n${skill.body}`;
  });
  return `The user activated the following skills for this turn. Follow their instructions when relevant.\n\n${blocks.join('\n\n---\n\n')}`;
}
