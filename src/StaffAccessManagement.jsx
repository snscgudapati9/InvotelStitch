import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient.js";

const OWNER_EMAIL = "saichandgudapati@gmail.com";
const field = { width: "100%", padding: "10px 12px", border: "1px solid #DDD3C4", borderRadius: 6, background: "#FFFCF7", color: "#262220", fontSize: 14 };
const button = { border: 0, borderRadius: 6, padding: "9px 12px", cursor: "pointer", fontWeight: 600 };

export default function StaffAccessManagement() {
  const [isOwner, setIsOwner] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [staff, setStaff] = useState([]);
  const [email, setEmail] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true);
    const { data: authData } = await supabase.auth.getUser();
    const owner = (authData?.user?.email || "").toLowerCase() === OWNER_EMAIL;
    setIsOwner(owner);
    if (!owner) {
      setLoading(false);
      return;
    }
    const [deptResult, staffResult] = await Promise.all([
      supabase.from("departments").select("id,department_name").eq("active_status", "ACTIVE").order("department_name"),
      supabase.from("app_user_roles").select("user_email,app_role,department_id,is_active").eq("app_role", "DEPARTMENT_USER").order("user_email")
    ]);
    if (deptResult.error) setMessage("Department list failed: " + deptResult.error.message);
    else {
      setDepartments(deptResult.data || []);
      if (!departmentId && deptResult.data?.length) setDepartmentId(deptResult.data[0].id);
    }
    if (staffResult.error) setMessage("Staff access list failed: " + staffResult.error.message);
    else setStaff(staffResult.data || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const departmentNames = useMemo(() => Object.fromEntries(departments.map(d => [d.id, d.department_name])), [departments]);

  async function saveAccess(event) {
    event.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || !departmentId) {
      setMessage("Enter a valid staff email and select a department.");
      return;
    }
    setSaving(true);
    setMessage("");
    const { data, error } = await supabase.rpc("owner_set_department_user", {
      p_email: normalizedEmail,
      p_department_id: departmentId,
      p_is_active: true
    });
    if (error) setMessage("Could not save staff access: " + error.message);
    else {
      setEmail("");
      const row = Array.isArray(data) ? data[0] : data;
      setMessage((row?.user_email || normalizedEmail) + " assigned as a Department User.");
      await load();
    }
    setSaving(false);
  }

  async function setActive(row, active) {
    setSaving(true);
    setMessage("");
    const { error } = await supabase.rpc("owner_set_department_user", {
      p_email: row.user_email,
      p_department_id: row.department_id,
      p_is_active: active
    });
    if (error) setMessage("Access update failed: " + error.message);
    else {
      setMessage(row.user_email + (active ? " access activated." : " access deactivated."));
      await load();
    }
    setSaving(false);
  }

  if (loading) return <section style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 9, padding: 16, color: "#5C554E" }}>Loading owner staff access…</section>;
  if (!isOwner) return null;

  return (
    <section style={{ background: "#FFFCF7", border: "1px solid #DDD3C4", borderRadius: 9, padding: 16, display: "grid", gap: 14 }}>
      <div>
        <div style={{ color: "#9C3B2E", fontSize: 11, letterSpacing: 1.6, fontWeight: 700 }}>OWNER CONTROL</div>
        <h3 style={{ color: "#262220", fontSize: 19, margin: "5px 0" }}>Department Staff Access</h3>
        <p style={{ color: "#5C554E", fontSize: 13, margin: 0, lineHeight: 1.5 }}>Assign each staff email to one department. Department users can submit indents to the single Store Manager.</p>
      </div>
      <form onSubmit={saveAccess} style={{ display: "grid", gridTemplateColumns: "minmax(180px,1.4fr) minmax(150px,1fr) auto", gap: 9, alignItems: "end" }}>
        <label style={{ color: "#5C554E", fontSize: 12, fontWeight: 600 }}>Staff email
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="staff@company.com" style={{ ...field, marginTop: 5 }} />
        </label>
        <label style={{ color: "#5C554E", fontSize: 12, fontWeight: 600 }}>Department
          <select required value={departmentId} onChange={e => setDepartmentId(e.target.value)} style={{ ...field, marginTop: 5 }}>
            <option value="">Select department</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
          </select>
        </label>
        <button type="submit" disabled={saving || !departments.length} style={{ ...button, background: "#9C3B2E", color: "#fff", minHeight: 39 }}>{saving ? "Saving…" : "Assign access"}</button>
      </form>
      {message && <div role="status" style={{ background: "#F1EAE0", borderRadius: 6, padding: 10, color: "#5C554E", fontSize: 13 }}>{message}</div>}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, color: "#262220" }}>
          <thead><tr style={{ textAlign: "left", color: "#81766A", borderBottom: "1px solid #DDD3C4" }}>
            <th style={{ padding: "8px 6px" }}>STAFF EMAIL</th><th style={{ padding: "8px 6px" }}>DEPARTMENT</th><th style={{ padding: "8px 6px" }}>STATUS</th><th style={{ padding: "8px 6px" }}>ACTION</th>
          </tr></thead>
          <tbody>
            {staff.map(row => <tr key={row.user_email} style={{ borderBottom: "1px solid #EEE6DA" }}>
              <td style={{ padding: "10px 6px" }}>{row.user_email}</td>
              <td style={{ padding: "10px 6px" }}>{departmentNames[row.department_id] || "Unassigned"}</td>
              <td style={{ padding: "10px 6px" }}><span style={{ color: row.is_active ? "#5C7A5C" : "#9C3B2E", fontWeight: 700 }}>{row.is_active ? "ACTIVE" : "INACTIVE"}</span></td>
              <td style={{ padding: "10px 6px" }}><button disabled={saving || !row.department_id} onClick={() => setActive(row, !row.is_active)} style={{ ...button, padding: "6px 9px", background: row.is_active ? "#F7E9E5" : "#E8F0E7", color: row.is_active ? "#9C3B2E" : "#426442" }}>{row.is_active ? "Deactivate" : "Activate"}</button></td>
            </tr>)}
            {!staff.length && <tr><td colSpan="4" style={{ padding: 14, color: "#81766A" }}>No department staff have been assigned yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={{ background: "#F1EAE0", borderRadius: 6, padding: 10, color: "#5C554E", fontSize: 12, lineHeight: 1.5 }}>
        Access changes affect the role table only. They do not create Auth accounts or send invitation emails. Staff must sign in using an already approved account.
      </div>
    </section>
  );
}
