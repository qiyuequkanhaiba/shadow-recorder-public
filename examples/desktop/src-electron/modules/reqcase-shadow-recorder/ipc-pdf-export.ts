import { BrowserWindow } from 'electron';
import { writeFile } from 'node:fs/promises';

import { fileUrlForPath } from '../../trusted-sender';
import { installEntryNavigationGuard } from '../../window-guards';
import { assertPrintableHtmlReport } from './report-export';

export async function renderHtmlReportToPdf<TReport extends { htmlPath: string }>(
  report: TReport,
): Promise<TReport & { pdfPath: string }> {
  await assertPrintableHtmlReport(report.htmlPath);
  const win = new BrowserWindow({ show: false, width: 1200, height: 800 });
  const reportEntryUrl = fileUrlForPath(report.htmlPath);
  installEntryNavigationGuard(win, () => reportEntryUrl);
  try {
    await win.loadFile(report.htmlPath);
    const pdfBuffer = await win.webContents.printToPDF({
      landscape: false,
      printBackground: true,
      margins: { marginType: 'default' },
    });
    const pdfPath = report.htmlPath.replace(/\.html$/, '.pdf');
    await writeFile(pdfPath, pdfBuffer);
    return { ...report, pdfPath };
  } finally {
    win.destroy();
  }
}
