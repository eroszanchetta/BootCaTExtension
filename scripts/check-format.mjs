import { spawnSync } from 'node:child_process';

// Grow this list as legacy files are changed. Avoid a repository-wide mechanical
// rewrite in the same change as controller extraction.
const files = [
  '.prettierrc.json',
  'eslint.config.js',
  'tsconfig.contracts.json',
  'src/app.js',
  'src/workspace-controller.js',
  'src/workspace-services.js',
  'src/document-renderer.js',
  'src/download-controller.js',
  'src/download-feedback-ui.js',
  'src/download-plan.js',
  'tests/download-resume.test.js',
  'src/recovery-controller.js',
  'src/recovery-feedback.js',
  'src/url-list-ui.js',
  'src/trash-icon.js',
  'src/contracts.js',
  'src/corpus-selection.js',
  'src/operation-feedback.js',
  'src/manual-intervention.js',
  'src/search-engines/google.js',
  'src/search-engines/duckduckgo.js',
  'src/search-engines/ecosia.js',
  'src/document-formats/registry.js',
  'src/corpus-export/view.js',
  'scripts/package-source.mjs',
  'scripts/verify-source-build.mjs',
  'scripts/check-format.mjs',
  'scripts/type-contract-fixtures.ts',
  'tests/helpers/workspace.js',
  'tests/source-package.test.js',
  'tests/recovery-reveal.test.js',
  'tests/url-list.test.js',
  'tests/recovery-feedback.test.js',
  'tests/workspace-controller.test.js',
];
const result = spawnSync(
  process.execPath,
  [
    'node_modules/prettier/bin/prettier.cjs',
    process.argv.includes('--write') ? '--write' : '--check',
    ...files,
  ],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
