import type { Row, Worksheet } from "exceljs";

const headerFill = "FF1E40AF";
const stripeFill = "FFF5F8FC";
const labelFill = "FFEFF6FF";
const hairline = { style: "thin" as const, color: { argb: "FFD9E2EC" } };
const cellBorder = { top: hairline, left: hairline, bottom: hairline, right: hairline };
const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

export function excelNumberFormat(header: string) {
  if (/date\/time/i.test(header)) return "dd/mm/yyyy hh:mm";
  if (header === "Variation quantity") return "#,##0;[Red]-#,##0";
  if (header === "Variation weight (kg)") return "#,##0.000;[Red]-#,##0.000";
  if (/\(kg\)|\bin kg\b/i.test(header)) return "#,##0.000";
  if (/quantity|cartons|units per carton|weight per unit|challans/i.test(header)) return "#,##0";
  return undefined;
}

export function styleExcelTitle(row: Row, columnCount: number) {
  row.height = 30;
  for (let column = 1; column <= columnCount; column++) {
    row.getCell(column).fill = solid(headerFill);
  }
  row.getCell(1).font = { bold: true, size: 16, color: { argb: "FFFFFFFF" } };
  row.getCell(1).alignment = { vertical: "middle" };
}

export function styleExcelMeta(row: Row) {
  const label = row.getCell(1);
  label.font = { bold: true, color: { argb: "FF1E3A8A" } };
  label.fill = solid(labelFill);
  label.border = cellBorder;
  row.getCell(2).font = { color: { argb: "FF0F172A" } };
}

export function styleExcelHeader(row: Row, columnCount: number) {
  row.height = 32;
  for (let column = 1; column <= columnCount; column++) {
    const cell = row.getCell(column);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = solid(headerFill);
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = cellBorder;
  }
}

export function styleExcelBody(
  sheet: Worksheet,
  firstRow: number,
  lastRow: number,
  formatFor: (column: number) => string | undefined,
  columnCount: number,
) {
  for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    const striped = (rowNumber - firstRow) % 2 === 1;
    for (let column = 1; column <= columnCount; column++) {
      const cell = row.getCell(column);
      const numFmt = formatFor(column);
      cell.border = cellBorder;
      if (striped) cell.fill = solid(stripeFill);
      if (numFmt) cell.numFmt = numFmt;
      cell.alignment = { vertical: "middle", horizontal: numFmt ? "right" : "left" };
    }
  }
}

export function styleExcelTable(sheet: Worksheet, headerRow: Row, headers: string[], lastRow = sheet.rowCount) {
  styleExcelHeader(headerRow, headers.length);
  styleExcelBody(sheet, headerRow.number + 1, lastRow, (column) => excelNumberFormat(headers[column - 1] ?? ""), headers.length);
}
