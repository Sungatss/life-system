import { Marked } from 'marked';

// Markdown for notes rendered with dangerouslySetInnerHTML. Raw HTML is shown as
// text, and links/images keep only web, mail, or in-page addresses.
const SAFE_URL = /^(https?:\/\/|mailto:|#)/i;

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const safeMarked = new Marked({
  breaks: true,
  gfm: true,
  renderer: {
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, tokens }) {
      // Returning false keeps marked's normal link output.
      return SAFE_URL.test(href.trim()) ? false : this.parser.parseInline(tokens);
    },
    image({ href, text }) {
      return SAFE_URL.test(href.trim()) ? false : escapeHtml(text);
    },
  },
});

export function renderSafeMarkdown(content) {
  try {
    return safeMarked.parse(content);
  } catch {
    return `<p>${escapeHtml(content)}</p>`;
  }
}
