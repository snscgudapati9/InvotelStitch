import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";

test("official SheetJS exposes the upload and export APIs used by InvotelStitch", () => {
  assert.equal(typeof XLSX.read, "function");
  assert.equal(typeof XLSX.utils.sheet_to_json, "function");
  assert.equal(typeof XLSX.utils.json_to_sheet, "function");
  assert.equal(typeof XLSX.utils.book_new, "function");
  assert.equal(typeof XLSX.utils.book_append_sheet, "function");
  assert.equal(typeof XLSX.writeFile, "function");
});

test("uploaded array-buffer workbook parses with the current staging options", () => {
  const sourceRows = [
    { "Item Name": "Paneer Tikka", "GST Rate": "5%", Active: "FALSE" },
    { "Item Name": "Filter Coffee", "GST Rate": "", Active: "TRUE" }
  ];
  const sourceSheet = XLSX.utils.json_to_sheet(sourceRows);
  const sourceBook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(sourceBook, sourceSheet, "Menu");
  const bytes = XLSX.write(sourceBook, { type: "array", bookType: "xlsx" });
  const uploadedBuffer = bytes instanceof ArrayBuffer\n    ? bytes\n    : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const workbook = XLSX.read(uploadedBuffer, { type: "array", raw: false });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const parsed = XLSX.utils.sheet_to_json(firstSheet, { defval: "", raw: false });

  assert.deepEqual(parsed, [
    { "Item Name": "Paneer Tikka", "GST Rate": "5%", Active: false },
    { "Item Name": "Filter Coffee", "GST Rate": "", Active: true }
  ]);
});

test("report export preserves row order, column order and text values in an XLSX round trip", () => {
  const rows = [
    { Item: "=not-a-formula", Quantity: 2, Department: "Kitchen" },
    { Item: "Coffee", Quantity: 1, Department: "Bar" }
  ];
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Report");
  const bytes = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
  const reopened = XLSX.read(bytes, { type: "buffer", raw: false });
  const report = reopened.Sheets.Report;
  const output = XLSX.utils.sheet_to_json(report, { defval: "", raw: false });

  assert.deepEqual(reopened.SheetNames, ["Report"]);
  assert.deepEqual(output, [\n    { Item: "=not-a-formula", Quantity: "2", Department: "Kitchen" },\n    { Item: "Coffee", Quantity: "1", Department: "Bar" }\n  ]);
  assert.equal(report.A2.t, "s");
  assert.equal(report.A2.f, undefined);
});
