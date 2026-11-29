import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient.js";
import { CheckCircle2, RefreshCw, XCircle, ClipboardCheck } from "lucide-react";

const OWNER_EMAIL = "saichandgudapati@gmail.com";
const field = { width: "100%", padding: "7px 9px", border: "1px solid #DDD3C4", borderRadius: 5, background: "#FFFCF7", color: "#262220", fontSize: 13 };
const button = { border: 0, borderRadius: 6, padding: "8px 11px", cursor: "pointer", fontWeight: 600, fontSize: 12 };

export default function StoreManagerIndentReview() {
  const [authorized, setAuthorized] = useState(false);
  const [indents, setIndents] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [message, setMessage] = useState("");

  async function load() {
    setRefreshing(true);
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const userEmail = (authData?.user?.email || "").toLowerCase();
    if (authError || !userEmail) {
      setAuthorized(false);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    let allowed = userEmail === OWNER_EMAIL;
    if (!allowed) {
      const { data: role, error: roleError } = await supabase.from("app_user_roles")
        .select("app_role,is_active").eq("user_email", userEmail).eq("is_active", true).maybeSingle();
      allowed = !roleError && role?.app_role === "STORE_MANAGER";
    }
    setAuthorized(allowed);
    if (!allowed) {
      setIndents([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const { data, error } = await supabase.from("indents")
      .select("id,indent_number,indent_date,status,requested_by,notes,created_at,departments(department_name),indent_lines(id,item_id,requested_qty,approved_qty,base_uom,items(item_name))")
      .eq("status", "SUBMITTED")
      .order("created_at", { ascending: false });
    if (error) setMessage("Indent queue failed to load: " + error.message);
    else {
      const rows = data || [];
      setIndents(rows);
      setDrafts(Object.fromEntries(rows.map(indent => [indent.id, Object.fromEntries((indent.indent_lines || []).map(line => [line.id, String(line.requested_qty)]))])));
      setMessage("");
    }
    setLoading(false);
    setRefreshing(false);
  }

  useEffect(() => { load(); }, []);

  const totalLines = useMemo(() => indents.reduce((sum, x) => sum + (x.indent_lines?.length || 0), 0), [indents]);

  function setApprovedQty(indentId, lineId, value) {
    setDrafts(current => ({ ...current, [indentId]: { ...(current[indentId] || {}), [lineId]: value } }));
  }

  async function review(indent, decision) {
    if (savingId) return;
    const lines = (indent.indent_lines || []).map(line => ({
      line_id: line.id,
      approved_qty: decision === "REJECTED" ? 0 : Number(drafts[indent.id]?.[line.id])
    }));
    if (decision === "ACCEPTED" && lines.some(x => !Number.isFinite(x.approved_qty) || x.approved_qty < 0 || x.approved_qty > Number((indent.indent_lines || []).find(l => l.id === x.line_id)?.requested_qty))) {
      setMessage("Check each approved quantity. It must be between 0 and the requested quantity.");
      return;
    }
    if (decision === "ACCEPTED" && !lines.some(x => x.approved_qty > 0)) {
      setMessage("At least one line must have an approved quantity greater than zero.");
      return;
    }
    const confirmText = decision === "REJECTED"
      ? "Reject " + indent.indent_number + "? This will set all approved quantities to zero."
      : "Accept " + indent.indent_number + " with the quantities shown?";
    if (!window.confirm(confirmText)) return;

    setSavingId(indent.id);
    setMessage("");
    const { data, error } = await supabase.rpc("review_department_indent", {
      p_indent_id: indent.id,
      p_decision: decision,
      p_lines: lines
    });
    if (error) setMessage("Review failed: " + error.message);
    else {
      const result = Array.isArray(data) ? data[0] : data;
      setMessage((result?.indent_number || indent.indent_number) + " " + decision.toLowerCase() + ". No stock has been issued or deducted.");
      await load();
    }
    setSavingId(null);
  }

  if (loading) return <section style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 9, padding: 16, color: "#5C554E" }}>Loading Store Manager indent queue…</section>;
  if (!authorized) return null;

  return (
    <section style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 9, padding: 16, display: "grid", gap: 13 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div style={{ color: "#9C3B2E", fontSize: 11, letterSpacing: 1.6, fontWeight: 700 }}>STORE MANAGER WORKFLOW</div>
          <h3 style={{ color: "#262220", fontSize: 19, margin: "5px 0" }}>Department Indent Review</h3>
          <p style={{ color: "#5C554E", fontSize: 13, margin: 0 }}>All departments send requests to this single review queue.</p>
        </div>
        <button onClick={load} disabled={refreshing || !!savingId} style={{ ...button, background: "#F1EAE0", color: "#262220", display: "inline-flex", gap: 6, alignItems: "center" }}><RefreshCw size={13}/>{refreshing ? "Refreshing…" : "Refresh queue"}</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
        {[["PENDING INDENTS", indents.length], ["TOTAL REQUEST LINES", totalLines], ["DEPARTMENTS", new Set(indents.map(x => x.departments?.department_name).filter(Boolean)).size]].map(([label, value]) => (
          <div key={label} style={{ background: "#F1EAE0", borderRadius: 7, padding: 11 }}>
            <div style={{ color: "#81766A", fontSize: 9, letterSpacing: 1, fontWeight: 700 }}>{label}</div>
            <div style={{ color: "#262220", fontSize: 22, fontWeight: 700, marginTop: 4 }}>{value}</div>
          </div>
        ))}
      </div>
      {message && <div role="status" style={{ background: "#F1EAE0", borderRadius: 6, padding: 10, color: "#5C554E", fontSize: 13 }}>{message}</div>}
      <div style={{ display: "grid", gap: 11 }}>
        {indents.map(indent => (
          <article key={indent.id} style={{ border: "1px solid #DDD3C4", borderRadius: 8, padding: 13, display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div>
                <div style={{ color: "#262220", fontWeight: 700, fontSize: 15 }}>{indent.indent_number}</div>
                <div style={{ color: "#81766A", fontSize: 12, marginTop: 3 }}>{indent.departments?.department_name || "Department"} · {indent.indent_date} · By {indent.requested_by || "—"}</div>
              </div>
              <span style={{ background: "#FFF2D8", color: "#8A641F", borderRadius: 20, padding: "5px 9px", fontSize: 10, fontWeight: 700, height: "fit-content" }}>SUBMITTED</span>
            </div>
            {indent.notes && <div style={{ color: "#5C554E", fontSize: 12, background: "#FAF6EF", padding: 8, borderRadius: 5 }}>Note: {indent.notes}</div>}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, color: "#262220" }}>
                <thead><tr style={{ textAlign: "left", color: "#81766A", borderBottom: "1px solid #DDD3C4" }}>
                  <th style={{ padding: "7px 5px" }}>ITEM</th><th style={{ padding: "7px 5px" }}>REQUESTED</th><th style={{ padding: "7px 5px", minWidth: 115 }}>APPROVE QTY</th>
                </tr></thead>
                <tbody>
                  {(indent.indent_lines || []).map(line => <tr key={line.id} style={{ borderBottom: "1px solid #EEE6DA" }}>
                    <td style={{ padding: "8px 5px", fontWeight: 600 }}>{line.items?.item_name || "Item"}</td>
                    <td style={{ padding: "8px 5px", whiteSpace: "nowrap" }}>{line.requested_qty} {line.base_uom}</td>
                    <td style={{ padding: "6px 5px" }}><input aria-label={"Approved quantity for " + (line.items?.item_name || "item")} type="number" min="0" max={line.requested_qty} step="any" value={drafts[indent.id]?.[line.id] ?? line.requested_qty} onChange={e => setApprovedQty(indent.id, line.id, e.target.value)} style={field}/></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
              <button disabled={!!savingId} onClick={() => review(indent, "REJECTED")} style={{ ...button, background: "#F7E9E5", color: "#9C3B2E", display: "inline-flex", gap: 5, alignItems: "center" }}><XCircle size={14}/>{savingId === indent.id ? "Saving…" : "Reject indent"}</button>
              <button disabled={!!savingId} onClick={() => review(indent, "ACCEPTED")} style={{ ...button, background: "#5C7A5C", color: "#fff", display: "inline-flex", gap: 5, alignItems: "center" }}><CheckCircle2 size={14}/>{savingId === indent.id ? "Saving…" : "Accept quantities"}</button>
            </div>
          </article>
        ))}
        {!indents.length && <div style={{ border: "1px dashed #DDD3C4", borderRadius: 8, padding: 25, textAlign: "center", color: "#81766A", fontSize: 13 }}><ClipboardCheck size={24} style={{ margin: "0 auto 8px" }}/>No submitted department indents waiting for review.</div>}
      </div>
      <div style={{ background: "#F1EAE0", borderRadius: 6, padding: 10, color: "#5C554E", fontSize: 12, lineHeight: 1.5 }}>
        Approval records the Store Manager decision and approved quantities only. It does not deduct stock, consume FIFO batches, or mark items as issued.
      </div>
    </section>
  );
}
