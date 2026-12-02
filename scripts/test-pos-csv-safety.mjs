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
