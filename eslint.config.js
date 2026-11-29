const browserGlobals = Object.fromEntries([
  ...Object.getOwnPropertyNames(globalThis),
  'window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage',
  'chrome', 'browser', 'self', 'Worker', 'DOMParser', 'XMLSerializer', 'Node',
  'NodeFilter', 'MutationObserver', 'ResizeObserver', 'requestAnimationFrame',
  'cancelAnimationFrame', 'indexedDB', 'IDBKeyRange', 'FileReader', 'Blob', 'File',
  'URL', 'AbortController', 'AbortSignal', 'TextEncoder', 'TextDecoder', 'crypto',
  'DOMException', 'CustomEvent', 'Event', 'HTMLElement', 'HTMLDialogElement',
  'getComputedStyle', 'innerHeight', 'innerWidth', 'matchMedia', 'performance',
].map(name => [name, 'readonly']));
export default [
  { ignores: ['node_modules/**', 'dist/**', 'src/vendor/**'] },
  { files: ['src/**/*.js', 'scripts/**/*.mjs', 'scripts/**/*.cjs', 'tests/**/*.js', '*.js'],
    languageOptions: { ecmaVersion: 'latest', globals: browserGlobals },
    rules: { 'no-unreachable': 'error', 'no-dupe-args': 'error', 'no-dupe-keys': 'error', 'no-unsafe-finally': 'error', 'constructor-super': 'error', 'valid-typeof': 'error' } },
  { files: ['scripts/**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
  { files: ['src/app.js', 'src/workspace-*.js', 'src/document-renderer.js', 'src/download-controller.js', 'src/recovery-controller.js', 'src/contracts.js', 'scripts/package-source.mjs'],
    rules: { 'no-undef': 'error', 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] } },
];
