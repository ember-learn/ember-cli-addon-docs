'use strict';

/*
  Compiles AddonDocs' styles with Tailwind CSS v4 while keeping the class
  names AddonDocs has always used (`docs-flex`, `md:docs-px-4`,
  `hover:docs-bg-black`, `docs--mb-4`).

  Tailwind v4 only supports variant-style prefixes (`docs:flex`,
  `docs:md:px-4`), so this plugin translates between the two formats:

  1. It scans the content directories for `docs-` classes and turns them into
     Tailwind v4 candidates (`md:docs-px-4` -> `docs:md:px-4`).
  2. It rewrites `@apply` rules the same way, and replaces `@tailwind base`
     with the AddonDocs theme and Tailwind's preflight.
  3. It compiles the stylesheet with Tailwind and renames the generated
     selectors back (`.docs\:md\:px-4` -> `.md\:docs-px-4`).
  4. It unwraps Tailwind's cascade layers, so the generated CSS keeps the
     unlayered cascade AddonDocs' styles have always had (layered utilities
     would lose to any unlayered style in the host app, like `a { color }`).
  5. It flattens the CSS nesting Tailwind emits and writes breakpoints as
     `min-width` queries, so the CSS works in the same browsers as before.
*/

const fs = require('fs');
const path = require('path');
const postcss = require('postcss');
const postcssNested = require('postcss-nested');
const { compile } = require('tailwindcss');

const PREFIX = 'docs';
const CLASS_PREFIX = `${PREFIX}-`;
const THEME_FILE = path.join(__dirname, 'theme.css');
const PREFLIGHT_FILE = require.resolve('tailwindcss/preflight.css');
const COMPAT_FILE = path.join(__dirname, 'compat.css');

const CONTENT_EXTENSIONS = /\.(hbs|handlebars|html|md|js|ts|gjs|gts)$/;
const IGNORED_DIRS = new Set([
  'node_modules',
  'bower_components',
  'dist',
  'tmp',
]);

// `docs-` classes AddonDocs defines in its own stylesheets that share a name
// with a Tailwind v4 utility. Generating the utility would change them.
const RESERVED = new Set(['container']);

const TOKEN = /(?<![\w-])(?:[\w-]+:)*docs-[\w\-/.%[\]#]+/g;

function walk(dir, files) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (let entry of entries) {
    if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) {
      continue;
    }
    let fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, files);
    } else if (CONTENT_EXTENSIONS.test(entry.name)) {
      files.add(fullPath);
    }
  }
  return files;
}

// `md:docs-px-4` -> `docs:md:px-4`
function toCandidate(className) {
  let variants = className.split(':');
  let utility = variants.pop();
  if (!utility.startsWith(CLASS_PREFIX)) {
    return null;
  }
  utility = utility.slice(CLASS_PREFIX.length).replace(/\.$/, '');
  if (!utility || RESERVED.has(utility)) {
    return null;
  }
  return [PREFIX, ...variants, utility].join(':');
}

// `docs:md:px-4` -> `md:docs-px-4`
function fromCandidate(candidate) {
  let variants = candidate.split(':');
  variants.shift();
  let utility = variants.pop();
  return [...variants, `${CLASS_PREFIX}${utility}`].join(':');
}

function escapeClassName(className) {
  return className.replace(/[^\w-]/g, '\\$&');
}

const CLASS_SELECTOR = new RegExp(`\\.${PREFIX}\\\\:((?:\\\\.|[\\w-])+)`, 'g');

function renameSelector(selector) {
  return selector.replace(CLASS_SELECTOR, (match, escaped) => {
    let candidate = `${PREFIX}:${escaped.replace(/\\(.)/g, '$1')}`;
    return `.${escapeClassName(fromCandidate(candidate))}`;
  });
}

function scanCandidates(contentDirs) {
  let files = new Set();
  for (let dir of contentDirs) {
    walk(dir, files);
  }
  let candidates = new Set();
  for (let file of files) {
    let source = fs.readFileSync(file, 'utf8');
    for (let [className] of source.matchAll(TOKEN)) {
      let candidate = toCandidate(className);
      if (candidate) {
        candidates.add(candidate);
      }
    }
  }
  return candidates;
}

function unwrapLayers(root) {
  root.walkAtRules('layer', (atRule) => {
    if (atRule.nodes) {
      atRule.replaceWith(atRule.nodes);
    } else {
      atRule.remove();
    }
  });
}

module.exports = function docsTailwind(options = {}) {
  return {
    postcssPlugin: 'ember-cli-addon-docs-tailwind',

    async Once(root, { result }) {
      root.walkAtRules('tailwind', (atRule) => {
        if (atRule.params === 'base') {
          atRule.replaceWith(
            postcss.parse(
              [THEME_FILE, PREFLIGHT_FILE, COMPAT_FILE]
                .map((file) => fs.readFileSync(file, 'utf8'))
                .join('\n'),
            ).nodes,
          );
        } else if (atRule.params === 'components') {
          atRule.remove();
        }
      });

      root.walkAtRules('apply', (atRule) => {
        atRule.params = atRule.params
          .split(/\s+/)
          .map((className) => toCandidate(className) || className)
          .join(' ');
      });

      let contentDirs =
        typeof options.content === 'function'
          ? options.content()
          : options.content || [];
      let candidates = scanCandidates(contentDirs);

      let compiler = await compile(root.toString(), {
        base: path.dirname(result.opts.from || THEME_FILE),
        async loadStylesheet(id, base) {
          throw new Error(
            `ember-cli-addon-docs: unexpected @import "${id}" from ${base}`,
          );
        },
      });
      // Tailwind leaves CSS nesting in its output (its own CLI flattens it
      // with Lightning CSS). Flatten it so CSS minifiers and older browsers
      // in host apps can handle it.
      let { root: output } = await postcss([postcssNested]).process(
        compiler.build([...candidates]),
        { from: result.opts.from },
      );

      unwrapLayers(output);
      // Tailwind v4 writes breakpoints as range queries, which need Safari
      // 16.4+. Keep Tailwind v1's `min-width` queries.
      output.walkAtRules('media', (atRule) => {
        atRule.params = atRule.params.replace(
          /\(width >= ([^)]+)\)/g,
          '(min-width: $1)',
        );
      });
      output.walkRules((rule) => {
        rule.selector = renameSelector(rule.selector);
      });

      root.removeAll();
      root.append(output.nodes);
    },
  };
};

module.exports.postcss = true;
module.exports.toCandidate = toCandidate;
module.exports.fromCandidate = fromCandidate;
module.exports.renameSelector = renameSelector;
