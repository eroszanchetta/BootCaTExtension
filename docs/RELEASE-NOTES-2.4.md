# BootCaT 2.4 release notes

## Search

- The numbered query list has status icons and per-query actions. Clicking a query or **Open search tab** opens its search or focuses the existing tab. **Collect results and close** is available for a tab with results and closes it after a successful collection.
- **Edit queries** lets you change each full query, including site and file type operators. BootCaT asks before replacing your edits with newly generated queries.

## Corpus Builder and export

- Preview Text offers recovery actions beside the problem. Open the source, retry a failed download, import a file, or supply replacement text as appropriate. You can also add text when a download has failed or has yet to run.
- Corpus Builder and `Report.xlsx` show token counts. Limits and warnings enforced in characters still use characters.
- The corpus ZIP contains the workbook, corpus files, and URL, seed and tuple lists. Download, extraction and search metadata remain in the full `.bootcat` backup created by **Save Project**.

## First corpus tutorial

Choose **Tutorial** in the toolbar after creating a project. The floating guide walks you through seeds, query creation and collection, corpus building, review and export. You can exit the tutorial and continue with the same project.

## Upgrading from 2.3

Use **Save Project** to back up important work before upgrading. BootCaT fills in token counts from saved text when you reopen a project. A `.bootcat` archive containing manually added documents without a downloaded original requires BootCaT 2.4 or newer.

The extension requests the same permissions as 2.3.
