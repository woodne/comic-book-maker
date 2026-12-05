'use strict';
// Page geometry is in "page units": every page is 1000 x 1400.
const PAGE_W = 1000;
const PAGE_H = 1400;
const MARGIN = 40;
const GUTTER = 24;

// Each layout is a list of rows; each row is a list of relative column widths.
const LAYOUTS = [
  { id: 'cover', name: 'Cover', rects: [{ x: 40, y: 250, w: 920, h: 1110 }] },
  { id: 'one', name: '1 big', rows: [[1]] },
  { id: 'two-rows', name: '2 wide', rows: [[1], [1]] },
  { id: 'two-cols', name: '2 tall', rows: [[1, 1]] },
  { id: 'three-rows', name: '3 wide', rows: [[1], [1], [1]] },
  { id: 'big-top', name: 'Big top', rows: [[1], [1, 1]], heights: [1.3, 1] },
  { id: 'big-bottom', name: 'Big bottom', rows: [[1, 1], [1]], heights: [1, 1.3] },
  { id: 'four', name: '4 boxes', rows: [[1, 1], [1, 1]] },
  { id: 'mix', name: 'Mix', rows: [[2, 1], [1], [1, 2]] },
  { id: 'five', name: '5 boxes', rows: [[1, 1], [1], [1, 1]] },
  { id: 'six', name: '6 boxes', rows: [[1, 1], [1, 1], [1, 1]] },
  { id: 'strip', name: 'Action!', rows: [[1, 1, 1], [1], [1, 1, 1]], heights: [1, 1.4, 1] },
  { id: 'blank', name: 'No boxes', rows: [] },
];

function layoutRects(id) {
  const layout = LAYOUTS.find((l) => l.id === id) || LAYOUTS[0];
  if (layout.rects) return layout.rects.map((r) => ({ ...r }));
  const rows = layout.rows;
  if (!rows.length) return [];
  const heights = layout.heights || rows.map(() => 1);
  const hsum = heights.reduce((a, b) => a + b, 0);
  const totalH = PAGE_H - 2 * MARGIN - GUTTER * (rows.length - 1);
  const rects = [];
  let y = MARGIN;
  rows.forEach((cols, r) => {
    const h = (totalH * heights[r]) / hsum;
    const wsum = cols.reduce((a, b) => a + b, 0);
    const totalW = PAGE_W - 2 * MARGIN - GUTTER * (cols.length - 1);
    let x = MARGIN;
    cols.forEach((c) => {
      const w = (totalW * c) / wsum;
      rects.push({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
      x += w + GUTTER;
    });
    y += h + GUTTER;
  });
  return rects;
}
