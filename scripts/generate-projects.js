/* global hexo */

'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const nunjucks = require('nunjucks');

const env = new nunjucks.Environment(null, { autoescape: true });

const PROJECTS_TEMPLATE = `<div class="projects-page">
  {%- for section in sections %}
  <section class="projects-section" aria-labelledby="{{ section.headingId }}">
    <div class="projects-section-header">
      <h2 class="projects-heading" id="{{ section.headingId }}">{{ section.title }}</h2>
      {%- if section.subtitle %}
      <span class="projects-section-subtitle">{{ section.subtitle }}</span>
      {%- endif %}
    </div>
    {%- if section.layout === 'chips' %}
    <div class="projects-contrib">
      {%- for item in section.items %}
      <a class="project-contrib-chip" href="{{ item.url }}" target="_blank" rel="noopener">{{ item.name }}</a>
      {%- endfor %}
    </div>
    {%- else %}
    <div class="projects-grid">
      {%- for item in section.items %}
      <a class="project-card" href="{{ item.url }}" target="_blank" rel="noopener">
        <div class="project-card-head">
          <span class="project-card-name">{{ item.name }}</span>
          {%- if item.meta %}
          <span class="project-card-meta">{{ item.meta }}</span>
          {%- endif %}
        </div>
        {%- if item.desc %}
        <p class="project-card-desc">{{ item.desc }}</p>
        {%- endif %}
      </a>
      {%- endfor %}
    </div>
    {%- endif %}
  </section>
  {%- endfor %}
</div>`;

function sanitizeUrl(url) {
  const value = typeof url === 'string' ? url.trim() : '';
  if (!value) {
    return '';
  }
  if (/^https?:\/\//i.test(value) || value.startsWith('/')) {
    return value;
  }
  return '';
}

function normalizeSections(rawSections) {
  if (!Array.isArray(rawSections)) {
    return [];
  }

  return rawSections
    .map((section, index) => {
      if (!section || typeof section !== 'object') {
        return null;
      }
      const items = Array.isArray(section.items)
        ? section.items
            .map((item) => {
              if (!item || typeof item !== 'object') {
                return null;
              }
              const name =
                typeof item.name === 'string' ? item.name.trim() : '';
              const url = sanitizeUrl(item.url);
              if (!name || !url) {
                return null;
              }
              return {
                name,
                meta: typeof item.meta === 'string' ? item.meta.trim() : '',
                url,
                desc: typeof item.desc === 'string' ? item.desc.trim() : '',
              };
            })
            .filter(Boolean)
        : [];

      if (items.length === 0) {
        return null;
      }

      const rawId = typeof section.id === 'string' ? section.id.trim() : '';
      const safeId =
        rawId.replace(/[^a-zA-Z0-9_-]/g, '') || `section-${index + 1}`;

      return {
        headingId: `projects-${safeId}`,
        title: typeof section.title === 'string' ? section.title.trim() : '',
        subtitle:
          typeof section.subtitle === 'string' ? section.subtitle.trim() : '',
        layout: section.layout === 'chips' ? 'chips' : 'cards',
        items,
      };
    })
    .filter(Boolean);
}

hexo.extend.generator.register('projects', function () {
  const dataPath = path.join(__dirname, '../data/projects.yml');
  const raw = yaml.load(fs.readFileSync(dataPath, 'utf8')) || {};

  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim()
      : '项目';
  const subtitle =
    typeof raw.subtitle === 'string' && raw.subtitle.trim()
      ? raw.subtitle.trim()
      : '参与打造的产品、开源作品与折腾的小工具。';
  const sections = normalizeSections(raw.sections);

  const urlFor = this.extend.helper.get('url_for').bind(this);
  const targetPath = urlFor('projects/');
  const canonicalUrl = new URL(targetPath, this.config.url).href;

  const content = env.renderString(PROJECTS_TEMPLATE, { sections });

  return {
    path: 'projects/index.html',
    layout: ['page'],
    data: {
      title,
      description: subtitle,
      lang: this.config.language,
      comments: false,
      toc: { enable: false },
      permalink: canonicalUrl,
      content,
    },
  };
});
