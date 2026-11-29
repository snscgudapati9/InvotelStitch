import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient.js";
import { PackageCheck, RefreshCw, KeyRound, ClipboardList } from "lucide-react";

const OWNER_EMAIL = "saichandgudapati@gmail.com";
const field = { width: "100%", padding: "8px 10px", border: "1px solid #DDD3C4", borderRadius: 6, background: "#FFFCF7", color: "#262220", fontSize: 13 };
const button = { border: 0, borderRadius: 6, padding: "8px 11px", cursor: "pointer", fontWeight: 600, fontSize: 12 };

export default function StockIssueCollection() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [rows, setRows] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [pin, setPin] = useState("");
  const [pinByIndent, setPinByIndent] = useState({});
  const [receiver, setReceiver] = useState({});
  const [pinInputs, setPinInputs] = useState({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  async function load() {
    setLoading(true);
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const signedEmail = (authData?.user?.email || "").toLowerCase();
    setEmail(signedEmail);
    if (authError || !signedEmail) {
      setRole("");
      setRows([]);
      setLoading(false);
      return;
    }

    let nextRole = signedEmail === OWNER_EMAIL ? "OWNER" : "";
    if (!nextRole) {
      const { data: roleRow, error } = await supabase.from("app_user_roles")
        .select("app_role,is_active").eq("user_email", signedEmail).eq("is_active", true).maybeSingle();
      if (error) setMessage("Role check failed: " + error.message);
      nextRole = roleRow?.app_role || "";
    }
    setRole(nextRole);

    const allowed = nextRole === "OWNER" || nextRole === "STORE_MANAGER" || nextRole === "DEPARTMENT_USER";
    if (!allowed) {
      setRows([]);
      setLoading(false);
      return;
    }

    let query = supabase.from("indents")
      .select("id,indent_number,indent_date,status,requested_by,departments(department_name),indent_lines(id,item_id,requested_qty,approved_qty,issued_qty,base_uom,items(item_name))")
      .in("status", nextRole === "DEPARTMENT_USER" ? ["READY_FOR_COLLECTION"] : ["ACCEPTED","PICKING","READY_FOR_COLLECTION"])
      .order("created_at", { ascending: false });

    const { data, error } = await query;
    if (error) setMessage("Issue/collection queue failed: " + error.message);
    else setRows(data || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function setQty(indentId, lineId, value) {
    setDrafts(current => ({ ...current, [indentId]: { ...(current[indentId] || {}), [lineId]: value } }));
  }

  async function issue(indent) {
    const quantities = (indent.indent_lines || []).map(line => ({
      line_id: line.id,
      quantity: Number(drafts[indent.id]?.[line.id] ?? line.approved_qty ?? 0)
    }));
    if (quantities.some(x => !Number.isFinite(x.quantity) || x.quantity < 0)) {
      setMessage("Enter valid non-negative issue quantities.");
      return;
    }
    if (!quantities.some(x => x.quantity > 0)) {
      setMessage("At least one issue quantity must be greater than zero.");
      return;
    }
    setBusy(indent.id);
    setMessage("");
    const { data, error } = await supabase.rpc("store_mark_indent_ready", {
      p_indent_id: indent.id,
      p_quantities: quantities
    });
    if (error) setMessage("Stock issue failed: " + error.message);
    else {
      setPin(String(data || ""));
      setPinByIndent(current => ({ ...current, [indent.id]: String(data || "") }));
      setMessage(indent.indent_number + " issued from FIFO. Share the one-time collection PIN with the assigned department receiver.");
      await load();
    }
    setBusy("");
  }

  async function regenerate(indent) {
    setBusy(indent.id);
    setMessage("");
    const { data, error } = await supabase.rpc("store_regenerate_collection_pin", { p_indent_id: indent.id });
    if (error) setMessage("PIN regeneration failed: " + error.message);
    else {
      setPin(String(data || ""));
      setPinByIndent(current => ({ ...current, [indent.id]: String(data || "") }));
      setMessage("New collection PIN generated. Previous PIN is invalid.");
    }
    setBusy("");
  }

  async function collect(indent) {
    const code = (pinInputs[indent.id] || "").trim();
    const name = (receiver[indent.id] || "").trim();
    if (!/^\d{6}$/.test(code) || !name) {
      setMessage("Enter the six-digit PIN and receiver name.");
      return;
    }
    setBusy(indent.id);
    setMessage("");
    const { data, error } = await supabase.rpc("department_collect_indent", {
      p_indent_id: indent.id,
      p_pin: code,
      p_receiver_name: name
    });
    if (error) setMessage("Collection confirmation failed: " + error.message);
    else if (data?.success === false) setMessage(data.message || "PIN verification failed.");
    else {
      setMessage(indent.indent_number + " collection confirmed. Stock was already deducted at Store issue.");
      setPinInputs(current => ({ ...current, [indent.id]: "" }));
      await load();
    }
    setBusy("");
  }

  if (loading) return <section style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 9, padding: 16, color: "#5C554E" }}>Loading stock issue and collection…</section>;
  if (!role || !["OWNER","STORE_MANAGER","DEPARTMENT_USER"].includes(role)) return null;

  return (
    <section style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 9, padding: 16, display: "grid", gap: 13 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "#9C3B2E", fontSize: 11, letterSpacing: 1.6, fontWeight: 700 }}>STOCK HAND-OFF</div>
          <h3 style={{ color: "#262220", fontSize: 19, margin: "5px 0" }}>Stock Issue & Department Collection</h3>
          <p style={{ color: "#5C554E", fontSize: 13, margin: 0 }}>One Store Manager handles every department. FIFO stock is deducted once at issue; department staff only confirm receipt.</p>
        </div>
        <button onClick={load} style={{ ...button, background: "#F1EAE0", color: "#262220", display: "inline-flex", gap: 6, alignItems: "center" }}><RefreshCw size={13}/> Refresh</button>
      </div>
      {message && <div role="status" style={{ background: "#F1EAE0", borderRadius: 6, padding: 10, color: "#5C554E", fontSize: 13 }}>{message}</div>}
      {pin && <div style={{ background: "#FFF2D8", border: "1px solid #E7D5AE", borderRadius: 7, padding: 12 }}>
        <div style={{ color: "#76551C", fontSize: 10, letterSpacing: 1, fontWeight: 700 }}>ONE-TIME COLLECTION PIN · SHARE WITH RECEIVER</div>
        <div style={{ color: "#262220", fontSize: 28, fontWeight: 800, letterSpacing: 5, marginTop: 4 }}>{pin}</div>
        <div style={{ color: "#76551C", fontSize: 11, marginTop: 4 }}>Valid for 30 minutes. This PIN is shown only when generated or regenerated.</div>
      </div>}
      {rows.map(indent => {
        const canIssue = role !== "DEPARTMENT_USER" && ["ACCEPTED","PICKING"].includes(indent.status);
        const canRegenerate = role !== "DEPARTMENT_USER" && indent.status === "READY_FOR_COLLECTION";
        const canCollect = role === "DEPARTMENT_USER" && indent.status === "READY_FOR_COLLECTION";
        return (
          <article key={indent.id} style={{ border: "1px solid #DDD3C4", borderRadius: 8, padding: 13, display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div>
                <div style={{ color: "#262220", fontWeight: 700, fontSize: 15 }}>{indent.indent_number}</div>
                <div style={{ color: "#81766A", fontSize: 12, marginTop: 3 }}>{indent.departments?.department_name || "Department"} · {indent.indent_date} · {indent.status}</div>
                {role !== "DEPARTMENT_USER" && <div style={{ color: "#81766A", fontSize: 11, marginTop: 2 }}>Requested by {indent.requested_by || "—"}</div>}
              </div>
              <span style={{ background: "#F1EAE0", color: "#5C554E", borderRadius: 20, padding: "5px 9px", fontSize: 10, fontWeight: 700, height: "fit-content" }}>{indent.status}</span>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, color: "#262220" }}>
                <thead><tr style={{ textAlign: "left", color: "#81766A", borderBottom: "1px solid #DDD3C4" }}>
                  <th style={{ padding: "7px 5px" }}>ITEM</th><th style={{ padding: "7px 5px" }}>REQUESTED</th><th style={{ padding: "7px 5px" }}>APPROVED</th>
                  {canIssue ? <th style={{ padding: "7px 5px", minWidth: 110 }}>ACTUAL ISSUE</th> : <th style={{ padding: "7px 5px" }}>ISSUED</th>}
                </tr></thead>
                <tbody>{(indent.indent_lines || []).map(line => (
                  <tr key={line.id} style={{ borderBottom: "1px solid #EEE6DA" }}>
                    <td style={{ padding: "8px 5px", fontWeight: 600 }}>{line.items?.item_name || "Item"}</td>
                    <td style={{ padding: "8px 5px", whiteSpace: "nowrap" }}>{line.requested_qty} {line.base_uom}</td>
                    <td style={{ padding: "8px 5px", whiteSpace: "nowrap" }}>{line.approved_qty ?? "—"} {line.base_uom}</td>
                    <td style={{ padding: "6px 5px" }}>{canIssue
                      ? <input type="number" min="0" max={line.approved_qty} step="any" value={drafts[indent.id]?.[line.id] ?? String(line.approved_qty ?? 0)} onChange={e => setQty(indent.id,line.id,e.target.value)} style={field}/>
                      : <b>{line.issued_qty ?? 0} {line.base_uom}</b>}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {canIssue && <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button disabled={busy === indent.id} onClick={() => issue(indent)} style={{ ...button, background: "#5C7A5C", color: "#fff", display: "inline-flex", gap: 6, alignItems: "center" }}><PackageCheck size={14}/>{busy === indent.id ? "Issuing…" : "Issue stock & generate PIN"}</button>
            </div>}
            {canRegenerate && <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button disabled={busy === indent.id} onClick={() => regenerate(indent)} style={{ ...button, background: "#F1EAE0", color: "#262220" }}><KeyRound size={13}/> Regenerate expired/locked PIN</button>
            </div>}
            {canCollect && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 8 }}>
              <input inputMode="numeric" maxLength={6} placeholder="6-digit collection PIN" value={pinInputs[indent.id] || ""} onChange={e => setPinInputs(current => ({ ...current, [indent.id]: e.target.value.replace(/\D/g,"").slice(0,6) }))} style={field}/>
              <input placeholder="Receiver full name" value={receiver[indent.id] || ""} onChange={e => setReceiver(current => ({ ...current, [indent.id]: e.target.value }))} style={field}/>
              <button disabled={busy === indent.id} onClick={() => collect(indent)} style={{ ...button, background: "#5C7A5C", color: "#fff" }}>{busy === indent.id ? "Confirming…" : "Confirm collection"}</button>
            </div>}
          </article>
        );
      })}
      {!rows.length && <div style={{ border: "1px dashed #DDD3C4", borderRadius: 8, padding: 24, textAlign: "center", color: "#81766A", fontSize: 13 }}><ClipboardList size={24} style={{ margin: "0 auto 8px" }}/>No indents waiting in this workflow.</div>}
      <div style={{ background: "#F1EAE0", borderRadius: 6, padding: 10, color: "#5C554E", fontSize: 12, lineHeight: 1.5 }}>
        Stock issue reduces FIFO batches and writes one DEPARTMENT_ISSUE movement. PIN confirmation records receiver and collection time only; it does not change stock again.
      </div>
    </section>
  );
}
