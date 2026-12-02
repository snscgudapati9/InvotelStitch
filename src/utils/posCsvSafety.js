export const POS_CSV_MAX_BYTES = 10 * 1024 * 1024;
export const POS_CSV_MAX_ROWS = 20000;
export const POS_CSV_MAX_COLUMNS = 100;
export const POS_CSV_MAX_CELL_CHARS = 32768;

export function validatePosCsvFile(file) {
  if (!file) return "Please select the prepared POS staging CSV file.";
  if (!/\.csv$/i.test(String(file.name || ""))) return "Please select a CSV file (.csv).";
  if (!Number.isFinite(file.size) || file.size <= 0) return "The selected CSV file is empty.";
  if (file.size > POS_CSV_MAX_BYTES) return "CSV file exceeds the 10 MB preview limit.";
  return "";
}

export function validateCsvText(text) {
  if (typeof text !== "string" || !text.length) return "The selected CSV file is empty.";
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let inQuotes = false;
  let afterQuote = false;
  let fieldLength = 0;
  let rowFields = 1;
  let expectedFields = null;
  let rowHasContent = false;
  let rows = 0;
  let line = 1;

  const finishField = () => {
    if (fieldLength > POS_CSV_MAX_CELL_CHARS) return "CSV cell exceeds the 32 KB preview limit at line " + line + ".";
    fieldLength = 0;
    rowFields++;
    if (rowFields > POS_CSV_MAX_COLUMNS) return "CSV exceeds the 100-column preview limit at line " + line + ".";
    return "";
  };
  const finishRow = () => {
    const hasData = rowHasContent || fieldLength > 0 || rowFields > 1;
    if (hasData) {
      if (fieldLength > POS_CSV_MAX_CELL_CHARS) return "CSV cell exceeds the 32 KB preview limit at line " + line + ".";
      const fields = rowFields;
      if (expectedFields === null) expectedFields = fields;
      else if (fields !== expectedFields) return "CSV row has an inconsistent number of columns at line " + line + ".";
      rows++;
      if (rows > POS_CSV_MAX_ROWS) return "CSV exceeds the 20,000-row preview limit.";
    }
    fieldLength = 0;
    rowFields = 1;
    rowHasContent = false;
    afterQuote = false;
    return "";
  };

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          fieldLength++;
          i++;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        fieldLength++;
        rowHasContent = true;
        if (ch === "\n") line++;
      }
      if (fieldLength > POS_CSV_MAX_CELL_CHARS) return "CSV cell exceeds the 32 KB preview limit at line " + line + ".";
      continue;
    }

    if (afterQuote) {
      if (ch === " " || ch === "\t") continue;
      if (ch === ",") {
        const error = finishField();
        if (error) return error;
        afterQuote = false;
        rowHasContent = true;
        continue;
      }
      if (ch === "\n" || ch === "\r") {
        const error = finishRow();
        if (error) return error;
        if (ch === "\r" && source[i + 1] === "\n") i++;
        line++;
        continue;
      }
      return "Unexpected character after a closing quote at line " + line + ".";
    }

    if (ch === '"') {
      if (fieldLength !== 0) return "Quote found inside an unquoted field at line " + line + ".";
      inQuotes = true;
      rowHasContent = true;
    } else if (ch === ",") {
      const error = finishField();
      if (error) return error;
      rowHasContent = true;
    } else if (ch === "\n" || ch === "\r") {
      const error = finishRow();
      if (error) return error;
      if (ch === "\r" && source[i + 1] === "\n") i++;
      line++;
    } else {
      fieldLength++;
      if (ch !== " " && ch !== "\t") rowHasContent = true;
      if (fieldLength > POS_CSV_MAX_CELL_CHARS) return "CSV cell exceeds the 32 KB preview limit at line " + line + ".";
    }
  }

  if (inQuotes) return "CSV contains an unmatched quotation mark.";
  if (fieldLength > 0 || rowFields > 1 || rowHasContent || afterQuote) {
    const error = finishRow();
    if (error) return error;
  }
  if (rows === 0) return "The selected CSV has no data rows.";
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
  return typeof value === "string" && /^[\s\u0000-\u001f]*[=+@\-]/.test(value);
}

export function analyzePosMenuRows(rows) {
  const seen = new Set();
  return rows.map(row => {
    const name = String(row.__name ?? "").trim().toLocaleLowerCase();
    const category = String(row.__category ?? "").trim().toLocaleLowerCase();
    const variation = String(row.__variation ?? "").trim().toLocaleLowerCase();
    const key = name ? [name, category, variation].join("\u001f") : "";
    const duplicate = Boolean(key && seen.has(key));
    if (key && !duplicate) seen.add(key);
    const formulaCells = Object.entries(row)
      .filter(([field]) => !field.startsWith("__"))
      .filter(([, cell]) => isFormulaLikeCell(cell)).length;
    return { ...row, __duplicate: duplicate, __formulaCells: formulaCells };
  });
}
