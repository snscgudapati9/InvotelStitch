import test from "node:test";
import assert from "node:assert/strict";
import { POS_CSV_MAX_BYTES, POS_CSV_MAX_CELL_CHARS, POS_CSV_MAX_COLUMNS, POS_CSV_MAX_ROWS, validateCsvText, validatePosCsvFile, validatePosCsvMatrix } from "../src/utils/posCsvSafety.js";

test("CSV file guard rejects missing, wrong type, empty and oversized files", () => {
  assert.match(validatePosCsvFile(null), /select/i);
  assert.match(validatePosCsvFile({ name: "menu.xlsx", size: 100 }), /CSV/i);
  assert.match(validatePosCsvFile({ name: "menu.csv", size: 0 }), /empty/i);
  assert.match(validatePosCsvFile({ name: "menu.csv", size: POS_CSV_MAX_BYTES + 1 }), /10 MB/i);
  assert.equal(validatePosCsvFile({ name: "menu.CSV", size: 128 }), "");
});

test("CSV matrix guard rejects empty data, missing headers and duplicate headers", () => {
  assert.match(validatePosCsvMatrix([]), /no data rows/i);
  assert.match(validatePosCsvMatrix([["", "  "], ["a", "b"]]), /no column headers/i);
  assert.match(validatePosCsvMatrix([["Item", " item "], ["Tea", "Bar"]]), /duplicate/i);
  assert.match(validatePosCsvMatrix([["Item", "Price"], ["", ""]]), /no data rows/i);
});

test("CSV matrix guard accepts unique headers and at least one data row", () => {
  assert.equal(validatePosCsvMatrix([["Item", "Price"], ["Tea", "25"]]), "");
});

import { analyzePosMenuRows, isFormulaLikeCell } from "../src/utils/posCsvSafety.js";

test("duplicate menu identities are flagged without changing original row values", () => {
  const input = [
    { __name: "Paneer Tikka", __category: "Starters", __variation: "Regular", price: "220" },
    { __name: " paneer tikka ", __category: "starters", __variation: "regular", price: "220" },
    { __name: "Paneer Tikka", __category: "Starters", __variation: "Large", price: "320" },
    { __name: "", __category: "Starters", __variation: "", price: "10" }
  ];
  const output = analyzePosMenuRows(input);
  assert.deepEqual(output.map(row => row.__duplicate), [false, true, false, false]);
  assert.equal(output[1].price, "220");
  assert.equal(input[1].price, "220");
});

test("formula-like cell prefixes are detected for manual review", () => {
  for (const value of ["=1+1", "+SUM(A1:A2)", "@cmd", "-1+2", "  =HYPERLINK(1)", "\t=1+1"]) {
    assert.equal(isFormulaLikeCell(value), true, value);
  }
  for (const value of ["Paneer Tikka", "25", "5% GST", ""]) {
    assert.equal(isFormulaLikeCell(value), false, value);
  }
});

test("row analysis counts formula-like cells and leaves source cell content intact", () => {
  const source = { __name: "Test", __category: "Bar", __variation: "", Item: "=1+1", Price: "25" };
  const [row] = analyzePosMenuRows([source]);
  assert.equal(row.__formulaCells, 1);
  assert.equal(row.Item, "=1+1");
  assert.equal(source.Item, "=1+1");
});

test("CSV preflight accepts escaped quotes, quoted commas, multiline fields and BOM", () => {
  const csv = "\\uFEFFItem,Description\\r\\nTea,\"black, tea\"\\r\\nJuice,\"fresh \"\"orange\"\"\\njuice\"\\r\\n";
  assert.equal(validateCsvText(csv), "");
});

test("CSV preflight rejects unmatched quotes, quotes inside unquoted fields and trailing junk", () => {
  assert.match(validateCsvText('Item,Description\\nTea,"unfinished'), /unmatched quotation/i);
  assert.match(validateCsvText('Item,Price\\nTea,2"0'), /inside an unquoted field/i);
  assert.match(validateCsvText('Item,Description\\nTea,"black"junk'), /after a closing quote/i);
});

test("CSV preflight rejects inconsistent column counts and ignores blank lines", () => {
  assert.match(validateCsvText("Item,Price\\nTea,20,extra\\n"), /inconsistent number of columns/i);
  assert.equal(validateCsvText("\\uFEFFItem,Price\\r\\nTea,20\\r\\n\\r\\nCoffee,25\\r\\n"), "");
});

test("CSV preflight enforces preview limits for columns, cells and rows", () => {
  const tooManyColumns = Array(POS_CSV_MAX_COLUMNS + 1).fill("h").join(",");
  assert.match(validateCsvText(tooManyColumns + "\\n" + tooManyColumns), /100-column/i);
  assert.match(validateCsvText("Item\\n" + "x".repeat(POS_CSV_MAX_CELL_CHARS + 1)), /32 KB/i);
  const tooManyRows = "Item\\n" + "x\\n".repeat(POS_CSV_MAX_ROWS);
  assert.match(validateCsvText(tooManyRows), /20,000-row/i);
});
