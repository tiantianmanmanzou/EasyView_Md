// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createLocalDiagramRenderer } from '../../blocks/diagrams/LocalDiagrams';
import { cleanupDom } from './HtmlDomCleanup';
import { processLocalDiagramBlocks } from './HtmlContentProcessors';

describe('local diagram export', () => {
  it('embeds images for all local formats and preserves source if a renderer fails', async () => {
    const container = document.createElement('div');
    const blocks = [
      ['puml', 'Alice -> Bob'],
      ['dot', 'digraph { a -> b }'],
      ['d2', 'a -> b'],
      ['xml', '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"/>'],
      ['plantuml', 'Preserve this source'],
      ['text', 'Keep ordinary code as code'],
    ];
    for (const [language, source] of blocks) {
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.className = `language-${language}`;
      code.textContent = source;
      pre.appendChild(code);
      container.appendChild(pre);
    }
    const dataUrl = 'data:image/svg+xml,%3Csvg%2F%3E';
    const render = vi.fn(async (_type, source) => {
      if (source === 'Preserve this source') throw new Error('Missing local renderer');
      return dataUrl;
    });

    await processLocalDiagramBlocks(container, render);

    expect(render.mock.calls).toEqual([
      ['plantuml', blocks[0][1]],
      ['graphviz', blocks[1][1]],
      ['d2', blocks[2][1]],
      ['bpmn', blocks[3][1]],
      ['plantuml', blocks[4][1]],
    ]);
    expect(cleanupDom(container)).toEqual([]);
    expect([...container.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual(Array(4).fill(dataUrl));
    expect([...container.querySelectorAll('pre')].map(pre => pre.textContent)).toEqual(['Preserve this source', 'Keep ordinary code as code']);
  });

  it('reuses successful local output and retries a failed render', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
    const renderPlantUml = vi.fn<(source: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error('Missing local renderer'))
      .mockResolvedValue(svg);
    const render = createLocalDiagramRenderer(renderPlantUml);

    await expect(render('plantuml', 'Alice -> Bob')).rejects.toThrow('Missing local renderer');
    const result = await render('plantuml', 'Alice -> Bob');
    expect(result).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    expect(await render('plantuml', '  Alice -> Bob  ')).toBe(result);
    expect(renderPlantUml).toHaveBeenCalledTimes(2);
  });
});
