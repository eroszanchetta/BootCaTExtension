# BootCaT user guide

[Documentation index](README.md) · [Development guide](DEVELOPMENT.md)

This guide covers BootCaT 2.4. See the [release notes](RELEASE-NOTES-2.4.md) for changes and upgrade guidance.

- [Using BootCaT](#using-bootcat)
- [Projects and review](#projects-and-review)
- [Seeds, tuples and search queries](#seeds-tuples-and-search-queries)
- [Search restrictions and personal defaults](#search-restrictions-and-personal-defaults)
- [Google search language](#google-search-language)
- [Project search tabs](#project-search-tabs)
- [Search tab status](#search-tab-status)
- [Query batch lifecycle](#query-batch-lifecycle)
- [Project download feedback and search challenges](#project-download-feedback-and-search-challenges)
- [Corpus Builder](#corpus-builder)
- [Download progress and completion](#download-progress-and-completion)
- [Save a page already open in the browser](#save-a-page-already-open-in-the-browser)
- [PDF and DOCX extraction](#pdf-and-docx-extraction)
- [Feedback after importing a recovery file](#feedback-after-importing-a-recovery-file)
- [Optional language detection](#optional-language-detection)
- [Contextual popup](#contextual-popup)
- [Collection controls and floating actions](#collection-controls-and-floating-actions)
- [Workspace dialogs and logs](#workspace-dialogs-and-logs)
- [Personal settings and limits](#personal-settings-and-limits)
- [Persistent project storage](#persistent-project-storage)
- [Portable projects](#portable-projects)
- [Corpus files and metadata export](#corpus-files-and-metadata-export)

## Using BootCaT

1. Click the toolbar logo, choose **Open BootCaT**, then create or open a project.
2. Prepare queries from seeds/tuples and collect search results, or paste existing URLs directly into the URL list.
3. Review the URLs and choose Readability (default) or Defuddle for HTML extraction.
4. In **Corpus Builder**, click **Build Corpus** to download the listed sources. Open any row to review its status and preview the extracted text when available.
5. Use **Export Corpus** for corpus output, or **Save Project** for a complete, reopenable `.bootcat` file.

If a collection finds nothing, check the search tab and use **Mark as no results** to record an empty query manually. **No results** is distinct from **Collected**: it skips subsequent batch runs, keeps the tab open, survives portable saves, and can be rerun with **Open search tab**. No provider-message heuristic automatically marks a query empty.

Google, DuckDuckGo and Ecosia use separate adapters. DuckDuckGo collection excludes Related Searches and recognizes new results added at the same page address; partial results stay available for review. See [2.2 investigation and boundaries](DUCKDUCKGO-2.2.md). In the Google layouts tested so far, sign-in was necessary to expose usable destination URLs. Opaque redirects are skipped with a warning. Switching providers retains earlier collections and provenance.

The ZIP retains originals in `pages/`, usable UTF-8 texts in `corpus/`, original extracted text in `raw-text/`, and raw PDF text in `raw-pdf/`. It also includes `Report.xlsx` and the URL, seed, and tuple lists. Raw PDF text is separate from corpus text so it does not duplicate the corpus. Project drafts, originals, extracted texts, review metadata and deletion state persist locally in this browser. Reopen the workspace to restore them; use **Save Project** before clearing browser data or uninstalling the extension. PDF and DOCX extraction is included; see document-format notes below.

### First corpus tutorial

After creating or opening a project, choose **Tutorial** in the workspace toolbar. The guide takes you through seeds, queries, URL collection, building and reviewing the corpus, and export. The floating guide advances as you complete each step using the workspace controls. You’ll try one search and collect its results before running the remaining queries together. Use **Tutorial** in the toolbar to toggle the box. **Exit tutorial** ends the guide and leaves your work in the same project.

## Projects and review

When no project is active, the startup chooser offers **New Project** (initial focus), **Open Project** and **Close BootCaT**. Cancelling creation returns to this chooser. The Project section opens after creation/opening and on workspace load; other sections start collapsed. Its name is read-only until **Rename** opens a dialog. Project actions appear as New Project, Open Project, Save Project and Close Project, followed by Export Corpus. The former Save section and navigation item are removed.

BootCaT keeps one active project in browser storage. **Save Project** downloads a complete `.bootcat` ZIP snapshot. **Open Project** validates that file before replacing the active project. Replacement and close prompts offer the relevant action, **Save Current Project** and **Cancel**. **New Project** warns before asking for the new project’s name. Files are ordinary downloads: each save may create a new copy, and opening a file does not link subsequent saves to that original file.

**New project** asks for confirmation before opening the name dialog, then replaces all extension-local project data: the name, saved search collections, URL list, pending snapshots, downloaded files, corpus texts, deletion state, progress and preview. Open workspaces and popups reset to the new project. Active downloads are cancelled; search/capture requests from the old project cannot populate the new one. Previously exported files on your computer are unaffected.

**Add URLs from this tab to corpus** adds collected URLs to the download list automatically and opens a background workspace if needed. New URLs wait until an active batch finishes, and duplicates are skipped. Existing manual edits are preserved. There is no hard URL-count limit. Lists above the configured threshold (500 URLs by default) display a performance/storage warning; larger lists are still allowed without confirmation. Search collection metadata retains its separate provider-neutral limits.

Corpus Builder shows one row per source, with its status and an **Open source** action. Filter by URL or status to find pending work, usable documents or items that need attention. Open a row for details, recovery controls and a text preview when available.

Use the trash icon on the row or in its details to delete the item. Deletion removes the item from the active corpus and download queue immediately. To recover it, choose **Deleted** in the status filter and click **Restore item**. Deleted items’ files and texts remain in the project and in `.bootcat` backups; their contents are omitted from corpus exports.

On detected search results pages, only the collection action is shown; corpus capture is hidden. The popup also checks current-project corpus metadata and pending capture keys each time it opens. Already downloaded, captured or locally imported pages show **Page already added to corpus** in place of the capture action, including matching redirect URLs and fragment variants. Use Restore item to bring a deleted source back into the active corpus. Failed downloads do not count as saved. The background repeats this check to prevent duplicate captures from stale popups. After collection, that action and its explanatory text are replaced by a green **URLs added** message, including when reopening the popup on the same results URL. A different results page remains collectable. Starting a new project resets this state.

## Seeds, tuples and search queries

The first workspace section after Project accepts one seed per line, with a configurable minimum of five distinct seeds by default and no fixed maximum seed count. A seed may be one word or a phrase. Blank lines and duplicates are ignored after whitespace/Unicode normalization; case is preserved. Existing outer double quotes are accepted; multi-word seeds are automatically quoted in generated tuples. Embedded double quotes are escaped, and query syntax can be edited before searching.

Choose seeds per tuple (default 3, up to the smaller of 10 and the distinct seed count) and a requested tuple count (default 10). The selectors and hints update to show the available limits; tuple count uses the exact combination count. Changes committed with values above the available maximum are reduced to that maximum. Counters show distinct seeds, unique nonblank tuple/query lines and valid unique URLs, including while sections are collapsed. Generation samples distinct combinations without enumerating every possible combination or retrying random collisions. A seed never repeats within a tuple, and reordering the same seeds does not count as another combination. If the requested count exceeds the possible combinations, all available combinations are returned in random order with an explanation. Uniqueness applies within a generated batch. Large requests show a performance notice and generation can be stopped; stopping keeps the previous tuple text. Generating again replaces the editable tuple text.

After editing the tuples, click **Create search queries**. Each nonblank line becomes a clickable search query; identical query lines are deduplicated. Preparing queries opens no tabs. Changing the selected engine updates the links without regenerating tuples. Editing the tuple text clears the prepared links until queries are created again. Individual links open a new results tab; use the toolbar's collection action as before.

**Run all queries** confirms the number of search tabs and warns that the search engine may block requests or show CAPTCHAs. It opens the approved queries in background tabs. **Stop opening tabs** stops the remaining requests without closing tabs already created. A failure reports how many tabs opened; individual links remain available. Longer query lists are displayed 100 at a time, with pagination, while Run all includes the entire prepared list. Custom queries can be entered directly into the editable tuples area.

Seeds, generation parameters, edited tuple text and prepared queries are part of the persistent project draft saved in the `.bootcat` archive. New project clears them. Old projects receive empty/default fields without a schema migration. There are no new dependencies or permissions; searches are sent to the selected engine only through explicit link clicks or the confirmed batch action.

## Search restrictions and personal defaults

**More search options** groups the advanced search controls in a native, keyboard-accessible disclosure, closed on workspace opening and for each new project. New advanced controls can share the same container and the field registry in `seeds-ui.js`.

**File type** offers No restriction, PDF and DOCX. Its choices come from the supported document-format registry. **Excluded websites** accepts domains or HTTP(S) website URLs, one per line; URLs are reduced to domains, leading `www.` is removed, duplicates are ignored, and invalid entries are reported. Subdomains other than `www` stay specific. **Restrict search to site/domain** accepts one optional domain or HTTP(S) website URL, normalized like exclusions, and adds `site:`. Leaving it blank searches all websites. A restriction covered by an excluded domain is reported as a conflict; neither setting is silently removed. These settings add `filetype:`, `site:` and `-site:` operators through the search-engine adapter. They never remove collected URLs or change downloads. Engine support is best effort, particularly with Ecosia's varying providers.

**Create search queries** displays and stores the final query strings, including restrictions. Editable tuples stay unchanged. Changing file type updates prepared queries immediately; site restrictions and exclusions update after a short typing pause. Invalid domains and conflicting restrictions are shown inline and prevent opening stale queries. These updates preserve the base tuples, query-list page and scroll position, and never open searches or alter tabs already open. Switching engines also rebuilds the final queries. Search-tab tracking and collection provenance use the final query. Saved links from older versions without base-tuple metadata remain unchanged until recreated. Restrictions and query snapshots persist in the project draft saved in the `.bootcat` archive.

New projects start by excluding youtube.com, facebook.com, instagram.com and amazon.com. **Save exclusions as my default** saves a personal list for future projects in this browser. An empty saved list is valid. Editing a project's list does not change personal defaults, and saving defaults does not overwrite another project's list. File type resets to No restriction and the site restriction resets to blank for each new project. Site restrictions are project settings, separate from saved exclusion defaults.

Personal defaults live in the separate, versioned `userDefaults` storage record. A field registry in `user-defaults.js` supplies built-ins, validation and partial-update rules, allowing future preferences to share the same mechanism. New project clears project data and legacy project keys while retaining that record, including during interrupted-reset recovery. Preferences are local to the browser profile, not synced to a service. The profile is not part of corpus exports; the project's effective list is exported with its draft.

## Google search language

Google query links and batch opening silently apply the project's language using the `lr` result-language parameter when a supported mapping exists. The visible query is unchanged. No country, region or interface-language parameters are added, and DuckDuckGo/Ecosia remain unchanged. No language detection and unsupported languages omit the parameter. Mandarin includes both simplified and traditional Chinese. Google language mappings follow the result-language options in [Google Advanced Search](https://www.google.com/advanced_search?hl=en).

The effective Google language filter is part of tab ownership and query completion. Changing project language updates links and treats searches with a different effective filter separately. Saved result-page URLs preserve the filter for portable-project/history restoration; older URLs without it retain their unfiltered identity. Extraction-time language detection remains independent.

Close tab after success remains visible for the current page type when the popup reopens on an already-added page or collected results tab. Changing this preference affects future actions and does not repeat an action or close the current tab. The query-run confirmation warns that the search engine may block requests or show CAPTCHAs.

## Project search tabs

Opening a prepared query or **Run all queries** registers the created tab ID, project, engine and query in browser-session storage. Normal, Ctrl/Cmd and middle clicks are supported. Browser context-menu opens, copied links, duplicated tabs and pre-existing search tabs are not adopted; collect those manually. Switching the selected engine does not change ownership of tabs already opened for the project.

**Collect results and close search tabs** processes a snapshot of this project's tracked tabs across browser windows. It reads background result pages without activating them. A tab is closed only after its collection has been successfully stored, and after another check of its ownership, navigation revision, URL/query and loaded state. Other queries/pages are left open and lose tracking. Loading, discarded or inaccessible tabs remain open for retry. CAPTCHA/unsupported pages, storage errors, collection-capacity errors and partial results with unresolved links remain open, with outcomes in the collection status. **Stop collecting** stops remaining work and avoids closing the current page when possible; an already-dispatched browser close cannot be undone by the extension. New tabs opened during collection are included on the next run.

Tab ownership survives background-worker suspension within the same browser session, but is cleared on browser restart and extension reload/update to avoid stale tab IDs. Restored search tabs can be collected manually. Interrupted batches never resume automatically; saved collections remain and the user can retry explicitly. Manually closing a tab removes its tracking. New project cancels old collection work and clears ownership without closing browser tabs. Tracking metadata is not included in corpus ZIPs; saved search provenance remains in the usual collections export.

Recognized provider challenge/consent/sign-in redirects keep their ownership for manual resolution, but their DOM is not collected and they are never closed by the batch action. Returning to the original project's search query makes them eligible on a later explicit retry.

The feature uses the existing `storage`, `scripting` and HTTP(S) website permissions, with no `tabs`, history or web-navigation permission added. DOM collection and closing occur only on an explicit user command. Lifecycle listeners update only BootCaT-created ownership records; unrelated tab content is not inspected. Store publication still requires a complete review of permissions, privacy disclosures and Firefox data declarations.

## Search tab status

Query rows show Not opened, Loading, Loaded, Needs attention, Collected, or Closed without collecting. The **Open search tab** icon before each query brings its tracked tab into view. Loaded means the browser finished loading; it does not guarantee usable results or absence of a CAPTCHA. All indicators are limited to project tabs opened through BootCaT; no additional permissions are needed.

Collection waits until all tracked tabs finish loading and batch opening finishes. A manually closed tab stops blocking collection and can be reopened through its query link. After 30 seconds of loading, **Collect results and close loaded tabs** allows collecting the finished tabs while leaving loading tabs open. Unloaded tabs need manual attention. Successful popup collection also updates the matching query to Collected without closing its tab. Partial popup collection shows Needs attention. Collection failures, challenges and partial results keep their tabs open for inspection and retry; successful collection saves results before closing. Tab ownership and transient outcomes survive closing/reopening the workspace within the browser session, and clear on a new project or browser/extension restart. Fully saved query completion is restored from the project’s saved search provenance.

## Query batch lifecycle

Run all queries disables immediately while confirming/opening and stays disabled while every prepared query has an open tracked tab or completed collection. Missing, uncollected queries enable Run missing queries (N); No queries to open explains that tabs are elsewhere or results are already saved. Loading, unloaded and CAPTCHA tabs still count as open. Closing an uncollected tab permits retry. Successful collection remains complete after manual or automatic closure; partial results alone do not complete a query. Changed engines or full query filters are separate searches. Individual query links remain available for deliberate manual searches.

The UI waits for authoritative tab state on workspace opening and refreshes it before each batch. Every batch opening also checks the current state inside the background's serialized queue, preventing two workspace windows from opening duplicate batch tabs. Session revisions prevent late replies from undoing newer closure state. Fully saved search provenance restores collected status when session history is cleared; ownership of open tabs still follows the existing browser-session rules. Project replacement resets search history and collections. Stopping or a browser error leaves only the missing queries eligible for the next attempt.

## Project download feedback and search challenges

**Save Project** displays the archive filename and a reminder to check Downloads. The message and button lock clear after five seconds. The browser manages the final destination and completion of the download.

Recognized unreadable Google result links use the same sign-in-or-switch-engine guidance in the popup, floating control and workspace; readable partial results remain saved. Tracked search tabs are checked for challenge-page evidence, including Cloudflare forms/resources combined with the absence of usable results. Recognized challenges show Needs attention even while the browser says loading. Checks are bounded, use only existing tracked-tab access, and never solve challenges, reload tabs or collect results automatically. When a tab recovers, blocked siblings from the same engine are independently rechecked. Slow pages without challenge evidence keep the loading fallback. Detection is heuristic; future provider changes may require updates.

Collection feedback reports newly added URLs separately from URLs already in the project. If some search links are unreadable, **Continue with collected URLs** keeps the saved subset, accepts that query as collected and opens Corpus Builder without closing the search tab. The popup and floating control offer **Review URLs** after a complete collection, and a route back to BootCaT after failure. Google Books content URLs are supported without treating them as internal search navigation.

## Corpus Builder

**Edit URLs** lets you paste, reorder or correct URLs in bulk. The dialog flags malformed lines while you type. **Build Corpus** begins processing pending URLs. **Pause build** stops active processing, **Resume build** restarts an interrupted attempt, and **Retry failed downloads** appears when only failed requests remain.

The URL and status filters work together during a build. Status options show item counts, and the reset button clears both filters. Click a row to inspect its original source, text or review messages. Choose **Needs attention** to find download failures, unavailable text and texts with language or length warnings.

Expanding a workspace section or choosing its top-menu action scrolls it into view. Creating search queries opens Search. A fully successful batch collection opens Corpus Builder after the tabs close. Running and collecting queries share one status box. Closing or reloading the workspace during active work can trigger the browser’s native confirmation.

Project contains **Export Corpus**. Once the build finishes, Corpus Builder links to it if usable text is available. You can also export available text from Project while the project still has items to review or download.

The popup places Open BootCaT beside Sbafo. Sbafo and the workspace brand open the official website. The installed version appears in the workspace footer.

## Download progress and completion

While downloads run, the floating bar below navigation shows the downloaded count across the whole URL list, the current URL and a Pause button. Corpus Builder shows the same count and URL, with failed requests reported separately. Use Pause build to interrupt a batch, then Resume build to restart any interrupted URL from the beginning. Saved originals skip future attempts unless their processing was interrupted, and a saved original can count even if the text needs review. When a batch finishes with issues, View Corpus Builder opens the item list. Go to export is also available when there are usable documents ready to export.

The completed run keeps a summary of usable texts, failures, cancellations, language warnings and skipped URLs. The workspace tab title and toolbar badge also indicate the outcome: a check mark for a clean finish, an exclamation mark for issues or interruption, and a pause symbol for a paused run. These use existing extension capabilities and require no notification permission. A browser toolbar badge is easiest to see when BootCaT is pinned.

Dismiss clears the sticky completion message, special tab title and badge in all workspace windows. The detailed summary remains in Corpus Builder. Starting a new run replaces the feedback; closing or replacing the project clears it. Feedback is local to this browser, is not restored from portable project files, and does not disappear merely because the workspace receives focus.

## Save a page already open in the browser

In **Build Corpus**, each URL opens in a new tab. Failed downloads display instructions for opening the page, completing any CAPTCHA or sign-in, and saving it through the toolbar; the original error appears at the end in parentheses and remains in download metadata. If a download fails because of a CAPTCHA, open that link and complete the challenge yourself. Click the BootCaT toolbar icon → **Add this page to corpus**. The action and its explanatory text are replaced by a green **Page already added to corpus** message. Save errors leave the button enabled for retry.

The snapshot is added to the review list automatically, using the selected Readability or Defuddle extractor without another network request. If the workspace is closed, it opens in a background tab. During a batch, manual extraction is queued ahead of the next batch extraction, without interrupting an extraction already running. A snapshot matching an existing URL (or a successful download's final redirect URL) replaces its review row and corpus text. Earlier raw files and attempt metadata remain in the ZIP; metadata identifies browser captures and their capture times. If navigation changes the URL, the snapshot is added as a separate document.

HTML snapshots contain the rendered top-level HTML, with scripts, frames, editable controls and event handlers removed. They are UTF-8 and are not complete offline copies: external assets, shadow DOM and embedded frames are not bundled. Review the extracted text before including it. The extension does not solve CAPTCHAs or determine whether a challenge is complete. Browser-protected pages cannot be captured; HTTP(S) PDFs use the separate recovery methods in [PDF and DOCX extraction](#pdf-and-docx-extraction).

A local IndexedDB inbox retains HTML snapshots and recovered PDF Blobs until the workspace imports them, then removes each imported item automatically. Limits: 2 MiB / 60,000 elements per HTML snapshot; 50 MiB per PDF; 20 items and 100 MiB combined awaiting import. If import fails, remaining items stay available for retry when the workspace regains focus or a new batch finishes. Imported pages, their texts and selections remain saved after closing the workspace. Reopening does not automatically restart downloads: use Resume downloads to continue unfinished work.

## PDF and DOCX extraction

Downloads containing PDF or DOCX are extracted automatically, independently of the Readability/Defuddle choice (which still controls HTML). Both formats use the existing preview, Include checkbox, trash button and corpus ZIP. Originals are retained even if extraction fails. Correct `.pdf` / `.docx` extensions are assigned to known types, including common downloads served as `application/octet-stream`. A URL ending in `.pdf` that actually returns an HTML page is still treated as HTML.

- **PDF:** PDF.js 6.5.438 extracts embedded text using a bundled local module worker. Page counts and per-page character counts are recorded in extraction metadata. Reading order, columns, tables, repeated headers and line breaks can be imperfect. We do not dehyphenate or silently run OCR. Empty/textless PDFs are excluded with an OCR suggestion. Password-protected PDFs report an actionable failure; password entry is not implemented.
- **DOCX:** a small ZIP/XML text reader extracts main-body paragraphs, hyperlinks and table text, preserving Unicode and explicit line breaks. Hidden runs, deleted text and field instructions are omitted. Headers, footers, comments, footnotes and endnotes are intentionally omitted in this prototype; review text boxes and tables. It does not reproduce Word layout or convert the document to HTML. ZIP/XML inputs are bounded and XML entities are rejected. Legacy `.doc`, PowerPoint, OpenDocument and encrypted documents remain unsupported.

Limits: 50 MiB per downloaded document or manually selected PDF/DOCX; 30 seconds per binary extraction. PDF output is limited to 2 million characters and 300 pages. DOCX output allows 10 million characters, up to 10,000 ZIP entries, 250 MiB declared total expansion, 50 MiB per parsed XML part, 500,000 XML elements and 256 levels of nesting. An oversized download is stopped, its partial data discarded, and its review row explicitly reports the 50 MiB limit. Extraction errors produce no partial corpus text. Pause cancels active binary extraction while retaining downloaded originals. Creating a new project cancels old work.

New PDF extractions normalize whitespace, then replace every newline not immediately preceded by an ASCII dot (`.`) with a space, including page boundaries. A newline after other punctuation is also replaced. Hyphen characters are preserved, without word repair or dehyphenation; a newline following a hyphen becomes a space. This simple corpus-oriented rule can join headings, lists and columns. It does not reorder columns or remove headers/footers.

The preview and `corpus/` use formatted text. The baseline text before line joining is stored as a separate Blob and exported to `raw-pdf/`, including when that PDF needs review for corpus inclusion. This baseline already includes the existing item-spacing and whitespace normalization; it is not a PDF byte stream. The `.bootcat` archive retains PDF formatting metadata, including the raw filename and the rules applied. Old stored projects remain unchanged; formatting applies when a PDF is newly extracted. Trash/New project remove both text versions with their original files.

The toolbar's **Add this page to corpus** action also supports HTTP(S) PDF tabs. For PDFs it re-fetches the URL with browser-session cookies (only for this explicit action); ordinary batch downloads still omit cookies. This can help after manually completing a CAPTCHA or signing in. It does not read the already-loaded bytes from the browser's protected PDF viewer, and some sites will still block the request. A PDF signature is required: an HTML challenge returned by the server is never accepted as a PDF. The saved source is recorded as `browser-session` rather than an HTML snapshot.

Every failed download offers the same guidance: open the URL, complete any CAPTCHA or sign-in, then either use **Add this page to corpus** in the popup or download the file manually and click **Import downloaded file** beside the failed URL. BootCaT does not infer recovery format from URL extensions, filenames or response MIME hints. The file chooser has no format filter, so extensionless and misleadingly named downloads can be selected. BootCaT identifies supported documents from their contents, then runs the matching extractor. Unsupported files, HTML sign-in pages and malformed archives report an import error and leave the failed row intact.

A successful download whose text extraction failed retains its original and extraction message. Use **Details → Edit** to supply text; the failed-request import action is not offered for that row. Size-limit failures also omit import because it cannot bypass the 50 MiB file limit. Local PDF and DOCX documents up to 50 MiB are supported. Progress/errors appear beside the button and in a dedicated status area. The file input remains attached while the native chooser is open, including when the window regains focus. BootCaT cannot verify that a local file belongs to the chosen URL, so check before selecting it. Imported originals and extracted text replace that failed row and persist/export through the existing pipeline. The source is recorded as `local-file`; no local filesystem path is stored. Format detection and validation share the registry in `src/document-formats.js` for future supported formats. PDF layout/OCR advice appears in the document review dialog; document-specific warnings remain available with the affected document.

## Feedback after importing a recovery file

Click Import downloaded file or drop one downloaded file onto that button. Both use the same format, size and extraction checks. The button highlights during a file drag. Links, folders and multiple files are rejected; file drops elsewhere do not navigate away from BootCaT.

Successful recovery uses brief action-specific feedback such as “Download recovered”, “Text recovered” or “Corpus language confirmed”. Import downloaded file reports the saved extraction result. Captured pages also report their saved outcome, including any remaining review warning. Feedback appears when the result is committed, even while an unrelated URL is still downloading. If usable text has no remaining issue, Corpus Builder opens, the recovered row scrolls into view and receives a soft green highlight for about two seconds. The message remains on the row and in the import summary, with Show document available to find it again. After Show document actually reveals its target, the associated message and action clear; the saved document and its history remain.

If extraction still fails or a length/language warning remains, the item can be found with the Needs attention filter with a specific explanation and an amber highlight. Invalid files produce an explicit import error. Navigation waits until any open editor or dialog closes; it does not move keyboard focus. Reduced-motion preferences use a static timed highlight instead of a fading animation.

When a retained document has no usable extracted text, open **Details → Edit** to paste text from the original page or document. Save checks the text and language, preserves the original and earlier extraction diagnostics, and marks the text as manually recovered. Manual edits survive portable saves and cannot be overwritten by a retry. Failed requests with no saved document still use browser capture or **Import downloaded file**. See [the 2.2 extraction investigation](EXTRACTION-2.2.md) for the supplied examples and limits.

Resolved document issues now share compact feedback and row highlighting, including **Confirm corpus language**. The finished-download strip and badge turn green when the current issue list is empty; **Download details** retains the original run counts. A small hand beside a document URL explains manual intervention in its tooltip and survives portable saves. See [the follow-up notes](RESOLUTION-FEEDBACK-2.2.md), including the signed-out Google `/goto` regression.

## Optional language detection

Project creation requires a target language or **No language detection**. Changing the project language offers to recheck texts when usable text is already saved. You can also click **Recheck saved texts** in Project. Rechecking uses the saved text without downloading again. **Stop recheck** keeps completed checks.

Starting a recheck clears old import/recovery messages and Show document targets first. Any new feedback belongs to the current recheck; old messages are not replayed when the workspace refreshes.

Settings → This project offers **Native API with franc fallback** (initial default for new projects), **Native API only** and **franc only**. Existing projects without a detector setting retain franc. Native coverage is verified by browser and language code; unverified labels or unavailable/failing native calls use franc in fallback mode. Native-only shows a review warning when unavailable. A valid native uncertain/mismatched result is never replaced by franc. Native results can differ between browsers/versions. Detection runs locally, with no external text-processing service.

Franc 6.2.0 and its MIT-licensed model/utilities remain bundled with pinned source URLs, hashes and licences in `src/vendor/franc/`, supporting 178 selectable language labels. Policy-1 sampling remains up to three 2,048-UTF-16-unit windows, requiring 120 Unicode letters each; unreliable or disagreeing samples make the document uncertain. Native uses the browser reliability flag and franc retains its normalized relative-gap rule. Percentages and franc scores are not comparable confidence probabilities. See [language detection and report details](LANGUAGE-DETECTION-2.2.md). Accuracy evaluation is deferred to research/teaching experiments.

A language mismatch or uncertain result appears as a review warning. If the language is correct, open the item and click **Confirm corpus language**. The stored detection result remains available for diagnostics. Review warnings do not prevent export of usable text. Delete unwanted items before exporting.

Language changes apply to new extractions immediately. Existing results keep their previous assessment until rechecked. Choosing No language detection and rechecking clears existing language assessments. Browser or storage failures preserve checks already committed.

## Contextual popup

**Open BootCaT** is always the prominent action beside Sbafo in the popup header. Until project setup is confirmed, the popup asks the user to create a project and hides both collection/capture actions. Named projects show a smaller collection button on supported search pages or a smaller capture button on eligible ordinary pages. Completed actions show their confirmation while retaining the relevant Close tab after success switch; unrelated headings and hints are hidden. Unsupported tabs show a short explanation. Busy actions stay visible and disabled as **Collecting…** or **Saving…**; operation failures restore the action for retry. Project changes hide old actions and reload the popup, and action messages carry the current project ID.

Popup typography and spacing are explicit across browsers. Both the root and body have an explicit preferred width with a shrinking maximum. Firefox measures the body for toolbar-popup sizing, so constraining the root alone is insufficient. Horizontal overflow is prevented. Long messages or smaller panels retain vertical scrolling. `npm run test:popup` checks the real popup document at normal and constrained sizes, including intrinsic body-width probes, in Chromium and Firefox, using extension-API fixtures. These layout checks do not install the Firefox add-on or exercise the browser-owned toolbar panel; visually check the actual toolbar popup when testing a release.

## Collection controls and floating actions

The popup has independent Close tab after success switches for search collection and individual-page capture, plus Show floating controls and a four-corner position selector. All three switches default off and position defaults to top-right. These browser-local preferences survive popup closure, project replacement/closure and browser restart. The floating strip shows the contextual action, Open BootCaT and Hide icons, with immediate tooltips and keyboard labels. Hide disables floating controls globally until re-enabled from the popup. Preferences and page/project changes update already-open tabs; navigation and new tabs receive the same controls. No active project, an unsupported document/viewer, or an already-saved page suppresses the strip. After a successful action it briefly shows a checkmark; errors and partial collection remain available to inspect/retry.

Popup and floating actions run in the background. Collection closes only after complete results are stored. Capture success means the original HTML/PDF snapshot is durably saved in the inbox or project, even if extraction is pending or later produces an issue. A page waiting in the inbox is already saved for popup/overlay duplicate checks. Navigation, reload, unloading, project changes, failed saves and partial collection prevent automatic closure. Closure failures preserve success and explain that the tab remains open. Repeated simultaneous actions on the same document share one operation. Collection also updates query tracking before optional closure.

## Workspace dialogs and logs

Running queries and deleting a document use a shared styled confirmation dialog with action-specific buttons, Cancel as the initial focus and Escape to cancel. The browser controls its own leave-page warning and file picker. Collection progress and errors appear in Search; saved search provenance remains part of the project and exports. There is no separate Log section or Clear searches action.

## Personal settings and limits

Settings is immediately after Help in the icon-and-label workspace menu. It uses a native dialog with Save settings, Cancel and Restore defaults. Restore defaults changes the draft until saved; Cancel and Escape discard it. Main controls cover minimum distinct seeds for tuple generation (5; manual tuples require none), file size (50 MiB), PDF pages (300), URL warning threshold (500), HTML/plain-text extraction size (3 MiB), download timeout (30 seconds) and PDF/DOCX extraction timeout (30 seconds). Advanced Settings start collapsed and cover PDF text (2,000,000 characters), DOCX and edited text (10,000,000 each), manual HTML snapshots (2 MiB), HTML complexity (60,000 elements), collected search pages (100), and collected results (5,000). Values above their built-in defaults display contextual warnings. Numeric fields have finite whole-number ranges; defaults and ranges live in `src/settings.js`.

Preferences persist in browser-local extension storage independently of projects. Background-serialized, revision-checked saves reject stale settings drafts from other windows. Each batch, recovery/import, or edit save reads an immutable settings snapshot; changes affect subsequent operations and never reprocess saved text automatically. The URL threshold is a warning, with no URL-count cap. File size and extraction limits remain separate. DOCX ZIP/XML safeguards and browser storage quotas remain fixed. HTML extraction is synchronous and has no interruptible timeout. Browser-native storage, Blob and memory limits still apply even when a preference is increased. The limits described in this guide are built-in defaults unless stated otherwise.

## Persistent project storage

All batch sizes use IndexedDB for originals (Blobs), extracted text (separate Blobs), document metadata, URL drafts and run progress. Search collection metadata and project-name notifications remain in extension-local storage for the popup. Only the current download/extraction, selected preview and lightweight document metadata need to be loaded into JavaScript memory. Previously completed pages are skipped when downloading again; new URLs are added to the existing project. Failed or interrupted work can be retried with the existing download/resume button. Use **New project** to clear the corpus rather than starting a download to replace it.

The former 500-URL and 100 MiB batch caps are removed. Above the URL warning threshold (500 by default, configurable in Settings), an inline warning explains that downloading, reviewing, exporting and browser-storage use may suffer. Per-file and extraction limits remain. Browser storage capacity is finite; if a write fails, processing stops with a useful message and previously committed documents remain intact. Stored originals, text, metadata and progress are committed atomically. A full reset also fences off writes from an old project. Queued pages from the old capture database migrate without loss; content held only in a pre-upgrade workspace's RAM cannot be recovered after reloading, so export it before updating.

Closing the workspace stops active network work. Reopening restores completed results and offers Resume build; it does not silently start downloads. One cross-window lock prevents competing download/import/export runs. The preview starts blank and reads only its chosen text from storage. Deleting a row retains its files and texts for restoration. Closing or replacing the project clears its browser-stored project data.

ZIP export reads stored files one at a time for CRC calculation and assembles native Blob references, rather than making an array of all document buffers/texts in JavaScript. It supports ZIP64 counts/offsets. Browsers still impose native Blob, memory and storage limits, so very large exports can fail; the stored project remains intact. Export Corpus produces the corpus output; Save Project produces a complete, reopenable .bootcat snapshot. IndexedDB data remains local to the browser profile, may be cleared/evicted, and is removed when the extension is uninstalled; it is not cloud-synced or guaranteed permanent.

## Portable projects

Save Project includes every project store: drafts, seeds/tuples/prepared queries, search collections, pending, failed, downloaded and deleted corpus items, all retained originals, current edited texts, baseline extractions, raw PDF text and pending page captures. Local settings, excluded-site defaults, collection-control preferences, live tab identities and running jobs do not travel. Draft search exclusions do travel as project data. Imported projects get a fresh local identity; completed searches are reconstructed from saved results, and no search tabs/downloads are automatically started. Pending captured pages use the normal local extraction workflow after opening.

The versioned UTF-8/JSON + STORE ZIP/ZIP64 format is specified in [docs/PORTABLE-PROJECTS.md](PORTABLE-PROJECTS.md). No browser-specific serialization is used. Save waits for draft writes and requires idle processing and no unfinished text edit. Archive validation checks paths, checksums, references and required metadata before replacement; the active database is replaced atomically, so failed writes roll back. Native Blob references avoid buffering all original files in JavaScript. Browser storage/Blob capacity still applies; insufficient space is reported without discarding the existing project.

Save Project prepares an independent native download Blob before handing the archive to the browser. This avoids Firefox download failures with database-backed document streams after temporary snapshot cleanup. The native archive copy may require extra browser memory/storage; original files are still streamed without a project-sized JavaScript ArrayBuffer. Portable browser tests now exercise actual completed `.bootcat` downloads in both engines, including a 12 MiB persisted original after project import.

## Corpus files and metadata export

Originals from active items export directly into `pages/`; usable extracted texts export directly into `corpus/`. Raw PDF text remains in `raw-pdf/`. Captures already saved with older nested paths are flattened at export time, with collision-safe names. Stored blobs are not renamed. ZIP JSON metadata and the Excel export use the same mapping; acquisition method remains in metadata.

Every corpus ZIP includes **Report.xlsx** at its root. Its **Corpus metadata** worksheet has one row per exported corpus text, sorted by text filename. Columns contain the text filename, clickable HTTP(S) source URL, numeric token count and detected language name. BootCaT counts word-like segments, including numbers, with locale-aware segmentation. Punctuation and whitespace do not count as tokens. Extraction, editing and corpus length limits still use characters. Uncertain assessments show **Uncertain**; disabled or absent checks show **Not checked**. Confirming the corpus language does not change the detected language. The workbook has filters and a frozen header, is generated locally using the existing ZIP writer and adds no dependencies or permissions. Report generation uses saved metadata only, without additional reads of document bodies.

The **Language detection** worksheet contains retained export records, including extraction failures with document metadata, with one row per saved sample. It records the strategy, actual detector, browser/version, outcome, manual acceptance, fallback reason and sample diagnostics. Rechecks replace the assessment; save separate exports to compare experiments.

UTF-8 `url_list.txt` matches the Corpus metadata rows in filename order. `url_list_excluded.txt` lists sources that were deleted or have no usable text, including pending and failed URLs. `seeds.txt` and `tuples.txt` preserve the editable input. New `.bootcat` saves use format v2, and BootCaT 2.3 can open format v1 archives.
