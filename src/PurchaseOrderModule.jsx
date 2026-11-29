import React,{useEffect,useMemo,useState} from "react";
import {supabase} from "./supabaseClient.js";
import {ClipboardList,Plus,Trash2,RefreshCw,Send,CheckCircle2,CalendarDays} from "lucide-react";

const OWNER_EMAIL="saichandgudapati@gmail.com";
const input={width:"100%",padding:"8px 10px",border:"1px solid #DDD3C4",borderRadius:6,background:"#FFFCF7",color:"#262220",fontSize:12};
const btn={border:0,borderRadius:6,padding:"8px 11px",cursor:"pointer",fontWeight:650,fontSize:12};
const today=new Date().toISOString().slice(0,10);
const freshHeader=()=>({vendor_id:"",order_date:today,expected_delivery_date:"",notes:""});

export default function PurchaseOrderModule(){
 const [email,setEmail]=useState("");
 const [vendors,setVendors]=useState([]);
 const [items,setItems]=useState([]);
 const [orders,setOrders]=useState([]);
 const [header,setHeader]=useState(freshHeader());
 const [lines,setLines]=useState([]);
 const [selectedItem,setSelectedItem]=useState("");
 const [message,setMessage]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");

 async function load(){
  setLoading(true);
  const {data:auth}=await supabase.auth.getUser();
  const signed=(auth?.user?.email||"").toLowerCase();setEmail(signed);
  if(signed!==OWNER_EMAIL){setLoading(false);return;}
  const [v,i,o]=await Promise.all([
   supabase.from("vendors").select("id,vendor_code,vendor_name,active_status").eq("active_status","ACTIVE").order("vendor_name"),
   supabase.from("items").select("id,item_code,item_name,unit,active_status").eq("active_status","ACTIVE").order("item_name"),
   supabase.from("purchase_orders").select("id,po_number,vendor_id,order_date,expected_delivery_date,status,subtotal,tax_total,grand_total,notes,approved_by,approved_at,vendors(vendor_name),purchase_order_lines(id,item_id,ordered_qty,received_qty,purchase_uom,unit_price,gst_rate,gst_treatment,line_total,items(item_name,unit))").order("created_at",{ascending:false}).limit(100)
  ]);
  const error=v.error||i.error||o.error;
  if(error)setMessage("Purchase order load failed: "+error.message);
  else{setVendors(v.data||[]);setItems(i.data||[]);setOrders(o.data||[]);}
  setLoading(false);
 }
 useEffect(()=>{load();},[]);
 const total=useMemo(()=>lines.reduce((s,l)=>s+Number(l.ordered_qty||0)*Number(l.unit_price||0)*(l.gst_treatment==="EXCLUSIVE"?1+Number(l.gst_rate||0)/100:1),0),[lines]);
 function updateHeader(k,v){setHeader(s=>({...s,[k]:v}));}
 function addLine(){
  const item=items.find(x=>x.id===selectedItem);
  if(!item){setMessage("Select an inventory item.");return;}
  setLines(s=>[...s,{key:crypto.randomUUID(),item_id:item.id,item_name:item.item_name,purchase_uom:item.unit,ordered_qty:"1",unit_price:"0",gst_rate:"5",gst_treatment:"EXCLUSIVE",notes:""}]);
  setSelectedItem("");
 }
 function updateLine(key,k,v){setLines(s=>s.map(l=>l.key===key?{...l,[k]:v}:l));}
 async function save(){
  if(!header.vendor_id||!lines.length){setMessage("Select supplier and add at least one PO line.");return;}
  const payload=lines.map(l=>({item_id:l.item_id,purchase_uom:l.purchase_uom,ordered_qty:Number(l.ordered_qty),unit_price:Number(l.unit_price),gst_rate:Number(l.gst_rate),gst_treatment:l.gst_treatment,notes:l.notes||null}));
  if(payload.some(l=>!Number.isFinite(l.ordered_qty)||l.ordered_qty<=0||!Number.isFinite(l.unit_price)||l.unit_price<0||!Number.isFinite(l.gst_rate)||l.gst_rate<0||l.gst_rate>100)){setMessage("Check PO quantities, prices and GST rates.");return;}
  setBusy("save");setMessage("");
  const {data,error}=await supabase.rpc("create_purchase_order",{p_header:header,p_lines:payload});
  if(error)setMessage("PO draft creation failed: "+error.message);
  else{setMessage("Draft PO created. Submit it for approval before supplier receiving.");setHeader(freshHeader());setLines([]);await load();}
  setBusy("");
 }
 async function transition(order,action){
  const prompts={SUBMIT:"Submit this purchase order for approval?",APPROVE:"Approve this purchase order? Supplier receiving will become available.",CANCEL:"Cancel this purchase order?"};
  if(!window.confirm(prompts[action]))return;
  setBusy(order.id);setMessage("");
  const {data,error}=await supabase.rpc("transition_purchase_order",{p_order_id:order.id,p_action:action});
  if(error)setMessage("PO action failed: "+error.message);
  else{setMessage(order.po_number+" → "+(data?.status||"updated"));await load();}
  setBusy("");
 }
 if(loading)return <section style={{background:"#FFFCF7",border:"1px solid #DDD3C4",borderRadius:9,padding:16,color:"#5C554E"}}>Loading Purchase Orders…</section>;
 if(email!==OWNER_EMAIL)return null;
 return <section style={{background:"#FFFCF7",border:"1px solid #DDD3C4",borderRadius:9,padding:16,display:"grid",gap:14}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
   <div><div style={{color:"#9C3B2E",fontSize:11,letterSpacing:1.5,fontWeight:700}}>PURCHASING · APPROVAL CONTROL</div><h3 style={{color:"#262220",fontSize:19,margin:"5px 0"}}>Purchase Order Management</h3><p style={{color:"#5C554E",fontSize:12,margin:0}}>Draft → Submit → Approve → Receive through linked Goods Receipt.</p></div>
   <button onClick={load} style={{...btn,background:"#F1EAE0",color:"#262220",display:"inline-flex",gap:6,alignItems:"center"}}><RefreshCw size={13}/>Refresh</button>
  </div>
  {message&&<div role="status" style={{background:"#F1EAE0",borderRadius:6,padding:10,color:"#5C554E",fontSize:12}}>{message}</div>}
  <div style={{border:"1px solid #DDD3C4",borderRadius:8,padding:13,display:"grid",gap:10}}>
   <b style={{fontSize:13,color:"#262220",display:"flex",gap:7,alignItems:"center"}}><ClipboardList size={16}/> Create Purchase Order Draft</b>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:9}}>
    <label style={{fontSize:11,color:"#5C554E"}}>Supplier<select value={header.vendor_id} onChange={e=>updateHeader("vendor_id",e.target.value)} style={{...input,marginTop:4}}><option value="">Select supplier</option>{vendors.map(v=><option key={v.id} value={v.id}>{v.vendor_name}{v.vendor_code?" · "+v.vendor_code:""}</option>)}</select></label>
    <label style={{fontSize:11,color:"#5C554E"}}>Order date<input type="date" value={header.order_date} onChange={e=>updateHeader("order_date",e.target.value)} style={{...input,marginTop:4}}/></label>
    <label style={{fontSize:11,color:"#5C554E"}}>Expected delivery<input type="date" value={header.expected_delivery_date} onChange={e=>updateHeader("expected_delivery_date",e.target.value)} style={{...input,marginTop:4}}/></label>
   </div>
   <label style={{fontSize:11,color:"#5C554E"}}>PO notes<textarea rows={2} value={header.notes} onChange={e=>updateHeader("notes",e.target.value)} style={{...input,marginTop:4,resize:"vertical"}} placeholder="Delivery instructions, commercial terms…"/></label>
   <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
    <select value={selectedItem} onChange={e=>setSelectedItem(e.target.value)} style={{...input,flex:"1 1 240px"}}><option value="">Choose inventory item</option>{items.map(i=><option key={i.id} value={i.id}>{i.item_name} · {i.unit}</option>)}</select>
    <button onClick={addLine} style={{...btn,background:"#9C3B2E",color:"#fff",display:"inline-flex",gap:5,alignItems:"center"}}><Plus size={13}/>Add line</button>
   </div>
   {lines.map((l,n)=><div key={l.key} style={{border:"1px solid #EEE6DA",borderRadius:7,padding:10,display:"grid",gap:8}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><b style={{fontSize:12,color:"#262220"}}>{n+1}. {l.item_name}</b><button onClick={()=>setLines(s=>s.filter(x=>x.key!==l.key))} style={{...btn,background:"#F7E9E5",color:"#9C3B2E",padding:6}}><Trash2 size={13}/></button></div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(105px,1fr))",gap:7}}>
     {[["Ordered qty","ordered_qty"],["Purchase UOM","purchase_uom"],["Unit price ₹","unit_price"],["GST %","gst_rate"]].map(([label,k])=><label key={k} style={{fontSize:10,color:"#81766A"}}>{label}<input value={l[k]} onChange={e=>updateLine(l.key,k,e.target.value)} type={["ordered_qty","unit_price","gst_rate"].includes(k)?"number":"text"} min="0" step="0.0001" style={{...input,marginTop:3}}/></label>)}
     <label style={{fontSize:10,color:"#81766A"}}>GST treatment<select value={l.gst_treatment} onChange={e=>updateLine(l.key,"gst_treatment",e.target.value)} style={{...input,marginTop:3}}>{["EXCLUSIVE","INCLUSIVE","EXEMPT","NIL"].map(x=><option key={x}>{x}</option>)}</select></label>
    </div>
   </div>)}
   {lines.length>0&&<div style={{background:"#F1EAE0",padding:10,borderRadius:6,fontSize:12,color:"#5C554E"}}>Indicative PO total: <b>₹{total.toFixed(2)}</b> · Final totals are calculated and validated by the database.</div>}
   <div style={{display:"flex",justifyContent:"flex-end"}}><button disabled={busy==="save"||!lines.length} onClick={save} style={{...btn,background:"#5C7A5C",color:"#fff"}}>{busy==="save"?"Saving…":"Save PO Draft"}</button></div>
  </div>
  <div style={{fontSize:13,fontWeight:700,color:"#262220"}}>Purchase Orders</div>
  {orders.map(o=><article key={o.id} style={{border:"1px solid #DDD3C4",borderRadius:8,padding:12,display:"grid",gap:8}}>
   <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><div><b style={{fontSize:13,color:"#262220"}}>{o.po_number}</b><div style={{fontSize:11,color:"#81766A",marginTop:3}}>{o.vendors?.vendor_name||"Supplier"} · Order {o.order_date} · Expected {o.expected_delivery_date||"—"}</div></div><span style={{fontSize:10,fontWeight:700,padding:"5px 8px",borderRadius:20,background:["APPROVED","RECEIVED"].includes(o.status)?"#E7F0E6":"#F1EAE0",color:["APPROVED","RECEIVED"].includes(o.status)?"#426342":"#5C554E",height:"fit-content"}}>{o.status}</span></div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:8,fontSize:11,color:"#81766A"}}>
    <div>PO total<br/><b style={{color:"#262220"}}>₹{Number(o.grand_total||0).toFixed(2)}</b></div>
    <div>Tax<br/><b style={{color:"#262220"}}>₹{Number(o.tax_total||0).toFixed(2)}</b></div>
    <div>Lines<br/><b style={{color:"#262220"}}>{(o.purchase_order_lines||[]).length}</b></div>
    <div>Received<br/><b style={{color:"#262220"}}>{(o.purchase_order_lines||[]).reduce((s,l)=>s+Number(l.received_qty||0),0).toFixed(2)}</b></div>
   </div>
   {(o.purchase_order_lines||[]).map(l=><div key={l.id} style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:11,color:"#5C554E",borderTop:"1px solid #EEE6DA",paddingTop:6}}><span>{l.items?.item_name||"Item"} · {l.ordered_qty} {l.purchase_uom}</span><b>{Number(l.received_qty||0)} / {l.ordered_qty} received</b></div>)}
   {o.approved_by&&<div style={{fontSize:10,color:"#81766A"}}>Approved by {o.approved_by} · {o.approved_at?new Date(o.approved_at).toLocaleString():""}</div>}
   <div style={{display:"flex",gap:7,justifyContent:"flex-end",flexWrap:"wrap"}}>
    {o.status==="DRAFT"&&<button disabled={busy===o.id} onClick={()=>transition(o,"SUBMIT")} style={{...btn,background:"#F1EAE0",color:"#262220",display:"inline-flex",gap:5,alignItems:"center"}}><Send size={12}/>Submit for approval</button>}
    {o.status==="SUBMITTED"&&<button disabled={busy===o.id} onClick={()=>transition(o,"APPROVE")} style={{...btn,background:"#5C7A5C",color:"#fff",display:"inline-flex",gap:5,alignItems:"center"}}><CheckCircle2 size={12}/>Approve PO</button>}
    {["DRAFT","SUBMITTED","APPROVED"].includes(o.status)&&<button disabled={busy===o.id} onClick={()=>transition(o,"CANCEL")} style={{...btn,background:"#F7E9E5",color:"#9C3B2E"}}>Cancel</button>}
   </div>
  </article>)}
  {!orders.length&&<div style={{padding:22,textAlign:"center",color:"#81766A",border:"1px dashed #DDD3C4",borderRadius:8,fontSize:12}}>No purchase orders yet.</div>}
  <div style={{background:"#F1EAE0",borderRadius:6,padding:10,color:"#5C554E",fontSize:11,lineHeight:1.5}}>Approval does not create stock. Only a posted linked Goods Receipt increases received quantity and updates FIFO stock. Partial receipts keep the PO open; fully received POs close automatically.</div>
 </section>;
}
