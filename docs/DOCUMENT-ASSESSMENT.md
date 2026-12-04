# Document assessment in BootCaT 2.3

A corpus item holds its source URL, download record, any extraction and references to its saved files and text. Corpus Builder derives its displayed status from the item, its current download activity, and the saved review warnings.

## Assessment and export

- `document-criteria/language.js` and `document-criteria/length.js` describe independent review criteria. `document-assessment.js` combines them for status and preview feedback.
- Download failures and unsuccessful extraction remain separate from language and length warnings. A successfully extracted text is usable even when it needs review. Export writes usable texts for active items and excludes deleted items’ files and text.
- **Confirm corpus language** records the user's confirmation of a language warning. It preserves the detected language for diagnostics and leaves length warnings intact. An automated recheck alone does not count as a manual intervention.
- Deleted items remain restorable within the project. `url_list.txt` names the exported texts, and `url_list_excluded.txt` names deleted sources and sources without usable text.

## Storage and upgrades

The IndexedDB migration and the v1 `.bootcat` importer materialize pending entries and preserve saved originals, text, assessments and ordering. The old inclusion flags and overrides are removed. A v2 archive retains deleted items so they can be restored after reopening.

## Validation

Change a length setting and recheck a project language, then confirm the language of a flagged text. Verify that only the language warning clears and that no originals are downloaded again. Delete and restore an item and compare the two export URL lists. See [the release checklist](RELEASE-CHECKLIST-2.3.md) for upgrade verification.
