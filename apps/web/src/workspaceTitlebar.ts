// The sidebar's toggle leads the page's title row, so the title starts past it.
// A macOS thread pop-out has no sidebar, so its title bar starts after the native window buttons.
export const SIDEBAR_TOGGLE_INSET_CLASS =
  "[[data-popout-window-buttons]_&]:pl-[var(--desktop-window-controls-inset,90px)] [[data-sidebar-toggle]_&]:pl-[var(--workspace-titlebar-content-left)] [[data-sidebar-drag-state]_&]:transition-none!";
