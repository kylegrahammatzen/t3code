import { msg, type Msg } from "gt-react";

import {
  isDefaultThreadDetailsOrder,
  moveThreadDetailsBlock,
  type ThreadDetailsBlockId,
} from "./threadDetailsItems";

const TITLES = { environment: msg("Environment"), usage: msg("Usage") } as const;

const SECTION_OF_BLOCK: Partial<Record<ThreadDetailsBlockId, keyof typeof TITLES>> = {
  environment: "environment",
  workspace: "environment",
  openIn: "environment",
  scripts: "environment",
  branch: "environment",
  git: "environment",
  repositories: "environment",
  usage: "usage",
  context: "usage",
  machineLoad: "usage",
};

export interface ThreadDetailsSectionBlocks {
  readonly id: string;
  /** Null when the block shows its own title, such as servers and tasks. */
  readonly title: string | Msg | null;
  readonly blocks: ThreadDetailsBlockId[];
}

/** Groups blocks into sections. A section sits where its first block does. */
export function groupThreadDetailsBlocks(
  order: ReadonlyArray<ThreadDetailsBlockId>,
): ThreadDetailsSectionBlocks[] {
  const sections = new Map<string, ThreadDetailsSectionBlocks>();
  for (const block of order) {
    const name = SECTION_OF_BLOCK[block];
    // Prefixed, since a titled section shares its name with one of its blocks.
    const id = name ? `section-${name}` : block;
    const section = sections.get(id);
    if (section) section.blocks.push(block);
    else sections.set(id, { id, title: name ? TITLES[name] : null, blocks: [block] });
  }
  return [...sections.values()];
}

/** Inside its section a row moves alone. Dropped on another section, it takes its own along. */
export function moveThreadDetailsRow(
  order: ReadonlyArray<ThreadDetailsBlockId>,
  block: ThreadDetailsBlockId,
  target: ThreadDetailsBlockId,
): ThreadDetailsBlockId[] {
  const sections = groupThreadDetailsBlocks(order);
  const from = sections.findIndex((section) => section.blocks.includes(block));
  const to = sections.findIndex((section) => section.blocks.includes(target));
  if (from === to) {
    const grouped = sections.flatMap((section) => section.blocks);
    return [...moveThreadDetailsBlock(grouped, block, target)] as ThreadDetailsBlockId[];
  }
  sections.splice(to, 0, ...sections.splice(from, 1));
  const next = sections.flatMap((section) => section.blocks);
  return isDefaultThreadDetailsOrder(next) ? [] : next;
}
