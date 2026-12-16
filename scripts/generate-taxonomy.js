/* global hexo */

'use strict';

const nunjucks = require('nunjucks');

const env = new nunjucks.Environment(null, { autoescape: true });

const TAXONOMY_TEMPLATE = `<div class="taxonomy-page">
  {%- if categories.length %}
  <section class="taxonomy-section" aria-labelledby="taxonomy-categories">
    <h2 class="taxonomy-heading" id="taxonomy-categories"><span>分类</span><span class="taxonomy-total">{{ categories.length }}</span></h2>
    <div class="taxonomy-chips">
      {%- for item in categories %}
      <a class="taxonomy-chip" href="{{ item.href }}"><span class="taxonomy-chip-name">{{ item.name }}</span><span class="taxonomy-chip-count">{{ item.count }}</span></a>
      {%- endfor %}
    </div>
  </section>
  {%- endif %}
  {%- if tags.length %}
  <section class="taxonomy-section" aria-labelledby="taxonomy-tags">
    <h2 class="taxonomy-heading" id="taxonomy-tags"><span>标签</span><span class="taxonomy-total">{{ tags.length }}</span></h2>
    <div class="taxonomy-chips">
      {%- for item in tags %}
      <a class="taxonomy-chip" href="{{ item.href }}"><span class="taxonomy-chip-name">{{ item.name }}</span><span class="taxonomy-chip-count">{{ item.count }}</span></a>
      {%- endfor %}
    </div>
  </section>
  {%- endif %}
</div>`;

const REDIRECT_TEMPLATE = `<!DOCTYPE html>
<html lang="{{ lang }}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <meta http-equiv="refresh" content="0; url={{ targetPath }}">
  <link rel="canonical" href="{{ canonicalUrl }}">
  <title>正在跳转到分类与标签 | {{ siteTitle }}</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      padding: 48px 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "PingFang SC", sans-serif;
      font-size: 14px;
      line-height: 1.6;
      color: #52525b;
      background: #ffffff;
      text-align: center;
    }
    a { color: #18181b; }
    @media (prefers-color-scheme: dark) {
      body { color: #a1a1aa; background: #111113; }
      a { color: #f4f4f5; }
    }
  </style>
  <script>window.location.replace({{ targetPathJson | safe }});</script>
</head>
<body>
  <p>分类与标签已合并，正在跳转到 <a href="{{ targetPath }}">分类与标签</a>…</p>
</body>
</html>`;

function compareTaxonomyItems(a, b) {
  if (b.count !== a.count) {
    return b.count - a.count;
  }
  const cmp = a.name.localeCompare(b.name, 'zh-CN', {
    sensitivity: 'base',
    numeric: true,
  });
  if (cmp !== 0) {
    return cmp;
  }
  return a.name.localeCompare(b.name, 'en');
}

function buildCategoryItems(categories, urlFor) {
  const raw = categories.toArray();
  const byId = new Map(raw.map((cat) => [cat._id, cat]));

  return raw
    .filter((cat) => cat.length > 0)
    .map((cat) => {
      const names = [cat.name];
      const visited = new Set([cat._id]);
      let parentId = cat.parent;
      while (parentId && byId.has(parentId) && !visited.has(parentId)) {
        visited.add(parentId);
        const parent = byId.get(parentId);
        names.unshift(parent.name);
        parentId = parent.parent;
      }
      return {
        name: names.join(' / '),
        count: cat.length,
        href: urlFor(cat.path),
      };
    })
    .sort(compareTaxonomyItems);
}

function buildTagItems(tags, urlFor) {
  return tags
    .toArray()
    .filter((tag) => tag.length > 0)
    .map((tag) => ({
      name: tag.name,
      count: tag.length,
      href: urlFor(tag.path),
    }))
    .sort(compareTaxonomyItems);
}

hexo.extend.generator.register('taxonomy', function (locals) {
  const urlFor = this.extend.helper.get('url_for').bind(this);
  const tagDir = (this.config.tag_dir || 'tags').replace(/^\/+|\/+$/g, '');
  const categoryDir = (this.config.category_dir || 'categories').replace(
    /^\/+|\/+$/g,
    '',
  );
  const targetPath = urlFor(`${tagDir}/`);
  const canonicalUrl = new URL(targetPath, this.config.url).href;

  const categories = buildCategoryItems(locals.categories, urlFor);
  const tags = buildTagItems(locals.tags, urlFor);

  const content = env.renderString(TAXONOMY_TEMPLATE, { categories, tags });
  const redirectHtml = env.renderString(REDIRECT_TEMPLATE, {
    lang: this.config.language || 'zh-CN',
    targetPath,
    targetPathJson: JSON.stringify(targetPath),
    canonicalUrl,
    siteTitle: this.config.title || '',
  });

  return [
    {
      path: `${tagDir}/index.html`,
      layout: ['page'],
      data: {
        title: '分类与标签',
        lang: this.config.language,
        comments: false,
        toc: { enable: false },
        permalink: canonicalUrl,
        content,
      },
    },
    {
      path: `${categoryDir}/index.html`,
      data: redirectHtml,
    },
  ];
});
