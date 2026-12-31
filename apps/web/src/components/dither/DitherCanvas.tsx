import { useLayoutEffect, useRef } from "react";

import { useTheme } from "~/hooks/useTheme";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { BAR_SHADE, createDitherGrid, ditherArea, type DitherGrid } from "./ditherRaster";

const CELL_PX = 2;

interface DitherSource {
  /** CSS colors, named by index in `draw`. Theme variables resolve against the canvas. */
  readonly colors: readonly string[];
  readonly draw: (grid: DitherGrid) => void;
  /** A fixed grid sizes the canvas. Without one, the grid fills the parent element. */
  readonly grid?: { readonly columns: number; readonly rows: number } | undefined;
}

function paint(canvas: HTMLCanvasElement, { colors, draw, grid: fixed }: DitherSource): void {
  const host = canvas.parentElement;
  const view = canvas.ownerDocument.defaultView;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!host || !view || !context) return;
  // Whole device pixels per cell: at 125% or 150% display scale, dots would come out uneven.
  const ratio = view.devicePixelRatio || 1;
  const cell = Math.max(1, Math.round(CELL_PX * ratio)) / ratio;
  const columns = fixed?.columns ?? Math.ceil(host.clientWidth / cell);
  const rows = fixed?.rows ?? Math.ceil(host.clientHeight / cell);
  if (columns === 0 || rows === 0) return;

  canvas.width = columns;
  canvas.height = rows;
  // A calendar has a fixed number of weeks. Keep the whole range visible at fractional
  // display scales and let the browser shrink its two axes together in a narrow column.
  canvas.style.width = fixed ? `${(columns * CELL_PX) / 16}rem` : `${columns * cell}px`;
  canvas.style.height = fixed ? "auto" : `${rows * cell}px`;

  const palette = colors.map((color) => {
    canvas.style.color = color;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = view.getComputedStyle(canvas).color;
    context.fillRect(0, 0, 1, 1);
    return new Uint32Array(context.getImageData(0, 0, 1, 1).data.buffer)[0] ?? 0;
  });
  const grid = createDitherGrid(columns, rows);
  draw(grid);
  const image = context.createImageData(columns, rows);
  const pixels = new Uint32Array(image.data.buffer);
  for (const [index, value] of grid.cells.entries()) {
    if (value > 0) pixels[index] = palette[value - 1] ?? 0;
  }
  context.putImageData(image, 0, 0);
}

/** Pixel art drawn at one canvas pixel per cell and scaled up by the browser. */
export function DitherCanvas({
  colors,
  draw,
  grid,
  className,
}: DitherSource & { readonly className?: string }) {
  const { theme, resolvedTheme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paints canvas pixels from the element's size and the theme's computed colors
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const repaint = () => paint(canvas, { colors, draw, grid });
    repaint();
    if (grid || !canvas.parentElement) return;
    return observeResize(canvas.parentElement, repaint);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- a theme change alters the computed colors, not the props
  }, [colors, draw, grid, theme, resolvedTheme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cn(
        "pointer-events-none [image-rendering:pixelated]",
        grid ? "max-w-full" : "absolute bottom-0 left-0 max-w-none",
        className,
      )}
    />
  );
}

const drawBar = (grid: DitherGrid) => ditherArea(grid, () => ({ level: 1, color: 0 }), BAR_SHADE);

/** Fills its positioned parent, for progress bars. */
export function DitherFill({ color }: { readonly color: string }) {
  return <DitherCanvas colors={[color]} draw={drawBar} />;
}
