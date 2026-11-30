# BootCaT development guide

[Documentation index](README.md) · [User guide](USER-GUIDE.md)

Build, load and test the shared Chromium/Firefox codebase from the repository root. For extension points, see [Extending BootCaT](EXTENDING-BOOTCAT.md).

- [Updating from the original repository layout](#updating-from-the-original-repository-layout)
- [Requirements](#requirements)
- [Build and load](#build-and-load)
- [Source layout](#source-layout)
- [Compatibility decisions](#compatibility-decisions)
- [Testing](#testing)
- [Portable-project browser checks](#portable-project-browser-checks)
- [PDF.js security updates](#pdfjs-security-updates)
- [Packaging and distribution](#packaging-and-distribution)
- [Release version](#release-version)
- [Licence and publication](#licence-and-publication)
- [Chrome Web Store submission](#chrome-web-store-submission)
- [Collaboration](#collaboration)
- [Floating-control implementation](#floating-control-implementation)
- [Official references](#official-references)

## Updating from the original repository layout

Before switching an existing development installation, save the current project as a .bootcat file if available, or export its corpus and retain any other data supported by that version. The generated folder is a different extension path in Chrome, so it can create a new extension identity with separate local storage. Keep the old instance until you have saved the data you need. Firefox and Chromium always have separate extension storage. Use Save Project to download a complete .bootcat file, then Open Project in the other installation. Browser profiles remain independent; projects are not automatically synchronized.

After updating the source, build from the repository root:

```sh
npm ci
npm run build
```

The repository root no longer contains a loadable manifest. Edit `src/`, rebuild, and load the matching generated folder below. Do not edit `dist/`: the next build replaces it. Run `npm ci` after dependency changes to install the pinned dependencies. Subsequent builds work offline; PDF.js, its worker, character maps, standard fonts and licences are copied into both extension packages. No CDN is used at runtime.

## Requirements

- Node.js 24 (the CI version; the package declares a minimum of 22.15) for building, packaging and tests. Node is a developer tool; extension users do not need it.
- Target browsers: Chromium/Chrome 120+ and Firefox desktop 140+ (including Firefox ESR 140). These are declared targets; see validation limits below.
- Python 3 additionally for the automated ZIP/DOCX fixture tests (standard library only).

## Build and load

| Target | Build command | Load this folder |
| --- | --- | --- |
| Chrome / Chromium | `npm run build:chromium` | `dist/chromium/` |
| Firefox | `npm run build:firefox` | `dist/firefox/` |
| Both | `npm run build` | Both folders above |

**Chrome/Chromium:** open `chrome://extensions`, enable Developer mode and choose Load unpacked → `dist/chromium`. After source changes, rebuild, click Reload on the extension and reopen the workspace. Edge/Brave may use this build but are additional testing targets, not separately verified releases.

**Firefox:** open `about:debugging#/runtime/this-firefox`, choose Load Temporary Add-on and select `dist/firefox/manifest.json`. Temporary installs last until Firefox exits. Rebuild and use Reload on the debugging page after changes. Check site-access permissions if search collection or downloading is denied.

For development with Mozilla's `web-ext` tool:

```sh
npm run lint:firefox
npm run dev:firefox
```

`dev:firefox` launches a temporary installation. Rebuild after editing `src/`; the running tool watches the generated output. These commands use the pinned web-ext 10.8.0 through npm exec; a global installation is unnecessary. The first invocation needs internet access to populate npm's tool cache.

## Source layout

| Path | Responsibility |
| --- | --- |
| `src/` | Shared application modules, HTML and CSS |
| `src/extension-api.js` | Prefer `browser.*`, fall back to the supported Chromium `chrome.*` APIs |
| `src/background.js` | The same message/collection handler for both browser contexts |
| `src/engines.js` | Search provider detection and DOM adapters |
| `src/project-search-tabs.js`, `src/search-tabs-client.js`, `src/project-tabs-ui.js` | Session-only project tab ownership, explicit collection/close, and progress reporting |
| `src/tuples.js`, `src/seeds-ui.js` | Random unique seed combinations, editable tuples and explicit search-query opening |
| `src/extraction.js`, `src/binary-extraction.js`, `src/docx.js`, `src/corpus.js` | HTML/plain-text/PDF/DOCX extraction, inclusion and corpus export |
| `src/icons/`, `src/vendor/` | Shared logo, icons and bundled extractors/licences |
| `manifests/common.json` | Common name, permissions, interface and CSP |
| `manifests/chromium.json` | Chromium minimum version and module service worker |
| `manifests/firefox.json` | Firefox module background scripts, stable ID and minimum version |
| `scripts/` | Node build, local PDF.js asset bundling and ZIP packaging; browser smoke tests |
| `tests/` | Shared unit/build tests and real-DOM fixtures |
| `dist/` | Generated output, excluded from Git |

No frontend framework, transpiler or bundler is required. The build merges the common manifest with its browser override, copies shared source files, embeds the floating-control assets/functions and generates the external search-engine palette from packaged adapter definitions. The libraries in `src/vendor/` run locally with their upstream licences retained. No executable code is downloaded at runtime.

## Compatibility decisions

Firefox's MV3 background scripts use `background.scripts` with `type: module`; Chromium uses `background.service_worker`. The application module is identical. Longer download/extraction jobs stay in the workspace tab. Durable collection state stays in local storage.

Extension API access goes through one module. This is a namespace adapter, not a polyfill for unsupported APIs. Promise-returning operations are used for the API subset available at the declared browser minimums. The message listener retains its portable callback/`return true` asynchronous reply pattern. Injected search extraction is self-contained and does not reference either browser namespace.

Extension URLs are generated with `runtime.getURL()`. Workspace reuse checks tab URLs directly rather than building a browser-specific URL match pattern. No `chrome-extension://` scheme is assumed in application code. Browser-specific changes should remain in manifest overrides or a small compatibility helper, not duplicate application files.

## Testing

Run the complete CI checks before calling a package ready:

```sh
npm ci
npm run lint
npm run format:check
npm run check:types
npm test
npm audit --audit-level=high
npm run package
node scripts/verify-release-package.mjs
npm run verify:source
npm run lint:firefox
npm run test:popup
npm run test:browser
npm run test:portable
npm run test:interactions
```

Run packaging in a clean temporary checkout when release ZIPs must be preserved: packaging writes to `dist/packages/`. Clean-source verification uses tracked files; commit intended new files before verifying the source archive. CI runs in the pinned Playwright image and Node 24 environment. Store-installed upgrades, browser-owned toolbar UI and detector accuracy need separate evaluation.

Run `npm ci` before testing; the PDF tests use the pinned PDF.js package. They cover URL validation, downloading, encoding, extraction boundaries, corpus selection, library hashes, ZIP compatibility, API namespace selection, background messaging with both API namespaces, and the generated builds. Python 3 is used by the independent ZIP reader test.

Builds are checked for matching shared files, the correct manifests, required assets and safe replacement of generated output. Message tests simulate the Firefox namespace/scheme and the Chromium namespace/scheme; they do not substitute for live Firefox testing.

For real browser-DOM extraction fixtures, build with tests included:

```sh
node scripts/build.mjs all --with-tests
```

After loading a generated extension, open the workspace and replace `downloader.html` at the end of its address with `tests/browser-tests.html`. Twelve offline checks exercise both real extractors, Unicode, structural boundaries and script inertness. Standard builds omit this page.

The automated Chromium smoke test uses the pinned Playwright development dependency. Install its browser when needed:

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

The smoke test builds into a temporary folder/profile and routes all web requests to local fixtures. It checks the extraction page, actual script injection into a mock Google page, saved searches, download/extraction/ZIP with both extractors, workspace reuse and persistence. It never contacts real search engines. `CHROMIUM_EXECUTABLE_PATH` can select an existing compatible Chromium binary.

**Validation:** GitHub CI runs unit tests, packaging, Firefox validation, native Chromium/Firefox DOM workflows, the full Chromium extension and cross-browser portable-project checks using the pinned Playwright image. Current results belong to the tested commit, not this paragraph. Actual store-installed upgrade checks and browser-owned toolbar UI remain manual release checks; see the [release checklist](RELEASE-CHECKLIST-2.2.md) and [tested maintenance baseline](MAINTENANCE-BASELINE.md).

## Portable-project browser checks

`npm run test:portable` exchanges project files between native Chromium and Firefox in both directions. The full Chromium suite also exercises Save/Open, the file chooser, damaged imports, cancel/replacement, Save Project first and the inactive startup chooser. CI uses the official Playwright v1.62.1 Noble image; update its tag together with the exact Playwright dependency. Browser tests run as the image's `pwuser`, avoiding Firefox's root/home-ownership launch mismatch.

Actual completed `.bootcat` downloads are exercised in both engines, including a 12 MiB persisted original after import.

## PDF.js security updates

The PDF.js dependency is pinned to **6.5.438**, above the 6.2.108 fix for [GHSA-hq66-cqwq-w95j](https://github.com/advisories/GHSA-hq66-cqwq-w95j). After pulling this upgrade, run `npm ci`, `npm test`, `npm run build` and `npm audit`, then reload the extension. Rebuilding is required: updating node_modules alone does not replace the installed extension's copied PDF assets.

Normal builds apply the reviewed PDF.js store preparation described in [PDFJS-STORE-BUILD.md](PDFJS-STORE-BUILD.md); package verification checks the serialized ZIP contents.

Package generation and runtime loading share a single expected version in `src/pdfjs-version.js`. The build rejects a mismatched installed dependency, and extraction refuses a stale/mismatched PDF module before parsing bytes. The build packages only the parser and worker modules, not the PDF viewer or scripting sandbox. The extension retains its restrictive CSP; no PDF viewer scripting manager is instantiated. `enableScripting` is a viewer setting, not a `getDocument` option, so it is not passed to the parser as a purported workaround.

GitHub Actions installs dependencies on Node 24, runs the high-severity npm audit check, the full test suite and both browser packages for pull requests and main pushes. The 6.5.438 upgrade passed all these clean-install checks in [validation run 42987320430](https://github.com/eroszanchetta/BootCaTExtension/actions/runs/42987320430). This does not replace live browser worker/CSP verification.

## Packaging and distribution

```sh
npm run package
```

Produces `dist/packages/bootcat-chromium-<version>.zip` and `dist/packages/bootcat-firefox-<version>.zip`, each with its manifest at the ZIP root. Individual commands: `npm run package:chromium` and `npm run package:firefox`. Packages exclude development fixtures.

These are unsigned packages for review/upload, not store-published releases. Normal Firefox distribution requires Mozilla signing, whether listed on AMO or self-distributed. The Firefox development manifest includes a stable extension ID; its existing AMO data-collection/transmission declarations must be reviewed against the current update before submission. In particular, user-initiated searches send queries to the selected engine, even though corpus content is processed locally. No submission, signing or publication is performed by these build commands.

## Release version

`package.json` → `version` is the single release-version setting. The current source uses `2.2.0`, displayed as **BootCaT · 2.2** in the main-window footer; the popup has no version display. The next release is named **2.21**; agree its technical package/manifest representation during release preparation, as recorded in [PLAN-2.21.md](PLAN-2.21.md). Browser manifests and ZIP package filenames take the version from `package.json` during build. The main-window version display and exported JSON read it from the installed manifest at runtime. Storage schema and third-party library versions are independent.

Once the intended technical version is agreed, run `npm version <version> --no-git-tag-version`. This updates `package.json` and the npm-managed lockfile together without creating a Git tag or commit. Then run `npm run build` and reload the installed extension. Use three numeric components without a prerelease suffix. Do not edit generated files in `dist/` or add version fields to browser manifest templates.

## Licence and publication

Original BootCaT extension code is Copyright © 2026 Eros Zanchetta and licensed under
GPL-3.0-or-later; see [LICENSE](../LICENSE) and [NOTICE](../NOTICE). Bundled libraries/fonts
retain their own notices. Collected documents retain their respective rights.

The workspace footer links to a local About, privacy and licence page. Searches and
downloads contact the selected engines/source websites; corpus processing stays local.

`npm run package` now also creates a matching `bootcat-source-<version>.zip`. Before
Mozilla submission, follow [the release checklist](MOZILLA-SUBMISSION.md) and
complete [the listing draft](MOZILLA-LISTING.md). Public releases need a publicly
accessible matching source download; sending source privately to AMO reviewers is
not the same as making it available to recipients.

## Chrome Web Store submission

Follow [the Chrome checklist](CHROME-SUBMISSION.md) and
[listing draft](CHROME-LISTING.md) for the existing Chrome listing update.
`npm run package:chromium` creates the Chromium extension ZIP, corresponding source ZIP,
and a standalone `dist/packages/bootcat-privacy.html` page for public HTTPS hosting.
`npm run export:privacy` creates just that policy page from the privacy section in
`src/about.html`, without installing PDF.js. The policy is not published automatically.

## Collaboration

GitHub is the source of truth. Pull before editing, commit and push your changes in VS Code. After merging an assistant pull request, pull locally, run the appropriate build and reload the installed generated extension. The source files are now under `src/`; the generated folders stay out of Git.

See [collection/extraction details](PIPELINE.md) for limits, provenance and provider behaviour, and [vendored libraries](../src/vendor/README.md) for versions/licences.

## Floating-control implementation

Floating scripts are dynamically registered using existing scripting and HTTP/HTTPS host permissions, are top-frame only, and use an isolated closed shadow root. The background accepts a narrow set of content-script messages, derives tab identity from the browser-supplied sender, rejects stale projects and does not allow content scripts to call project/settings APIs. Action handlers ignore synthetic page-script clicks. No remote scripts/styles/fonts are loaded. Snapshot capture removes the control host and excludes it from page-complexity accounting. Protected browser pages, stores and built-in viewers retain the popup fallback. Firefox ESR 140 stylesheet adoption uses a page-realm array of native stylesheet reflectors via cloneInto; no functions or extension state are exported.

## Official references

- https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Build_a_cross_browser_extension
- https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background
- https://extensionworkshop.com/documentation/develop/getting-started-with-web-ext/
- https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/
