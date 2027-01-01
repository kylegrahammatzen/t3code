# Graphite for T3 Code

This branch builds a custom frontend for **T3 Code 0.1.19-nightly.20261231.7085**. The official desktop app still manages your servers, agents, connections, and native window controls.

## Use the build

1. Check the version in **About T3 Code**. Use [custom-frontend-v0.1.18](https://github.com/kylegrahammatzen/t3code/tree/custom-frontend-v0.1.18) for 0.1.18 or [custom-frontend](https://github.com/kylegrahammatzen/t3code/tree/custom-frontend) for 0.1.19-nightly.20261231.7085. The fork’s default `main` branch tracks upstream.
2. From the repository root, follow [first checkout](../../docs/operations/00_development.md#first-checkout) and run `vp i`. In `apps/web`, run `vp build`. Leave `VITE_HTTP_URL` and `VITE_WS_URL` unset.
3. Save any unsent work. In T3 Code, choose **View → Use Custom Frontend…**. On Windows and Linux, press **Alt** to show the menu.
4. Choose the absolute path of the `apps/web/dist` folder containing `index.html`. Select **Trust and Use** only for code you trust with your desktop permissions. The window reloads.

T3 watches the selected folder and reloads when a build replaces `index.html`. To pick up new commits, update the matching branch and rebuild the same folder. For live editing, use `vp build --watch` in `apps/web`. You can also point the menu at a local Vite URL.

Choose **View → Restore Bundled Frontend** to switch back. The desktop menu remains available if the custom frontend fails to load. See [custom frontends on desktop](../../docs/user/custom-frontends.md) for live editing and recovery.

## Appearance and usage

- The sidebar switches between **Inbox** and **Projects**. Its toggle moves with the chat frame. On wide layouts the right panel opens between chat and **Environment**. The terminal stays below the chat. Set **Panel animation duration** under **Settings → Appearance → Advanced** to enable transitions.
- Graphite starts with its own palette and keeps your light, dark, or system mode. You can choose another palette under **Settings → Appearance**. The bundled frontend keeps its own palette selection.
- The model and permissions sit below the prompt. **No project** threads omit checkout, branch, and Git changes. Open a thread in a repository to use those controls.
- **Done** shows unread completions. A follow-up moves the chat straight to **Running**, or to T3’s **Working** section if enabled. Read, idle chats appear under **Recent**, ordered by the latest reply, request or return from **Settled**. Reading or renaming a chat keeps its place. You can still drag a chat to reorder it. The small ticket beside a title opens linked issues. To reorder a details card such as **Lineage**, drag from the center of its top edge.
- **Settings → Appearance → Usage charts** controls the new-thread cards. They share the checkout row’s width. The layout shows only complete rows and leaves room for composer notices. Select a card or the sidebar chart icon to open the **Usage** popup. Press **Escape** or select **×** to return to the chat.
- Limit charts use reported daily or longer windows from up to two providers. The frontend records readings locally as they arrive, up to 800 per account window over 16 days. Dotted projections estimate future use from the current pace. Hover for values and dates.
- Activity and token charts use T3 Code’s existing usage data and access permissions. They appear when there is activity and enough room below the composer. A fresh installation may have little history.

## Local HTML previews

Open a local `.html` or `.htm` link in the file viewer. A page outside the thread workspace can load supported images, media, scripts and styles from its own folder and subfolders. The viewer and its **Open file in preview browser** action use T3’s existing preview rules. Keep the page and its assets together in a dedicated folder. References to parent folders such as `../images` fall outside that scope.

External pages directly in the home directory or a drive root keep single-file access. Graphite also leaves remote environments, network shares, downloads and attachments on their normal T3 paths.

## Maintaining this branch

Rebase onto the matching official release tag and update `customFrontendBaseVersion` in `vite.config.ts` together. The release commit may still carry an older package version. Keep the desktop bridge and hash routing intact.

The layout draws on [J3 Code](https://github.com/jeremy-prt/j3-code). [Dither Code](https://github.com/alextyhwang/dither-code) inspired the chart style. Graphite renders these charts from the official T3 Code data model, with [Phosphor](https://github.com/phosphor-icons/react) interface icons.
