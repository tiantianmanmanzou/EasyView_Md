import type { MermaidSvgRenderer } from '@easyview/editor-core';

interface MermaidHostReply {
  type?: 'mermaid-host-ready' | 'mermaid-result' | 'mermaid-error';
  token?: string;
  svg?: string;
  message?: string;
}

/**
 * Create a lazy hidden-iframe Mermaid renderer so Mermaid's interleaved SVG
 * geometry reads (`getBBox` / `getTotalLength` / `getBoundingClientRect`) run
 * against a minimal ~10-node document instead of triggering Blink full-document
 * style/layout flushes across large multi-table Markdown documents.
 */
export function createMermaidSandboxRenderer(): MermaidSvgRenderer {
  let iframe: HTMLIFrameElement | null = null;
  let readyPromise: Promise<HTMLIFrameElement> | null = null;
  let requestSeq = 0;
  const pending = new Map<string, { resolve: (res: { svg: string }) => void; reject: (err: Error) => void }>();

  const ensureHost = (): Promise<HTMLIFrameElement> => {
    if (readyPromise) return readyPromise;
    readyPromise = new Promise<HTMLIFrameElement>((resolve, reject) => {
      const frame = document.createElement('iframe');
      frame.src = './mermaid-host.html';
      frame.setAttribute('aria-hidden', 'true');
      frame.tabIndex = -1;
      frame.style.cssText =
        'position:fixed;left:-99999px;top:0;width:1200px;height:800px;border:0;visibility:hidden;pointer-events:none;';

      const timeout = setTimeout(() => {
        window.removeEventListener('message', onReady);
        frame.remove();
        iframe = null;
        readyPromise = null;
        reject(new Error('Mermaid sandbox host load timed out'));
      }, 10_000);

      const finishReady = () => {
        clearTimeout(timeout);
        window.removeEventListener('message', onReady);
        resolve(frame);
      };

      const onReady = (event: MessageEvent<MermaidHostReply>) => {
        if (event.source !== frame.contentWindow) return;
        if (event.data?.type === 'mermaid-host-ready') {
          finishReady();
        }
      };

      window.addEventListener('message', (event: MessageEvent<MermaidHostReply>) => {
        if (event.source !== frame.contentWindow) return;
        const msg = event.data;
        if (!msg || typeof msg.token !== 'string') return;
        const entry = pending.get(msg.token);
        if (!entry) return;
        pending.delete(msg.token);
        if (msg.type === 'mermaid-result' && typeof msg.svg === 'string') {
          entry.resolve({ svg: msg.svg });
        } else {
          entry.reject(new Error(msg.message || 'Mermaid render failed'));
        }
      });

      window.addEventListener('message', onReady);
      frame.addEventListener('error', () => {
        clearTimeout(timeout);
        window.removeEventListener('message', onReady);
        frame.remove();
        iframe = null;
        readyPromise = null;
        reject(new Error('Mermaid sandbox host failed to load'));
      });

      iframe = frame;
      document.body.appendChild(frame);
    });
    return readyPromise;
  };

  return async ({ id, text, isDark, fontFamily, themeVariables }) => {
    const frame = await ensureHost();
    const targetWindow = frame.contentWindow;
    if (!targetWindow) {
      throw new Error('Mermaid sandbox window unavailable');
    }
    const token = `m-req-${++requestSeq}`;
    return new Promise<{ svg: string }>((resolve, reject) => {
      pending.set(token, { resolve, reject });
      targetWindow.postMessage(
        {
          type: 'render-mermaid',
          token,
          id,
          text,
          isDark,
          fontFamily,
          themeVariables,
        },
        '*',
      );
    });
  };
}
