# Graphite for T3 Code

This branch builds a custom frontend for **T3 Code 0.1.19-nightly.20261231.7085**. The official desktop app still manages your servers, agents, connections, and native window controls.

## Use the build

1. Check the version in **About T3 Code**. Pick a branch built from the same release.
2. From the repository root, follow [first checkout](../../docs/operations/00_development.md#first-checkout) and run `vp i`. In `apps/web`, run `vp build`. Leave `VITE_HTTP_URL` and `VITE_WS_URL` unset.
3. Save any unsent work. In T3 Code, choose **View → Use Custom Frontend…**. On Windows and Linux, press **Alt** to show the menu.
4. Choose the absolute path of the `apps/web/dist` folder containing `index.html`. Select **Trust and Use** only for code you trust with your desktop permissions. The window reloads.

Choose **View → Restore Bundled Frontend** to switch back. The desktop menu remains available if the custom frontend fails to load. See [custom frontends on desktop](../../docs/user/custom-frontends.md) for live editing and recovery.

## Appearance and usage

- The sidebar switches between **Inbox** and **Projects**. Its toggle moves with the chat frame. The terminal, thread details, and right panel have their own controls.
- Graphite follows light and dark mode when no palette is selected. If you already have a theme, select **Graphite** under **Settings → Appearance** to try the matching colors. The panel animation setting and the system’s reduced motion preference still apply.
- **Settings → Appearance → Usage charts** controls the new-thread cards. They share the checkout row’s width. The layout shows only complete rows and leaves room for composer notices. Select a card to open **Usage**.
- Limit charts use reported daily or longer windows from up to two providers. The frontend records readings locally as they arrive, up to 800 per account window over 16 days. Dotted projections estimate future use from the current pace. Hover for values and dates.
- Activity and token charts use T3 Code’s existing usage data and access permissions. They appear when there is activity and enough room below the composer. A fresh installation may have little history.

## Maintaining this branch

Rebase onto the matching official release tag and update `customFrontendBaseVersion` in `vite.config.ts` together. The release commit may still carry an older package version. Keep the desktop bridge and hash routing intact.

The layout draws on [J3 Code](https://github.com/jeremy-prt/j3-code). [Dither Code](https://github.com/alextyhwang/dither-code) inspired the chart style. Graphite renders these charts from the official T3 Code data model, with [Phosphor](https://github.com/phosphor-icons/react) interface icons.
