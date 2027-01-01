import { describe, expect, it } from "vite-plus/test";
import { render } from "../../test/render";
import { createSidebarListMotion } from "./Sidebar.motion";

describe("sidebar list motion", () => {
  it("changes inbox section without dragging a title across the other chats", async () => {
    await using screen = await render(null);
    const list = document.createElement("ul");
    list.style.cssText = "position: relative; margin: 0";
    for (let i = 0; i < 9; i++) {
      const row = document.createElement("li");
      row.dataset.sidebarSection = "running";
      row.style.height = "32px";
      row.textContent = `Thread ${i}`;
      list.append(row);
    }
    screen.container.append(list);
    const finished = list.firstElementChild as HTMLElement;
    const motion = createSidebarListMotion(list);
    try {
      motion.update(false);
      finished.dataset.sidebarSection = "read";
      list.append(finished);
      motion.update(true);
      const animations = list.getAnimations({ subtree: true });
      for (const animation of animations) animation.pause();
      for (const time of [0, 30, 75, 150]) {
        for (const animation of animations) animation.currentTime = time;
        const relativeTop = finished.getBoundingClientRect().top - list.getBoundingClientRect().top;
        expect(Math.abs(relativeTop - finished.offsetTop)).toBeLessThanOrEqual(32);
      }
      expect(getComputedStyle(finished).opacity).toBe("1");
    } finally {
      motion.dispose();
    }
  });

  it.each(["restore", "delete"])(
    "keeps Show more one row below the replacement during %s",
    async (action) => {
      await using screen = await render(null);
      const list = document.createElement("ul");
      list.style.cssText =
        "position:relative; display:flex; flex-direction:column; gap:2px; margin:0";
      const row = (section?: string) => {
        const item = document.createElement("li");
        item.style.height = "30px";
        if (section) item.dataset.sidebarSection = section;
        return item;
      };
      const heading = row();
      const outgoing = row("settled");
      const more = row();
      list.append(row("active"), heading, outgoing, row("settled"), more);
      screen.container.append(list);
      const motion = createSidebarListMotion(list);
      try {
        motion.update(false);
        if (action === "restore") {
          outgoing.dataset.sidebarSection = "active";
          heading.before(outgoing);
        } else {
          outgoing.remove();
        }
        const incoming = row("settled");
        more.before(incoming);
        motion.update(true);

        const exit = list.querySelector<HTMLElement>("[inert]");
        expect(exit).not.toBeNull();
        const animations = list.getAnimations({ subtree: true });
        for (const animation of animations) animation.pause();
        for (const time of [0, 45, 75, 120, 150]) {
          for (const animation of animations) animation.currentTime = time;
          const gap = more.getBoundingClientRect().top - incoming.getBoundingClientRect().bottom;
          expect(gap).toBeCloseTo(2);
          // Pausing on the final frame must not reveal the copy awaiting finish cleanup.
          if (time >= 75) expect(getComputedStyle(exit!).opacity).toBe("0");
        }
      } finally {
        motion.dispose();
      }
    },
  );

  // regression: #52953 a short list absorbed the release padding and kept it, lifting the shelves
  it("drops release padding a short list's free space absorbs", async () => {
    await using screen = await render(null);
    const viewport = document.createElement("div");
    viewport.dataset.slot = "scroll-area-viewport";
    viewport.style.cssText = "display: flex; flex-direction: column; height: 300px; overflow: auto";
    const list = document.createElement("ul");
    list.style.cssText = "position: relative; flex: 1; margin: 0";
    for (let index = 0; index < 3; index++) {
      const row = document.createElement("li");
      row.style.height = "40px";
      list.append(row);
    }
    const dragSpacer = document.createElement("li");
    dragSpacer.style.cssText = "position: absolute; inset-inline: 0; bottom: -120px; height: 1px";
    list.append(dragSpacer);
    viewport.append(list);
    screen.container.append(viewport);
    const motion = createSidebarListMotion(list);
    motion.update(false);

    viewport.scrollTop = 100;
    motion.release(0);
    dragSpacer.remove();
    motion.update(false);

    expect(list.style.paddingBottom).toBe("");
    expect(viewport.scrollTop).toBe(0);
    motion.dispose();
  });

  it("animates only rows whose move passes the viewport", async () => {
    await using screen = await render(null);
    const viewport = document.createElement("div");
    viewport.dataset.slot = "scroll-area-viewport";
    viewport.style.cssText = "height: 300px; overflow: auto; overflow-anchor: none";
    const list = document.createElement("ul");
    list.style.position = "relative";
    const rows = Array.from({ length: 200 }, () => {
      const row = document.createElement("li");
      row.style.height = "40px";
      return row;
    });
    list.append(...rows);
    viewport.append(list);
    screen.container.append(viewport);
    viewport.scrollTop = 4000;
    const motion = createSidebarListMotion(list);
    motion.update(false);

    const last = rows.at(-1)!;
    list.prepend(last);
    motion.update(true);

    expect(rows[102]!.getAnimations()).toHaveLength(1);
    expect(last.getAnimations()).toHaveLength(1);
    expect(list.getAnimations({ subtree: true }).length).toBeLessThan(20);
    motion.dispose();
  });
});
