/* global hexo */

'use strict';

const LANG_ALIASES = {
  'c++': 'cpp',
  conf: 'ini',
  ejs: 'html',
  plain: 'text',
  plaintext: 'text',
  plaintxt: 'text',
  txt: 'text',
};

const FENCE_RE = /^\s*(?:`{3,}|~{3,})\s*([^\s`~={]+)/gm;

let shikiPromise;
let highlighterPromise;
let bundledLangs;
const loadedLangs = new Set(['text']);

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getShikiConfig(config) {
  const cfg = config.shiki || {};
  const theme = cfg.theme || {};
  return {
    light: theme.light || 'github-light',
    dark: theme.dark || 'github-dark',
    lineNumber: cfg.line_number !== false,
  };
}

function normalizeLang(rawLang) {
  if (!rawLang) return { shikiLang: 'text', displayLang: 'plaintext' };
  const cleaned = String(rawLang).trim().toLowerCase();
  const aliased = LANG_ALIASES[cleaned] || cleaned;
  const displayLang = cleaned.replace(/[^a-z0-9_-]/g, '') || 'plaintext';
  return { shikiLang: aliased, displayLang };
}

const path = require('path');
const loadShiki = require(path.join(hexo.base_dir, 'helper/load-shiki.cjs'));

async function ensureHighlighter(config) {
  if (!shikiPromise) {
    shikiPromise = loadShiki();
  }
  const shiki = await shikiPromise;
  bundledLangs = shiki.bundledLanguages;

  if (!highlighterPromise) {
    const { light, dark } = getShikiConfig(config);
    highlighterPromise = shiki.createHighlighter({
      themes: [light, dark],
      langs: [],
    });
  }
  return highlighterPromise;
}

let cachedHighlighter = null;

// Preload Shiki and any languages referenced in the post before Hexo's
// synchronous backtick_code_block filter (priority 10) runs.
hexo.extend.filter.register(
  'before_post_render',
  async function preloadShikiLanguages(data) {
    if (this.config.syntax_highlighter !== 'shiki') return data;
    if (
      !data ||
      typeof data.content !== 'string' ||
      (!data.content.includes('```') && !data.content.includes('~~~'))
    ) {
      return data;
    }

    const highlighter = await ensureHighlighter(this.config);
    cachedHighlighter = highlighter;

    const toLoad = new Set();
    FENCE_RE.lastIndex = 0;
    let match;
    while ((match = FENCE_RE.exec(data.content)) !== null) {
      const { shikiLang } = normalizeLang(match[1]);
      if (
        shikiLang !== 'text' &&
        !loadedLangs.has(shikiLang) &&
        bundledLangs &&
        Object.prototype.hasOwnProperty.call(bundledLangs, shikiLang)
      ) {
        toLoad.add(shikiLang);
      }
    }

    if (toLoad.size > 0) {
      await highlighter.loadLanguage(...toLoad);
      for (const lang of toLoad) {
        loadedLangs.add(lang);
      }
    }

    return data;
  },
  5,
);

function formatStyle(htmlStyle) {
  if (!htmlStyle) return '';
  if (typeof htmlStyle === 'string') return htmlStyle;
  return Object.entries(htmlStyle)
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
}

hexo.extend.highlight.register(
  'shiki',
  function shikiHighlight(code, options = {}) {
    const { light, dark, lineNumber } = getShikiConfig(this.config);
    const { shikiLang, displayLang } = normalizeLang(options.lang);
    const firstLine = Number(options.firstLine || options.firstLineNumber) || 1;
    const markSet = new Set(Array.isArray(options.mark) ? options.mark : []);
    const showLineNumbers =
      typeof options.line_number === 'boolean'
        ? options.line_number
        : lineNumber;

    const activeLang =
      cachedHighlighter && loadedLangs.has(shikiLang) ? shikiLang : 'text';

    let linesHtml;
    let lineCount;

    if (cachedHighlighter && activeLang !== 'text') {
      const { tokens } = cachedHighlighter.codeToTokens(code, {
        lang: activeLang,
        themes: { light, dark },
        defaultColor: 'light',
      });
      lineCount = tokens.length;
      linesHtml = tokens
        .map((lineTokens, idx) => {
          const lineNum = firstLine + idx;
          const inner = lineTokens
            .map((token) => {
              const style = formatStyle(token.htmlStyle);
              const escaped = escapeHtml(token.content);
              return style
                ? `<span style="${escapeHtml(style)}">${escaped}</span>`
                : escaped;
            })
            .join('');
          const cls = markSet.has(lineNum) ? 'line marked' : 'line';
          return `<span class="${cls}">${inner}</span>`;
        })
        .join('<br>');
    } else {
      const rawLines = code.split('\n');
      lineCount = rawLines.length;
      linesHtml = rawLines
        .map((line, idx) => {
          const lineNum = firstLine + idx;
          const cls = markSet.has(lineNum) ? 'line marked' : 'line';
          return `<span class="${cls}">${escapeHtml(line)}</span>`;
        })
        .join('<br>');
    }

    const captionHtml = options.caption
      ? `<figcaption>${options.caption}</figcaption>`
      : '';

    if (showLineNumbers) {
      const gutterLines = Array.from(
        { length: lineCount },
        (_, idx) => `<span class="line">${firstLine + idx}</span>`,
      ).join('<br>');

      return `<figure class="highlight ${escapeHtml(displayLang)}">${captionHtml}<table><tr><td class="gutter"><pre>${gutterLines}</pre></td><td class="code"><pre>${linesHtml}</pre></td></tr></table></figure>`;
    }

    return `<figure class="highlight ${escapeHtml(displayLang)}">${captionHtml}<table><tr><td class="code"><pre>${linesHtml}</pre></td></tr></table></figure>`;
  },
);
