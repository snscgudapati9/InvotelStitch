export const POS_CSV_MAX_BYTES = 10 * 1024 * 1024;

export function validatePosCsvFile(file) {
  if (!file) return "Please select the prepared POS staging CSV file.";
  if (!/\\.csv$/i.test(String(file.name || ""))) return "Please select a CSV file (.csv).";
  if (!Number.isFinite(file.size) || file.size <= 0) return "The selected CSV file is empty.";
  if (file.size > POS_CSV_MAX_BYTES) return "CSV file exceeds the 10 MB preview limit.";
  return "";
}

export function validatePosCsvMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) return "The selected CSV has no data rows.";
  const headers = matrix[0].map(value => String(value ?? "").trim());
  if (headers.every(header => !header)) return "The selected CSV has no column headers.";
  const normalized = headers.map(header => header.toLowerCase());
  const duplicates = normalized.filter((header, index) => header && normalized.indexOf(header) !== index);
  if (duplicates.length) return "The selected CSV contains duplicate column headers.";
  if (matrix.slice(1).every(row => !row.some(value => String(value ?? "").trim()))) {
    return "The selected CSV has no data rows.";
  }
  return "";
}

export function isFormulaLikeCell(value) {
  return typeof value === "string" && /^[\\s\\u0000-\\u001f]*[=+@\\-]/.test(value);
}

export function analyzePosMenuRows(rows) {
  const seen = new Set();
  let duplicateRows = 0;
  let formulaLikeCells = 0;
  return rows.map(row => {
    const name = String(row.__name ?? "").trim().toLocaleLowerCase();
    const category = String(row.__category ?? "").trim().toLocaleLowerCase();
    const variation = String(row.__variation ?? "").trim().toLocaleLowerCase();
    const key = name ? [name, category, variation].join("\\u001f") : "";
    const duplicate = Boolean(key && seen.has(key));
    if (key && !duplicate) seen.add(key);
    if (duplicate) duplicateRows++;
    const formulaCells = Object.entries(row)
      .filter(([field]) => !field.startsWith("__"))
      .filter(([, cell]) => isFormulaLikeCell(cell)).length;
    formulaLikeCells += formulaCells;
    return { ...row, __duplicate: duplicate, __formulaCells: formulaCells };
  }).map(row => row);
}
