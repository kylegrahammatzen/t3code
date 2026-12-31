/** One byte per cell: 0 is empty, any other value is 1 plus the index of the cell's color. */
export interface DitherGrid {
  readonly columns: number;
  readonly rows: number;
  readonly cells: Uint8Array;
}

/** How much of the area the dots cover, from 0 to 1, at the top and at the base of a shape. */
interface DitherShade {
  readonly top: number;
  readonly base: number;
}

interface DitherColumn {
  /** Height as a share of the grid, from 0 to 1. */
  readonly level: number;
  readonly color: number;
  /** Draws a broken edge, so an estimate never reads as a measured value. */
  readonly estimated?: boolean;
}

const AREA_SHADE: DitherShade = { top: 0.8, base: 0.04 };
export const BAR_SHADE: DitherShade = { top: 0.95, base: 0.4 };

// 4×4 ordered dither: the order in which the cells of a tile fill in as the density grows.
const FILL_ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function isDot(column: number, row: number, density: number): boolean {
  return density > ((FILL_ORDER[(row & 3) * 4 + (column & 3)] ?? 0) + 0.5) / 16;
}

export function createDitherGrid(columns: number, rows: number): DitherGrid {
  return { columns, rows, cells: new Uint8Array(columns * rows) };
}

/**
 * Fills the area under a line. A later area hides what it covers, dots and gaps alike, so two
 * series stay apart where they overlap. `columnAt` gets the column's place from 0 to 1.
 */
export function ditherArea(
  grid: DitherGrid,
  columnAt: (position: number) => DitherColumn | null,
  shade: DitherShade = AREA_SHADE,
): void {
  const { columns, rows, cells } = grid;
  const shapes = Array.from({ length: columns }, (_, column) => columnAt((column + 0.5) / columns));
  const topOf = (column: number) => {
    const shape = shapes[column];
    if (!shape) return null;
    return rows - Math.max(1, Math.round(Math.min(1, Math.max(0, shape.level)) * rows));
  };
  for (let column = 0; column < columns; column += 1) {
    const shape = shapes[column];
    const top = topOf(column);
    if (!shape || top === null) continue;
    // Where the level jumps, the edge runs down the taller column to meet its neighbor.
    const lowest = Math.max(topOf(column - 1) ?? top, topOf(column + 1) ?? top);
    const edgeEnd = Math.max(top, lowest - 1);
    const depth = Math.max(1, rows - 1 - top);
    for (let row = top; row < rows; row += 1) {
      const drawn =
        row <= edgeEnd
          ? !shape.estimated || ((column + row) & 2) === 0
          : isDot(column, row, shade.top + ((shade.base - shade.top) * (row - top)) / depth);
      cells[row * columns + column] = drawn ? shape.color + 1 : 0;
    }
  }
}

export function ditherRect(
  grid: DitherGrid,
  rect: {
    readonly column: number;
    readonly row: number;
    readonly columns: number;
    readonly rows: number;
  },
  color: number,
  density: number,
): void {
  for (let row = rect.row; row < Math.min(grid.rows, rect.row + rect.rows); row += 1) {
    for (
      let column = rect.column;
      column < Math.min(grid.columns, rect.column + rect.columns);
      column += 1
    ) {
      if (isDot(column, row, density)) grid.cells[row * grid.columns + column] = color + 1;
    }
  }
}
