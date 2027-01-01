/** One byte per cell: 0 is empty, any other value is 1 plus the index of the cell's color. */
export interface DitherGrid {
  readonly columns: number;
  readonly rows: number;
  readonly cells: Uint8Array;
}

// 4×4 ordered dither: the order in which the cells of a tile fill in as the density grows.
const FILL_ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function isDot(column: number, row: number, density: number): boolean {
  return density > ((FILL_ORDER[(row & 3) * 4 + (column & 3)] ?? 0) + 0.5) / 16;
}

export function createDitherGrid(columns: number, rows: number): DitherGrid {
  return { columns, rows, cells: new Uint8Array(columns * rows) };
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
