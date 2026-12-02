import test from "node:test";
import assert from "node:assert/strict";
import { POS_CSV_MAX_BYTES, validatePosCsvFile, validatePosCsvMatrix } from "../src/utils/posCsvSafety.js";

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
