// Printing and exporting the diagram of a wing. The pages are the ones of the order's diagram (see order-diagram-page.ts):
// A4 with 10 mm margins, each page one image of the printable area, so the wing is in real size (1:1) in both.

import { jsPDF } from 'jspdf';
import { DIAGRAM_PAGE } from '../../customers/order-editor/order-diagram-page';

const MARGIN_MM = 10;

export function wingPdf(pages: HTMLCanvasElement[]): jsPDF {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  pages.forEach((page, i) => {
    if (i > 0) {
      pdf.addPage('a4', 'portrait');
    }
    pdf.addImage(page.toDataURL('image/png'), 'PNG', MARGIN_MM, MARGIN_MM, DIAGRAM_PAGE.widthMm, DIAGRAM_PAGE.heightMm);
  });
  return pdf;
}

/** Prints the pages from a hidden frame of their own, so nothing else of the app is on the paper. */
export function printWingPages(pages: HTMLCanvasElement[]): void {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  frame.onload = () => {
    const win = frame.contentWindow!;
    win.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 1000));
    win.focus();
    win.print();
  };
  const size = `width:${DIAGRAM_PAGE.widthMm}mm;height:${DIAGRAM_PAGE.heightMm}mm`;
  frame.srcdoc = `<!doctype html><html><head><style>
    @page { size: A4 portrait; margin: ${MARGIN_MM}mm; }
    html, body { margin: 0; padding: 0; }
    img { display: block; ${size}; }
    img + img { break-before: page; }
  </style></head><body>${pages.map(page => `<img src="${page.toDataURL('image/png')}" alt="">`).join('')}</body></html>`;
  document.body.appendChild(frame);
  // in case the browser doesn't tell when printing ends
  setTimeout(() => frame.remove(), 10 * 60 * 1000);
}
