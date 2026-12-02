import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { analyzePosMenuRows, validateCsvText, validatePosCsvFile, validatePosCsvMatrix } from "./utils/posCsvSafety.js";

const card = { background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 8, padding: 14 };
const small = { color: "#81766A", fontSize: 11 };
const btn = { border: 0, borderRadius: 6, padding: "8px 11px", cursor: "pointer", fontWeight: 650, fontSize: 12 };

function value(row, keys) {
  for (const key of keys) {
    const found = Object.keys(row).find(k => k.trim().toLowerCase() === key.toLowerCase());
    if (found && row[found] !== undefined && row[found] !== null && String(row[found]).trim() !== "") return row[found];
  }
  return "";
}

export default function POSMenuStagingPreview({ currentRole }) {
  const [rows, setRows] = useState([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [query, setQuery] = useState("");

  async function readFile(file) {
    setError("");
    setRows([]);
    setFileName(file?.name || "");
    if (!file) return;
    const fileError = validatePosCsvFile(file);
    if (fileError) {
      setError(fileError);
      return;
    }
    try {
      const csvText = await file.text();
      const textError = validateCsvText(csvText);
      if (textError) {
        setError(textError);
        return;
      }
      const workbook = XLSX.read(csvText, { type: "string", raw: false });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setError("The selected CSV has no readable worksheet.");
        return;
      }
      const sheet = workbook.Sheets[firstSheetName];
      const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
      const matrixError = validatePosCsvMatrix(matrix);
      if (matrixError) {
        setError(matrixError);
        return;
      }
      const parsed = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
      setRows(analyzePosMenuRows(parsed.map((row, index) => ({
        ...row,
        __previewId: index + 1,
        __name: String(value(row, ["menu_display_name", "display_name", "item_name", "source_item_name", "online_name"]) || ""),
        __category: String(value(row, ["category", "parent_category"]) || "Uncategorised"),
        __price: value(row, ["selling_price", "price", "source_price"]),
        __gst: value(row, ["gst_rate", "gst"]),
        __tax: String(value(row, ["tax_inclusive_status", "tax_inclusive", "tax_type"]) || "NOT CONFIRMED"),
        __status: String(value(row, ["price_status", "validation_status", "import_action"]) || "REVIEW"),
        __active: String(value(row, ["is_active"]) || "false").toLowerCase() === "true",
        __sourceRow: value(row, ["source_row_number", "source_row", "row_number"]),
        __variation: value(row, ["variation", "variation_name", "variant"])
      }))));
    } catch (e) {
      setError("Could not read this CSV: " + (e?.message || "unknown error"));
    }
  }

  const counts = useMemo(() => {
    const result = { total: rows.length, active: 0, gstMissing: 0, taxUnconfirmed: 0, openPrice: 0, blocked: 0, variations: 0, duplicateRows: 0, formulaLikeCells: 0 };
    rows.forEach(r => {
      if (r.__active) result.active++;
      if (r.__gst === "" || r.__gst == null) result.gstMissing++;
      if (/NOT_SUPPLIED|NOT CONFIRMED|REQUIRES_OWNER/i.test(r.__tax)) result.taxUnconfirmed++;
      if (/OPEN_PRICE/i.test(r.__status)) result.openPrice++;
      if (/BLOCKED|ZERO/i.test(r.__status)) result.blocked++;
      if (r.__variation) result.variations++;
      if (r.__duplicate) result.duplicateRows++;
      result.formulaLikeCells += r.__formulaCells || 0;
    });
    return result;
  }, [rows]);

  const visible = useMemo(() => rows.filter(r => {
    const text = [r.__name, r.__category, r.__status, r.__sourceRow, r.__variation].join(" ").toLowerCase();
    const matchesQuery = !query.trim() || text.includes(query.trim().toLowerCase());
    const matchesFilter = filter === "ALL" ||
      (filter === "GST_MISSING" && !r.__gst) ||
      (filter === "TAX_UNCONFIRMED" && /NOT_SUPPLIED|NOT CONFIRMED|REQUIRES_OWNER/i.test(r.__tax)) ||
      (filter === "OPEN_PRICE" && /OPEN_PRICE/i.test(r.__status)) ||
      (filter === "BLOCKED" && /BLOCKED|ZERO/i.test(r.__status)) ||
      (filter === "ACTIVE" && r.__active) ||
      (filter === "DUPLICATE" && r.__duplicate) ||
      (filter === "FORMULA_LIKE" && r.__formulaCells > 0);
    return matchesQuery && matchesFilter;
  }), [rows, query, filter]);

  if (currentRole !== "Owner") {
    return <section style={card}><h2 style={{ margin: 0, color: "#262220" }}>POS Menu Staging</h2><p style={{ color: "#9C3B2E", fontSize: 13 }}>Owner role required in the current app session. This is a client-side visibility check, not a security boundary.</p></section>;
  }

  return <div style={{ display: "grid", gap: 14 }}>
    <section style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <div><div style={{ color: "#9C3B2E", fontSize: 10, letterSpacing: 1.5, fontWeight: 800 }}>OWNER ONLY · READ-ONLY PREVIEW</div><h2 style={{ margin: "5px 0", color: "#262220", fontSize: 22 }}>POS Menu Staging Review</h2><div style={small}>Local CSV preview only. Current app role selection is client-side; secure Owner authorization must be enforced server-side before any future write workflow. No database import, approval or activation occurs here.</div></div>
      <label style={{ ...btn, background: "#9C3B2E", color: "#fff" }}>Select staging CSV<input type="file" accept=".csv,text/csv" onChange={e => readFile(e.target.files?.[0])} style={{ display: "none" }} /></label>
    </section>
    {error && <div role="alert" style={{ ...card, color: "#9C3B2E" }}>{error}</div>}
    {fileName && <div style={small}>Selected file: <b>{fileName}</b></div>}
    {rows.length > 0 && <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 9 }}>
        {[
          ["ROWS LOADED", counts.total], ["GST MISSING", counts.gstMissing], ["TAX UNCONFIRMED", counts.taxUnconfirmed],
          ["OPEN PRICE", counts.openPrice], ["BLOCKED", counts.blocked], ["ACTIVE FLAGS", counts.active],
          ["DUPLICATE ROWS", counts.duplicateRows], ["FORMULA-LIKE CELLS", counts.formulaLikeCells]
        ].map(([label, count]) => <div key={label} style={card}><div style={small}>{label}</div><div style={{ color: "#262220", fontSize: 23, fontWeight: 750, marginTop: 4 }}>{count}</div></div>)}
      </div>
      <section style={card}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, category, source row…" style={{ flex: "1 1 210px", minWidth: 0, border: "1px solid #DDD3C4", borderRadius: 6, padding: 9 }} />
          <select value={filter} onChange={e => setFilter(e.target.value)} style={{ border: "1px solid #DDD3C4", borderRadius: 6, padding: 9 }}>
            <option value="ALL">All rows</option><option value="GST_MISSING">GST missing</option><option value="TAX_UNCONFIRMED">Tax unconfirmed</option><option value="OPEN_PRICE">Open price</option><option value="BLOCKED">Blocked / zero price</option><option value="ACTIVE">Active flag true</option><option value="DUPLICATE">Duplicate rows</option><option value="FORMULA_LIKE">Formula-like cells</option>
          </select>
        </div>
        <div style={{ ...small, marginBottom: 8 }}>Showing {visible.length} of {rows.length} rows · {counts.variations} rows with variation labels</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 850 }}>
            <thead><tr style={{ textAlign: "left", color: "#81766A", borderBottom: "1px solid #DDD3C4" }}>
              {["Source row", "Menu item", "Variation", "Category", "Price", "GST", "Tax treatment", "Review status", "Active", "Safety flags"].map(h => <th key={h} style={{ padding: "9px 7px", whiteSpace: "nowrap" }}>{h}</th>)}
            </tr></thead>
            <tbody>{visible.slice(0, 250).map(r => <tr key={r.__previewId} style={{ borderBottom: "1px solid #EEE6DA" }}>
              <td style={{ padding: 7 }}>{r.__sourceRow || "—"}</td><td style={{ padding: 7, fontWeight: 650 }}>{r.__name || "Unnamed row"}</td>
              <td style={{ padding: 7 }}>{r.__variation || "—"}</td><td style={{ padding: 7 }}>{r.__category}</td>
              <td style={{ padding: 7 }}>{r.__price === "" ? "—" : r.__price}</td><td style={{ padding: 7 }}>{r.__gst === "" ? "Needs review" : r.__gst + "%"}</td>
              <td style={{ padding: 7 }}>{r.__tax}</td><td style={{ padding: 7 }}>{r.__status}</td><td style={{ padding: 7 }}>{r.__active ? "TRUE" : "FALSE"}</td><td style={{ padding: 7, color: r.__duplicate || r.__formulaCells ? "#9C3B2E" : "#81766A" }}>{[r.__duplicate ? "DUPLICATE" : "", r.__formulaCells ? `FORMULA-LIKE (${r.__formulaCells})` : ""].filter(Boolean).join(" · ") || "—"}</td>
            </tr>)}</tbody>
          </table>
          {visible.length > 250 && <p style={small}>First 250 matching rows shown. Refine search to inspect remaining rows.</p>}
        </div>
      </section>
    </>}
    {rows.length === 0 && !error && <section style={{ ...card, color: "#81766A", fontSize: 13 }}>Select the prepared POS_Menu_Import_Staging.csv file to inspect its rows. This component does not upload the file or write to Supabase.</section>}
  </div>;
}
