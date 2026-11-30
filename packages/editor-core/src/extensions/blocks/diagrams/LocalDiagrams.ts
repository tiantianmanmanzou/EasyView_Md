import type { EditorHostSubscription, EditorHostTransport } from '@easyview/contracts';

export type LocalDiagramType = 'plantuml' | 'graphviz' | 'd2' | 'bpmn';
export type RenderLocalDiagram = (type: LocalDiagramType, source: string) => Promise<string>;

const MAX_SOURCE_BYTES = 128 * 1024;
const MAX_SVG_BYTES = 2 * 1024 * 1024;
const MAX_CACHED_DIAGRAMS = 16;

let graphviz: ReturnType<typeof import('@viz-js/viz')['instance']> | undefined;
let d2: Promise<import('@d2lang/d2').D2> | undefined;
let plantUmlQueue = Promise.resolve();

async function renderDiagram(
  type: LocalDiagramType,
  source: string,
  renderPlantUml: (source: string) => Promise<string>,
): Promise<string> {
  switch (type) {
    case 'plantuml': {
      const result = plantUmlQueue.then(() => renderPlantUml(source));
      plantUmlQueue = result.then(() => {}, () => {});
      return result;
    }
    case 'graphviz':
      graphviz ??= import('@viz-js/viz').then(({ instance }) => instance());
      return (await graphviz).renderString(source, { format: 'svg' });
    case 'd2':
      d2 ??= import('@d2lang/d2').then(({ D2 }) => new D2());
      return (await d2).renderSVG(source);
    case 'bpmn': {
      const { renderBpmnSvg } = await import('./BpmnDiagram');
      return renderBpmnSvg(source);
    }
  }
}

export function createLocalDiagramRenderer(renderPlantUml: (source: string) => Promise<string>): RenderLocalDiagram {
  const cache = new Map<string, Promise<string>>();
  return (type, rawSource) => {
    const source = rawSource.trim();
    if (!source || new TextEncoder().encode(source).length > MAX_SOURCE_BYTES) {
      return Promise.reject(new Error('Invalid diagram or source exceeds 128 KiB.'));
    }
    const key = `${type}\n${source}`;
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      cache.set(key, cached);
      return cached;
    }

    const result = renderDiagram(type, source, renderPlantUml).then(svg => {
      if (new TextEncoder().encode(svg).length > MAX_SVG_BYTES) throw new Error('Diagram image exceeds 2 MiB.');
      // Image context disables scripts and external resources, including in exported HTML.
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    }).catch(error => {
      if (cache.get(key) === result) cache.delete(key);
      throw error;
    });
    cache.set(key, result);
    if (cache.size > MAX_CACHED_DIAGRAMS) cache.delete(cache.keys().next().value!);
    return result;
  };
}

export function requestLocalPlantUml(host: EditorHostTransport, documentId: string, source: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID();
    const timer = setTimeout(() => finish(new Error('Local PlantUML request timed out.')), 12_000);
    let subscription: EditorHostSubscription | undefined;
    function finish(result: string | Error): void {
      clearTimeout(timer);
      subscription?.unsubscribe();
      if (typeof result === 'string') resolve(result);
      else reject(result);
    }
    try {
      subscription = host.subscribe(message => {
        if (message.type !== 'plantUmlRendered' || message.requestId !== requestId) return;
        finish(message.result.ok ? message.result.svg : new Error(message.result.message));
      });
      Promise.resolve(host.postMessage({ type: 'renderPlantUml', requestId, documentId, source }))
        .catch(() => finish(new Error('Local PlantUML request failed.')));
    } catch {
      finish(new Error('Local PlantUML request failed.'));
    }
  });
}
