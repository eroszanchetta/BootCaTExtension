# Search-engine adapters (M3)

Maintenance refactoring, 29 November 2026. Preserve Google, DuckDuckGo and Ecosia behavior. No Bing adapter, provider-layout change, automatic empty-results detection, new permission or settings/project-format migration.

## Ownership

Each packaged definition lives under `src/search-engines/`: google.js, duckduckgo.js and ecosia.js. Definitions contain plain serializable data:

- Stable id/name, query endpoint/parameter and supported query-operator syntax.
- Recognized result-page hosts/paths, excluded modes and allowed parameter values.
- Result selectors, title selector, provider-owned hosts, explicit redirect rules and content exceptions.
- Observed supplementary-widget exclusions, unreadable-link diagnostics and existing provider-specific feedback.
- Known provider challenge/consent/sign-in URL boundaries.
- Result-language mappings/URL parameter, collection identity and pre-close verification requirements.
- Existing foreground/tint colors.

`registry.js` lists the three definitions and provides shared lookup/capability, gate, feedback and palette helpers. `engines.js` retains the public facade, query construction, result-page recognition and common collector. Browser tab ownership, batches, history, manual No results, capture/download orchestration and deduplication remain in their existing neutral modules. They read adapter capabilities instead of branching on engine ids.

`search-engine-options.js` derives names/choices from the registry. New-project Ecosia and legacy Google defaults remain explicit compatibility policy. `search-language.js` and query identity consume the language capability; only Google currently defines it. No country/interface-language restriction is added.

## Injected-code boundary

The collector is passed through scripting.executeScript, which does not copy imports or module closures. It therefore remains one self-contained function consuming serialized adapter data. Provider patterns are strings, not RegExp instances/functions, so JSON serialization preserves them. Runtime RegExp instances are constructed locally inside the shared functions. Content exceptions/redirects are data interpreted by shared code, not executable website/project configuration.

The isolated floating control embeds the same ENGINES definitions, adapterForURL and extractResults. Recognition references the explicitly embedded ENGINES data and has no other module-helper dependency. The new contract tests run the functions without module closure, including with a test-only adapter not registered as a product choice.

Engine colors are generated deterministically into the existing external styles.css from the definitions. The source stylesheet contains one build marker. No inline stylesheet, CSP exception, network resource or new generated path is required. The resulting three palette rules are byte-identical to their pre-M3 versions. PDF.js preparation/hash guards and mascot/function embedding are unchanged.

## Compatibility rules retained

- Only existing web-search variants are recognized. Image/news modes and host lookalikes remain rejected under the same URL rules.
- Decode explicit destinations on known provider redirects only. Do not follow/guess opaque links or collect credentials/unsafe schemes.
- Google /url and /goto opaque results retain sign-in/switch-engine guidance, and Google Books remains an explicit content exception. Existing unreadableGoogle metadata and adapterVersion 2 are retained.
- DuckDuckGo's observed Related Searches exclusion stays specific; unidentified/internal links remain unresolved. Appended results use result-set identity, permit recollection, and trigger a fresh comparison before automatic tab closure. Changed/unreadable tabs stay open. Other engines retain page identity.
- Manual No results still requires a current checked snapshot for every engine, retains its distinct status and can be rerun. This is not automatic interpretation of provider wording.
- Full search page/pagination/filter identity, result order, diagnostics bounds, deduplication, query history and portable provenance stay unchanged. Google language mappings and legacy defaults are unchanged.
- The unresolved historical DuckDuckGo cases documented in DUCKDUCKGO-2.2.md are not newly claimed fixed by this refactor.

## Adding a future engine

1. Add a packaged definition with the contract above and register it explicitly. Use exact observed host/path/redirect rules, not broad host substring matching. Keep definitions JSON-serializable; no runtime plugins or saved executable code.
2. Choose the collection identity/pre-close policy deliberately. Define a language capability only when verified, including its effect on query identity. Leave unsupported capabilities absent.
3. Supply the engine name, palette, selectors, provider gates, redirects/content exceptions and feedback in the definition. Bing remains deferred to 2.3, with teal #007c83 reserved; no new choice is introduced in M3.
4. Add contract, URL/security, redirect/opaque-link and populated DOM fixtures, plus batch/popup/floating lifecycle checks. Run Chromium and Firefox. Review any new capability that the common interpreter cannot express separately rather than adding scattered engine-id conditions.
5. Agree product support and any store/privacy implications independently. New definitions supply behavior; they do not make a provider's layout a stable API.

## Browser fixtures and validation

`scripts/browser/search-fixtures.cjs` directs only temporary build definitions to the existing local test server. It changes adapter data and the corresponding embedded floating data, not production collector/recognition function bodies. Browser-created batch tabs therefore never depend on a late Playwright route to prevent requests to real providers. The original packaged endpoints remain covered by contract tests.

All existing tests remain required, including populated DDG and opaque Google DOM replay, full Chromium extension workflows, Chromium/Firefox popup/workspace checks and portable-project exchange. New tests cover all three serialized contracts, a test-only provider, gate/lookalike boundaries, identity capabilities, language mappings and the palette. A supplementary comparison of 1,041 recognition/collection/gate cases matched the pre-M3 source; built CSS matched its prior bytes. These checks do not establish compatibility with current live provider layouts.

## Short manual checklist

Use a test project and a browser development build from this PR.

1. Run a query with each of Google, DuckDuckGo and Ecosia. Check the engine name/color, query links, popup/floating collection and resulting URLs.
2. On DuckDuckGo, collect results, request More results if offered, then collect again. Check that new links can be added and saved/partial feedback stays sensible. Try Add URLs and close search tabs and confirm navigation to URLs.
3. Select a project language and recreate/open queries. Only supported Google language restrictions should appear; switching engines should preserve query text and update links/colors. Existing collected/open query badges should remain consistent.
4. On an empty search page, try Mark as no results and Rerun query. If Google presents unreadable links or a provider asks for verification, confirm the existing guidance and that the tab stays available. Do not treat a blocked/opaque result page as empty.

Repeat the basic search/collection action in the other browser. This is a targeted real-provider check, not an exhaustive manual rerun of all automated scenarios.
