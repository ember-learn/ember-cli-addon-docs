'use strict';

const assert = require('chai').assert;
const fs = require('fs');
const os = require('os');
const path = require('path');
const postcss = require('postcss');
const docsTailwind = require('../../../lib/tailwind/postcss-plugin');

describe('Unit | tailwind postcss plugin', function () {
  let contentDir;

  beforeEach(function () {
    contentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'addon-docs-tailwind-'));
  });

  afterEach(function () {
    fs.rmSync(contentDir, { recursive: true, force: true });
  });

  async function compile(css, template = '') {
    fs.writeFileSync(path.join(contentDir, 'template.hbs'), template);
    let result = await postcss([
      docsTailwind({ content: [contentDir] }),
    ]).process(css, { from: path.join(contentDir, 'addon.css') });
    return result.css;
  }

  function rulesFor(css, selector) {
    let rules = [];
    postcss.parse(css).walkRules((rule) => {
      if (rule.selector === selector) {
        let parent = rule.parent.type === 'atrule' ? rule.parent : null;
        rules.push({
          media: parent ? parent.params : null,
          decls: rule.nodes.map((decl) => `${decl.prop}: ${decl.value}`),
        });
      }
    });
    return rules;
  }

  it('converts between docs- class names and Tailwind v4 candidates', function () {
    assert.strictEqual(docsTailwind.toCandidate('docs-flex'), 'docs:flex');
    assert.strictEqual(
      docsTailwind.toCandidate('md:docs-px-4'),
      'docs:md:px-4',
    );
    assert.strictEqual(docsTailwind.toCandidate('docs--mb-4'), 'docs:-mb-4');
    assert.strictEqual(docsTailwind.toCandidate('flex'), null);
    assert.strictEqual(docsTailwind.toCandidate('docs-container'), null);

    assert.strictEqual(
      docsTailwind.fromCandidate('docs:hover:bg-black'),
      'hover:docs-bg-black',
    );
    assert.strictEqual(
      docsTailwind.renameSelector('.docs\\:md\\:w-1\\/2'),
      '.md\\:docs-w-1\\/2',
    );
    assert.strictEqual(
      docsTailwind.renameSelector(
        '.docs\\:group-hover\\:opacity-100:is(:where(.docs\\:group):hover *)',
      ),
      '.group-hover\\:docs-opacity-100:is(:where(.docs-group):hover *)',
    );
  });

  it('generates the docs- utilities used in content files', async function () {
    let css = await compile(
      '@tailwind base;\n@tailwind utilities;',
      '<div class="docs-flex md:docs-px-4 hover:docs-bg-black docs--mb-4 docs-w-90% docs-whitespace-no-wrap"></div>',
    );

    assert.deepEqual(rulesFor(css, '.docs-flex'), [
      { media: null, decls: ['display: flex'] },
    ]);
    assert.deepEqual(rulesFor(css, '.md\\:docs-px-4'), [
      {
        media: '(min-width: 768px)',
        decls: ['padding-inline: var(--docs-padding-4)'],
      },
    ]);
    assert.deepEqual(rulesFor(css, '.hover\\:docs-bg-black:hover'), [
      {
        media: '(hover: hover)',
        decls: ['background-color: var(--docs-color-black)'],
      },
    ]);
    assert.deepEqual(rulesFor(css, '.docs--mb-4'), [
      {
        media: null,
        decls: ['margin-bottom: calc(var(--docs-margin-4) * -1)'],
      },
    ]);
    assert.deepEqual(rulesFor(css, '.docs-w-90\\%'), [
      { media: null, decls: ['width: var(--docs-width-90\\%)'] },
    ]);
    assert.deepEqual(rulesFor(css, '.docs-whitespace-no-wrap'), [
      { media: null, decls: ['white-space: nowrap'] },
    ]);
    assert.include(css, '--docs-color-black: #22292f;');
  });

  it('does not generate utilities outside the AddonDocs theme', async function () {
    let css = await compile(
      '@tailwind utilities;',
      '<div class="docs-p-7 docs-bg-red-500 docs-container flex"></div>',
    );

    assert.notInclude(css, 'docs-p-7');
    assert.notInclude(css, 'docs-bg-red-500');
    assert.notInclude(css, 'docs-container');
    assert.notInclude(css, '.flex');
  });

  it('applies docs- utilities and leaves the CSS unlayered and unnested', async function () {
    let css = await compile(
      '@tailwind base;\n@tailwind utilities;\n.btn { @apply docs-px-4 md:docs-px-6 docs-outline-hidden; }',
    );

    assert.notInclude(css, '@layer');
    assert.notInclude(css, '@apply');
    assert.deepEqual(rulesFor(css, '.btn'), [
      {
        media: null,
        decls: [
          'padding-inline: var(--docs-padding-4)',
          '--tw-outline-style: none',
          'outline-style: none',
        ],
      },
      {
        media: '(forced-colors: active)',
        decls: ['outline: 2px solid transparent', 'outline-offset: 2px'],
      },
      {
        media: '(min-width: 768px)',
        decls: ['padding-inline: var(--docs-padding-6)'],
      },
    ]);
  });
});
