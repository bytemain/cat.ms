/* global hexo */

'use strict';

const crypto = require('crypto');

const HASH_LENGTH = 8;
const TAG_RE = /<(link|script)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
const ATTR_RE =
  /(\b(?:href|src)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
const JSON_SCRIPT_RE =
  /(<script\b(?:"[^"]*"|'[^']*'|[^>"'])*\btype\s*=\s*(?:"application\/json"|'application\/json'|application\/json)(?:"[^"]*"|'[^']*'|[^>"'])*>)([\s\S]*?)(<\/script>)/gi;

function normalizeRoot(root) {
  const trimmed = String(root || '/').replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}

function normalizeRoutePath(routePath) {
  return String(routePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
}

function isHashableAssetRoute(routePath) {
  const normalized = normalizeRoutePath(routePath);
  return (
    /\.css$/i.test(normalized) ||
    (/^js\/.+\.js$/i.test(normalized) && !normalized.endsWith('/'))
  );
}

function readStreamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

function computeHash(buffer) {
  return crypto
    .createHash('sha256')
    .update(buffer)
    .digest('hex')
    .slice(0, HASH_LENGTH);
}

function appendHashToUrl(rawUrl, assetHashes) {
  if (typeof rawUrl !== 'string' || !rawUrl) {
    return rawUrl;
  }
  if (rawUrl.startsWith('//') || /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(rawUrl)) {
    return rawUrl;
  }

  const hashIdx = rawUrl.indexOf('#');
  const beforeHash = hashIdx === -1 ? rawUrl : rawUrl.slice(0, hashIdx);
  const hashPart = hashIdx === -1 ? '' : rawUrl.slice(hashIdx);
  const queryIdx = beforeHash.indexOf('?');
  const pathPart = queryIdx === -1 ? beforeHash : beforeHash.slice(0, queryIdx);
  const queryPart = queryIdx === -1 ? '' : beforeHash.slice(queryIdx + 1);

  const hash = assetHashes.get(pathPart);
  if (!hash) {
    return rawUrl;
  }
  if (queryPart && /(?:^|&)v=/.test(queryPart)) {
    return rawUrl;
  }

  const nextQuery = queryPart ? `${queryPart}&v=${hash}` : `v=${hash}`;
  return `${pathPart}?${nextQuery}${hashPart}`;
}

function rewriteJsonValue(value, assetHashes) {
  if (typeof value === 'string') {
    const updated = appendHashToUrl(value, assetHashes);
    return { value: updated, changed: updated !== value };
  }
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const result = rewriteJsonValue(item, assetHashes);
      if (result.changed) {
        changed = true;
      }
      return result.value;
    });
    return { value: changed ? next : value, changed };
  }
  if (value && typeof value === 'object') {
    let changed = false;
    const next = {};
    for (const [key, item] of Object.entries(value)) {
      const result = rewriteJsonValue(item, assetHashes);
      if (result.changed) {
        changed = true;
      }
      next[key] = result.value;
    }
    return { value: changed ? next : value, changed };
  }
  return { value, changed: false };
}

function rewriteHtml(html, assetHashes) {
  let updated = html.replace(TAG_RE, (tagMatch, tagName, attrs) => {
    const nextAttrs = attrs.replace(
      ATTR_RE,
      (attrMatch, prefix, doubleQuoted, singleQuoted, unquoted) => {
        if (doubleQuoted !== undefined) {
          const nextUrl = appendHashToUrl(doubleQuoted, assetHashes);
          return nextUrl === doubleQuoted ? attrMatch : `${prefix}"${nextUrl}"`;
        }
        if (singleQuoted !== undefined) {
          const nextUrl = appendHashToUrl(singleQuoted, assetHashes);
          return nextUrl === singleQuoted ? attrMatch : `${prefix}'${nextUrl}'`;
        }
        const nextUrl = appendHashToUrl(unquoted, assetHashes);
        return nextUrl === unquoted ? attrMatch : `${prefix}"${nextUrl}"`;
      },
    );
    return nextAttrs === attrs ? tagMatch : `<${tagName}${nextAttrs}>`;
  });

  updated = updated.replace(
    JSON_SCRIPT_RE,
    (scriptMatch, openTag, jsonBody, closeTag) => {
      if (!jsonBody || !jsonBody.trim()) {
        return scriptMatch;
      }
      let parsed;
      try {
        parsed = JSON.parse(jsonBody);
      } catch {
        return scriptMatch;
      }
      const result = rewriteJsonValue(parsed, assetHashes);
      if (!result.changed) {
        return scriptMatch;
      }
      return `${openTag}${JSON.stringify(result.value)}${closeTag}`;
    },
  );

  return updated;
}

hexo.extend.filter.register(
  'after_generate',
  async function hashLocalAssets() {
    const { route } = this;
    const root = normalizeRoot(this.config.root);
    const routeList = route.list();

    const assetRoutes = routeList.filter(isHashableAssetRoute);
    if (assetRoutes.length === 0) {
      return;
    }

    const assetHashes = new Map();
    await Promise.all(
      assetRoutes.map(async (routePath) => {
        const stream = route.get(routePath);
        if (!stream) {
          return;
        }
        const buffer = await readStreamToBuffer(stream);
        const hash = computeHash(buffer);
        const normalized = normalizeRoutePath(routePath);
        assetHashes.set(`${root}${normalized}`, hash);
        route.set(routePath, {
          data: buffer,
          modified: route.isModified(routePath),
        });
      }),
    );

    if (assetHashes.size === 0) {
      return;
    }

    const htmlRoutes = routeList.filter((routePath) =>
      /\.html$/i.test(routePath),
    );
    await Promise.all(
      htmlRoutes.map(async (routePath) => {
        const stream = route.get(routePath);
        if (!stream) {
          return;
        }
        const buffer = await readStreamToBuffer(stream);
        const html = buffer.toString('utf8');
        const updatedHtml = rewriteHtml(html, assetHashes);
        if (updatedHtml !== html) {
          route.set(routePath, updatedHtml);
        } else {
          route.set(routePath, {
            data: buffer,
            modified: route.isModified(routePath),
          });
        }
      }),
    );
  },
  20,
);
