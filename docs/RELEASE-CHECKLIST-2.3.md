# BootCaT 2.3 release checklist

The package and manifest version is **2.3.0**. The next planned product version is **2.4**. Update the existing Chrome Web Store and Mozilla Add-ons listings. Keep the tested 2.2 packages and previous project backups available.

## Candidate verification

- [ ] Merge the release preparation PR and verify CI on the exact candidate source. CI covers lint, formatting, types, unit tests, dependency audit, store packaging, clean-source reproduction, Firefox submission lint, and the Chromium and Firefox browser suites.
- [ ] Use a backed-up 2.2 project in desktop Chrome and Firefox. Check in-place upgrade and import of a real 2.2 `.bootcat` archive. Check pending and failed URLs, edited text, original files, and a formerly unchecked text. Save and reopen a v2 archive with a deleted item and restore it.
- [ ] Use both direct URLs and collected search results. Check pause/resume, status filtering during a build, and the download/collection outcome. Export a mixed corpus and verify that `url_list.txt` matches `Report.xlsx` and that the excluded list contains deleted and unusable sources.
- [ ] Build all packages from a clean copy of the tested commit with Node.js 24 LTS and `npm ci`. Run `npm run package`, `node scripts/verify-release-package.mjs`, `npm run verify:source` and `npm run lint:firefox`. Record the commit, toolchain, CI run and SHA-256 checksums of the upload files.

| Artifact | Use |
| --- | --- |
| `bootcat-chromium-2.3.0.zip` | Existing Chrome Web Store item |
| `bootcat-firefox-2.3.0.zip` | Existing Mozilla Add-ons item |
| `bootcat-source-2.3.0.zip` | Matching reviewer source |
| `bootcat-privacy.html` | Export to sync into the official website |

## Store preparation and review

- [ ] Deploy the synchronized policy at `https://bootcat.dipintra.it/bootcat-privacy.html`. Check the live storage and deletion section after deployment.
- [ ] Check that 2.3.0 is available in both publisher dashboards. Review current listings, privacy disclosures, support links, and screenshots. Use real screenshots of 2.3 and the [release notes](RELEASE-NOTES-2.3.md).
- [ ] Upload the browser-specific packages to the existing listings. Provide the matching source ZIP and [build instructions](MOZILLA-SUBMISSION.md#reproducing-the-submitted-package-from-source) for Mozilla reviewers. Use the [Chrome submission guide](CHROME-SUBMISSION.md) for the Chrome update.
- [ ] Submit for review and record the submission versions, dates and outcomes. Verify the store-installed update after publication.
