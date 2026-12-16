/* global hexo */

'use strict';

const yaml = require('js-yaml');
const fs = require('fs');
const path = require('path');
const nunjucks = require('nunjucks');

const env = new nunjucks.Environment(null, { autoescape: true });

const FRIENDS_TEMPLATE = `<ul class="friends-list">
  {%- for item in items %}
  <li class="friend-item">
    <a class="name" href="{{ item.href }}" target="_blank" rel="noopener noreferrer">{{ item.name }}</a>
    <span class="intro">{{ item.intro }}</span>
  </li>
  {%- endfor %}
</ul>`;

const FRIENDS_REDIRECT_TEMPLATE = `<!DOCTYPE html>
<html lang="{{ lang }}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <meta http-equiv="refresh" content="0; url={{ targetPath }}">
  <link rel="canonical" href="{{ canonicalUrl }}">
  <title>正在跳转到友链 | {{ siteTitle }}</title>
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
  <p>友链已合并至关于页，正在跳转到 <a href="{{ targetPath }}">友链</a>…</p>
</body>
</html>`;

hexo.extend.tag.register(
  'friends',
  function () {
    const friends = yaml.load(
      fs.readFileSync(path.join(__dirname, '../data/friends.yml'), 'utf8'),
    );
    const items = Object.entries(friends).map(([name, friend]) => ({
      name,
      href: friend.href,
      intro: friend.intro,
    }));
    return env.renderString(FRIENDS_TEMPLATE, { items });
  },
  {},
);

hexo.extend.generator.register('friends-redirect', function () {
  const urlFor = this.extend.helper.get('url_for').bind(this);
  const aboutPath = urlFor('about/');
  const targetPath = `${aboutPath}#friends`;
  const canonicalUrl = new URL(aboutPath, this.config.url).href;

  const html = env.renderString(FRIENDS_REDIRECT_TEMPLATE, {
    lang: this.config.language || 'zh-CN',
    targetPath,
    targetPathJson: JSON.stringify(targetPath),
    canonicalUrl,
    siteTitle: this.config.title || '',
  });

  return {
    path: 'friends/index.html',
    data: html,
  };
});
