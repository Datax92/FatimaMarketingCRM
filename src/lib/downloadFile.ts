"use client";

import { buildXlsx, xlsxFileName, type XlsxSheet } from "./xlsx";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Hands bytes to the browser as a download. */
export function downloadBytes(fileName: string, bytes: Uint8Array, mime: string): void {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Long enough for every browser to have started reading it.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Builds an `.xlsx` and downloads it. */
export function downloadXlsx(title: string, sheets: XlsxSheet[]): void {
  downloadBytes(xlsxFileName(title), buildXlsx(sheets), XLSX_MIME);
}
