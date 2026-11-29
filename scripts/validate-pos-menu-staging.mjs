import assert from "node:assert/strict";
import * as XLSX from "xlsx";

const filePath = process.argv[2];
if (!filePath) {
  console.error("Usage: node scripts/validate-pos-menu-staging.mjs <staging.csv>");
  process.exit(2);
}

const workbook = XLSX.readFile(filePath, { raw: false });
assert.ok(workbook.SheetNames.length > 0, "CSV must contain a readable worksheet");
const sheet = workbook.Sheets[workbook.SheetNames[0]];
const rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
assert.equal(rows.length, 420, "Expected exactly 420 prepared sellable rows");

const requiredColumns = [
  "source_row_number", "menu_display_name", "category", "selling_price",
  "gst_rate", "tax_inclusive_status", "price_status", "is_active",
  "variation_name", "import_action"
];
const headers = Object.keys(rows[0] ?? {});
for (const header of requiredColumns) {
  assert.ok(headers.includes(header), `Missing required CSV column: ${header}`);
}

const count = (predicate) => rows.filter(predicate).length;
const gstMissing = count(r => String(r.gst_rate ?? "").trim() === "");
const taxUnconfirmed = count(r => /NOT_SUPPLIED|NOT CONFIRMED|REQUIRES_OWNER/i.test(String(r.tax_inclusive_status ?? "")));
const openPrice = count(r => /OPEN_PRICE/i.test(String(r.price_status ?? "")));
const blocked = count(r => /BLOCKED|ZERO/i.test(String(r.price_status ?? "")));
const active = count(r => String(r.is_active).toLowerCase() === "true");
const variations = count(r => String(r.variation_name ?? "").trim() !== "");
const distinctSourceRows = new Set(rows.map(r => String(r.source_row_number))).size;
const blankNames = count(r => String(r.menu_display_name ?? "").trim() === "");
const prepareOnly = count(r => String(r.import_action) === "PREPARE_ONLY");

const expected = {
  gstMissing: 166,
  taxUnconfirmed: 420,
  openPrice: 3,
  blocked: 1,
  active: 0,
  variations: 222,
  distinctSourceRows: 304,
  blankNames: 0,
  prepareOnly: 420
};
const actual = { gstMissing, taxUnconfirmed, openPrice, blocked, active, variations, distinctSourceRows, blankNames, prepareOnly };
assert.deepEqual(actual, expected, "Staging fixture invariants changed; stop and review the source file");

console.log("POS menu staging fixture validation: PASS");
console.table({ totalRows: rows.length, ...actual });
