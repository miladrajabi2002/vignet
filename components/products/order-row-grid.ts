/**
 * Shared grid for the desktop orders list: the header row and every order row
 * use it so the columns line up. Every track has a fixed share (no `auto`),
 * since each row is its own grid: an `auto` column would size itself to that
 * row's text and the columns would drift from row to row. Items only get a
 * column from `lg` up, where the sidebar leaves room.
 */
export const ORDER_ROW_GRID =
  'grid items-center gap-x-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.2fr)_11rem_8.5rem_7.5rem_1rem] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,1.5fr)_11rem_8.5rem_7.5rem_1rem]'
