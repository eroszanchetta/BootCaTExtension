# BootCaT 2.3 release notes

## Corpus Builder

- One list shows every source URL, download or extraction status, and access to item details. Filter by URL or status while a build is running. Pause, resume or retry from the workspace and track progress in the floating bar.
- Open details to preview, edit or recover text. Language and length warnings are shown together. Change the project language and choose whether to recheck saved texts. Use **Confirm corpus language** when detection flags a text you have checked yourself.
- Delete an unwanted item from its row or details. The **Deleted** filter lets you restore it. Deleted files and texts remain in the project and in its `.bootcat` backups.

## Search and workspace

- **Run all queries** and **Collect results and close search tabs** sit together. The status box shows the latest search operation. Tabs with incomplete or blocked results stay open for review.
- Expanding a workspace section scrolls to it. Project dialogs use consistent icons, warn before replacing the current project, and identify the file when you save a project.

## Upgrading from 2.2

Back up an important project with **Save Project** before upgrading. BootCaT 2.3 upgrades the active project and imports existing `.bootcat` format v1 archives. New archives use v2. Keep the original v1 backup for use with 2.2.

Corpus export uses all active items with usable text. Former inclusion checkboxes are gone, so review any previously unchecked texts and delete the ones you want to omit. Language and length warnings remain visible for review. `url_list.txt` matches the exported texts and the Corpus metadata worksheet in `Report.xlsx`. `url_list_excluded.txt` lists deleted sources and sources without usable text.

Chrome 120+ and Firefox 140+ remain supported on desktop. Website requests and corpus processing work as described in the [privacy policy](https://bootcat.dipintra.it/bootcat-privacy.html). No new extension permissions are requested.

## Store update text

BootCaT 2.3 brings URLs and documents together in Corpus Builder. Filter by URL or status during a build, open any item to preview its text and review issues, and delete or restore items as needed. Search now shows query and collection progress in one place. Project language changes offer to recheck saved texts, and you can confirm the corpus language when detection needs review. Processing stays in your browser.
