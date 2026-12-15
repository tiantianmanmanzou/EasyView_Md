import MarkdownIt from "markdown-it";

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
});

const HTML_CACHE_MAX = 64;
const htmlCache = new Map<string, string>();

function cacheHtml(markdown: string, html: string) {
  if (htmlCache.has(markdown)) {
    htmlCache.delete(markdown);
  }
  htmlCache.set(markdown, html);
  if (htmlCache.size > HTML_CACHE_MAX) {
    const oldest = htmlCache.keys().next().value;
    if (oldest !== undefined) {
      htmlCache.delete(oldest);
    }
  }
}

/** Render stored markdown to sanitized-ish HTML for the read-only overlay. */
export function renderTextBoxMarkdown(markdown: string) {
  if (!markdown.trim()) {
    return "";
  }
  const cached = htmlCache.get(markdown);
  if (cached !== undefined) {
    // Refresh LRU order.
    htmlCache.delete(markdown);
    htmlCache.set(markdown, cached);
    return cached;
  }
  const html = md.render(markdown);
  cacheHtml(markdown, html);
  return html;
}
