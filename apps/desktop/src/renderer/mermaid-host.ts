import mermaid from 'mermaid';

interface RenderMermaidRequest {
  type: 'render-mermaid';
  token: string;
  id: string;
  text: string;
  isDark: boolean;
  fontFamily?: string;
  themeVariables?: Record<string, string>;
}

let renderQueue: Promise<void> = Promise.resolve();

function notifyParent(payload: Record<string, unknown>): void {
  window.parent.postMessage(payload, '*');
}

window.addEventListener('message', (event: MessageEvent<RenderMermaidRequest>) => {
  if (event.source !== window.parent) return;
  const message = event.data;
  if (!message || message.type !== 'render-mermaid' || typeof message.token !== 'string') return;

  renderQueue = renderQueue.then(async () => {
    try {
      if (message.fontFamily) {
        document.body.style.fontFamily = message.fontFamily;
      }
      mermaid.initialize({
        startOnLoad: false,
        suppressErrorRendering: true,
        flowchart: { wrappingWidth: 320 },
        gantt: { useWidth: 700 },
        pie: { useWidth: 700 },
        fontSize: 12,
        fontFamily: message.fontFamily,
        theme: message.isDark ? 'dark' : 'base',
        darkMode: message.isDark,
        themeVariables: message.isDark ? undefined : message.themeVariables,
      });
      const result = await mermaid.render(message.id, message.text);
      // Remove any transient elements Mermaid left in this host document between diagrams.
      document.getElementById(message.id)?.remove();
      document.getElementById(`d${message.id}`)?.remove();
      notifyParent({ type: 'mermaid-result', token: message.token, svg: result.svg });
    } catch (error) {
      document.getElementById(message.id)?.remove();
      document.getElementById(`d${message.id}`)?.remove();
      notifyParent({
        type: 'mermaid-error',
        token: message.token,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });
});

notifyParent({ type: 'mermaid-host-ready' });
