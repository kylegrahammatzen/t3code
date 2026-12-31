import type { PreviewMiniPlayerFrame } from "../preview/previewMiniPlayerLayout";

export const THREAD_DETAILS_CARD_GAP = 12;
// Docked at the edge, a narrower chat beats a floating window over it.
const DOCKED_MIN_CHAT_WIDTH = 440;

export function resolveThreadDetailsCardDensity(
  height: number,
  content: { full: number; compact: number },
) {
  if (content.full === 0 || content.full <= height) return "full";
  if (content.compact === 0 || content.compact <= height) return "compact";
  return "essential";
}

export function resolveThreadDetailsCardLayout({
  container,
  narrowestWidth = container.width,
  width,
  lane,
  frame,
  overlapsDetailsCard = false,
}: {
  container: { width: number; height: number };
  // While a panel animates the container, the card fits only if it fits at both ends.
  narrowestWidth?: number;
  /** The measured --thread-details-panel-width, which scales with the interface font size. */
  width: number;
  lane: { padding: number; minChatWidth: number };
  frame: PreviewMiniPlayerFrame | null;
  overlapsDetailsCard?: boolean;
}) {
  const gap = THREAD_DETAILS_CARD_GAP;
  const x = container.width - width;
  // The transition ends are sampled once, so a resize mid-animation can leave them
  // wider than the container is now.
  const fitWidth = Math.min(narrowestWidth, container.width);
  const minChatWidth = Math.min(lane.minChatWidth, DOCKED_MIN_CHAT_WIDTH);
  const chatWidth = fitWidth - width - lane.padding * 2;
  if (chatWidth <= 0 || chatWidth < minChatWidth) return null;
  const height =
    overlapsDetailsCard && frame && frame.x + frame.width > x - gap && frame.x < x + width + gap
      ? Math.min(container.height, frame.y - gap)
      : container.height;
  if (height < 160) return null;
  return {
    x,
    right: 0,
    width,
    height,
  } as const;
}
