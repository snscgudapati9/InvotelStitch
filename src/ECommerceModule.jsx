import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient.js";
import StaffAccessManagement from "./StaffAccessManagement.jsx";
import StoreManagerIndentReview from "./StoreManagerIndentReview.jsx";
import StockIssueCollection from "./StockIssueCollection.jsx";
import GoodsReceiptModule from "./GoodsReceiptModule.jsx";
import PurchaseOrderModule from "./PurchaseOrderModule.jsx";
import { Search, ShoppingCart, PackageSearch, Plus, Minus, RefreshCw, ShieldCheck, LogOut } from "lucide-react";

const OWNER_EMAIL = "saichandgudapati@gmail.com";
const field = { width: "100%", padding: "10px 12px", border: "1px solid #DDD3C4", borderRadius: 6, background: "#FFFCF7", color: "#262220", fontSize: 14 };
const button = { border: 0, borderRadius: 6, padding: "9px 12px", cursor: "pointer", fontWeight: 600 };

export default function ECommerceModule() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("All Departments");
  const [category, setCategory] = useState("All Categories");
  const [cart, setCart] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const [departmentId, setDepartmentId] = useState(null);
  const [departmentUser, setDepartmentUser] = useState(false);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setMessage(error.message);
      setSession(data?.session || null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let alive = true;
    async function loadCatalogue() {
      if (!session) { setLoading(false); return; }
      setLoading(true);
      setMessage("");
      const signedEmail = (session.user?.email || "").toLowerCase();
      let allowed = signedEmail === OWNER_EMAIL;
      let isDepartmentUser = false;
      if (!allowed) {
        const { data: roleRow, error: roleError } = await supabase.from("app_user_roles")
          .select("app_role,department_id,is_active").eq("user_email", signedEmail).eq("is_active", true).maybeSingle();
        if (roleError) {
          if (alive) setMessage("Role verification failed: " + roleError.message);
          setLoading(false);
          return;
        }
        allowed = roleRow?.app_role === "STORE_MANAGER" || roleRow?.app_role === "DEPARTMENT_USER";
        isDepartmentUser = roleRow?.app_role === "DEPARTMENT_USER";
        if (isDepartmentUser) setDepartmentId(roleRow?.department_id || null);
      }
      if (!allowed) {
        if (alive) setMessage("Catalogue access is currently limited to Owner and Store Manager accounts. Department staff access requires secured indent permissions.");
        setItems([]);
        setLoading(false);
        return;
      }
      const result = isDepartmentUser
        ? await supabase.rpc("get_department_catalogue")
        : await supabase.from("items").select("id,item_code,item_name,department,category,unit,reorder_level,active_status").eq("active_status", "ACTIVE").order("department").order("item_name");
      if (!alive) return;
      if (result.error) setMessage("Catalogue load failed: " + result.error.message);
      else setItems(result.data || []);
      if (isDepartmentUser && !departmentId) {
        const dept = await supabase.rpc("get_my_department_id");
        if (dept.error || !dept.data) setMessage("Your account has no active department assignment. Ask the Owner to assign one.");
        else setDepartmentId(dept.data);
      }
      setDepartmentUser(isDepartmentUser);
      setLoading(false);
    }
    loadCatalogue();
    return () => { alive = false; };
  }, [session]);

  async function sendSignInLink(event) {
    event.preventDefault();
    setRefreshing(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    });
    setMessage(error ? error.message : "Secure sign-in link sent. Open it on this device, then return to the catalogue.");
    setRefreshing(false);
  }

  async function refresh() {
    if (!session) return;
    setRefreshing(true);
    const { data, error } = departmentUser
      ? await supabase.rpc("get_department_catalogue")
      : await supabase.from("items").select("id,item_code,item_name,department,category,unit,reorder_level,active_status").eq("active_status", "ACTIVE").order("department").order("item_name");
    if (error) setMessage("Refresh failed: " + error.message);
    else { setItems(data || []); setMessage("Catalogue refreshed from the shared inventory master."); }
    setRefreshing(false);
  }

  const departments = useMemo(() => ["All Departments", ...new Set(items.map(x => x.department).filter(Boolean))], [items]);
  const categories = useMemo(() => ["All Categories", ...new Set(items.map(x => x.category).filter(Boolean))], [items]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(x =>
      (!q || [x.item_name, x.item_code, x.department, x.category].some(v => (v || "").toLowerCase().includes(q))) &&
      (department === "All Departments" || x.department === department) &&
      (category === "All Categories" || x.category === category)
    );
  }, [items, search, department, category]);
  const cartRows = useMemo(() => items.filter(x => cart[x.id] > 0).map(x => ({ ...x, quantity: cart[x.id] })), [items, cart]);
  const cartCount = cartRows.reduce((sum, x) => sum + x.quantity, 0);

  function changeQty(id, delta) {
    setCart(current => {
      const next = { ...current };
      const value = Math.max(0, (Number(next[id]) || 0) + delta);
      if (value) next[id] = value; else delete next[id];
      return next;
    });
  }

  async function submitIndent() {
    if (!departmentUser || !departmentId || cartRows.length === 0) return;
    setSubmitting(true);
    setMessage("");
    const { data, error } = await supabase.rpc("submit_department_indent", {
      p_department_id: departmentId,
      p_lines: cartRows.map(row => ({ item_id: row.id, quantity: row.quantity })),
      p_notes: notes.trim() || null
    });
    if (error) setMessage("Indent submission failed: " + error.message);
    else {
      const result = Array.isArray(data) ? data[0] : data;
      setCart({});
      setNotes("");
      setMessage("Indent " + (result?.indent_number || "submitted") + " sent to the Store Manager for review.");
    }
    setSubmitting(false);
  }

  if (!session) return (
    <section style={{ maxWidth: 520, background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 9, padding: 22 }}>
      <div style={{ color: "#9C3B2E", fontSize: 12, letterSpacing: 2, fontWeight: 700 }}>INVOTELSTITCH · SECURE CATALOGUE</div>
      <h2 style={{ color: "#262220", fontSize: 23, margin: "9px 0" }}>Restaurant E-Commerce</h2>
      <p style={{ color: "#5C554E", fontSize: 14, lineHeight: 1.6 }}>Sign in with an approved InvotelStitch account to browse the live inventory catalogue. Purchase costs are not displayed.</p>
      <form onSubmit={sendSignInLink} style={{ display: "grid", gap: 10 }}>
        <label style={{ color: "#5C554E", fontSize: 13 }}>Work email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} style={{ ...field, marginTop: 5 }} placeholder="name@company.com" /></label>
        <button disabled={refreshing} style={{ ...button, background: "#9C3B2E", color: "#fff" }}>{refreshing ? "Sending…" : "Send secure sign-in link"}</button>
      </form>
      {message && <p role="status" style={{ color: "#5C554E", fontSize: 13, marginTop: 12 }}>{message}</p>}
    </section>
  );

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section style={{ background: "#2B2622", color: "#FAF6EF", borderRadius: 10, padding: "20px 22px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "#D7B98A", fontSize: 11, letterSpacing: 2, fontWeight: 700 }}>TANAH KITCHEN & BAR · INTERNAL STORE</div>
          <h2 style={{ fontSize: 25, margin: "5px 0", fontWeight: 700 }}>Restaurant Supply Store</h2>
          <div style={{ color: "#D8D0C4", fontSize: 13 }}>Browse the shared item catalogue and prepare a department request basket.</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#3A342E", borderRadius: 20, padding: "7px 11px", fontSize: 12 }}><ShieldCheck size={14}/> Secure access</span>
          <button onClick={() => supabase.auth.signOut()} title="Sign out" style={{ ...button, background: "#FAF6EF", color: "#262220", display: "inline-flex", gap: 6, alignItems: "center" }}><LogOut size={14}/> Sign out</button>
        </div>
      </section>
      {message && <div role="status" style={{ background: "#F1EAE0", borderRadius: 6, padding: 11, color: "#5C554E", fontSize: 13 }}>{message}</div>}
      {(session.user?.email || "").toLowerCase() === OWNER_EMAIL && <StaffAccessManagement />}
      {(session.user?.email || "").toLowerCase() === OWNER_EMAIL && <PurchaseOrderModule />}
      {(session.user?.email || "").toLowerCase() === OWNER_EMAIL && <GoodsReceiptModule />}
      <StoreManagerIndentReview />
      <StockIssueCollection />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10 }}>
        {[["ACTIVE PRODUCTS", items.length], ["CATEGORIES", categories.length - 1], ["DEPARTMENTS", departments.length - 1], ["REQUEST BASKET", cartCount]].map(([label,value]) => (
          <div key={label} style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 8, padding: 14 }}>
            <div style={{ color: "#81766A", fontSize: 10, letterSpacing: 1, fontWeight: 700 }}>{label}</div>
            <div style={{ color: "#262220", fontSize: 24, fontWeight: 700, marginTop: 4 }}>{value}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 300px", gap: 14, alignItems: "start" }}>
        <section style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ position: "relative", flex: "1 1 220px" }}><Search size={16} style={{ position: "absolute", left: 10, top: 12, color: "#81766A" }}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search item, code, category…" style={{ ...field, paddingLeft: 34 }}/></div>
            <select value={department} onChange={e => setDepartment(e.target.value)} style={{ ...field, width: "auto", minWidth: 145 }}>{departments.map(x => <option key={x}>{x}</option>)}</select>
            <select value={category} onChange={e => setCategory(e.target.value)} style={{ ...field, width: "auto", minWidth: 145 }}>{categories.map(x => <option key={x}>{x}</option>)}</select>
            <button onClick={refresh} disabled={refreshing} style={{ ...button, background: "#5C7A5C", color: "#fff", display: "inline-flex", gap: 6, alignItems: "center" }}><RefreshCw size={14}/>{refreshing ? "Loading" : "Refresh"}</button>
          </div>
          <div style={{ color: "#81766A", fontSize: 12, marginBottom: 9 }}>{loading ? "Loading live catalogue…" : "Showing " + filtered.length + " of " + items.length + " active inventory items"}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(205px,1fr))", gap: 10 }}>
            {filtered.map(item => (
              <article key={item.id} style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 8, padding: 13, display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ background: "#F1EAE0", color: "#7A2E24", borderRadius: 4, padding: "3px 6px", fontSize: 10, fontWeight: 700 }}>{item.department || "General"}</span>
                  <span style={{ color: "#81766A", fontSize: 10 }}>{item.item_code || "No item code"}</span>
                </div>
                <div style={{ minHeight: 42, color: "#262220", fontWeight: 700, fontSize: 15, lineHeight: 1.35 }}>{item.item_name}</div>
                <div style={{ color: "#81766A", fontSize: 12 }}>{item.category || "Uncategorised"} · Unit: {item.unit || "—"}</div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 2 }}>
                  <span style={{ color: "#5C7A5C", fontSize: 11, fontWeight: 600 }}>{Number(item.reorder_level || 0) > 0 ? "Reorder at " + item.reorder_level + " " + (item.unit || "") : "Active item"}</span>
                  <button onClick={() => changeQty(item.id, 1)} style={{ ...button, background: "#9C3B2E", color: "#fff", display: "inline-flex", gap: 5, alignItems: "center", padding: "7px 9px" }}><Plus size={13}/> Add</button>
                </div>
                {cart[item.id] > 0 && <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#262220", fontSize: 13 }}><button onClick={() => changeQty(item.id,-1)} style={{ ...button, padding: 4, background: "#F1EAE0" }}><Minus size={13}/></button><b>{cart[item.id]} {item.unit || "units"}</b><button onClick={() => changeQty(item.id,1)} style={{ ...button, padding: 4, background: "#F1EAE0" }}><Plus size={13}/></button></div>}
              </article>
            ))}
            {!loading && filtered.length === 0 && <div style={{ gridColumn: "1/-1", background: "#FFFCF7", border: "1px dashed #DDD3C4", borderRadius: 8, padding: 28, textAlign: "center", color: "#81766A" }}><PackageSearch size={25} style={{ margin: "0 auto 8px" }}/>No matching active products.</div>}
          </div>
        </section>
        <aside style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 9, padding: 15, position: "sticky", top: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#262220", fontWeight: 700, fontSize: 16 }}><ShoppingCart size={18}/> Request Basket <span style={{ marginLeft: "auto", background: "#F1EAE0", borderRadius: 20, padding: "2px 8px", fontSize: 12 }}>{cartCount}</span></div>
          <div style={{ color: "#81766A", fontSize: 12, margin: "7px 0 12px" }}>{departmentUser ? "Department request · submits to Store Manager" : "Temporary preview only · no indent submitted"}</div>
          {cartRows.length === 0 ? <div style={{ color: "#81766A", fontSize: 13, padding: "18px 0" }}>Add products to prepare a request basket.</div> : (
            <div style={{ display: "grid", gap: 10 }}>
              {cartRows.map(row => <div key={row.id} style={{ borderBottom: "1px solid #EEE6DA", paddingBottom: 8 }}>
                <div style={{ color: "#262220", fontSize: 13, fontWeight: 600 }}>{row.item_name}</div>
                <div style={{ color: "#81766A", fontSize: 12, marginTop: 3 }}>{row.quantity} × {row.unit || "units"}</div>
                <div style={{ display: "flex", gap: 6, marginTop: 5 }}><button onClick={() => changeQty(row.id,-1)} style={{ ...button, padding: "4px 8px", background: "#F1EAE0" }}>−</button><button onClick={() => changeQty(row.id,1)} style={{ ...button, padding: "4px 8px", background: "#F1EAE0" }}>+</button><button onClick={() => setCart(current => { const next={...current}; delete next[row.id]; return next; })} style={{ ...button, padding: "4px 8px", background: "#F7E9E5", color: "#9C3B2E", marginLeft: "auto" }}>Remove</button></div>
              </div>)}
              {departmentUser && <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Request notes (optional)" style={{ ...field, resize: "vertical" }} />}
              {departmentUser ? <button disabled={submitting || cartRows.length === 0 || !departmentId} onClick={submitIndent} style={{ ...button, background: "#5C7A5C", color: "#fff" }}>{submitting ? "Submitting…" : "Submit department indent"}</button> : <button onClick={() => setCart({})} style={{ ...button, background: "#F1EAE0", color: "#5C554E" }}>Clear basket</button>}
            </div>
          )}
          <div style={{ marginTop: 14, padding: 10, background: "#F1EAE0", borderRadius: 6, color: "#5C554E", fontSize: 12, lineHeight: 1.55 }}>
            <b>Next workflow stage</b><br/>{departmentUser ? "Submitting creates a department indent for Store Manager review. It does not issue stock or change inventory." : "This is a preview basket. Department requests are submitted by assigned department accounts; review and issue remain with the Store Manager."}
          </div>
        </aside>
      </div>
    </div>
  );
}
