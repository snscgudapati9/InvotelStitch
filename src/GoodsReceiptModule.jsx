import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient.js";
import { ClipboardPlus, PackageCheck, RefreshCw, Plus, Trash2, FileText } from "lucide-react";
import InvoicePhotoCapture from "./InvoicePhotoCapture.jsx";

const OWNER_EMAIL = "saichandgudapati@gmail.com";
const input = { width: "100%", padding: "8px 10px", border: "1px solid #DDD3C4", borderRadius: 6, background: "#FFFCF7", color: "#262220", fontSize: 12 };
const btn = { border: 0, borderRadius: 6, padding: "8px 11px", cursor: "pointer", fontWeight: 650, fontSize: 12 };
const today = new Date().toISOString().slice(0,10);
function localDateTimeValue(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0,16);
}
const blankHeader = () => ({ vendor_id: "", purchase_order_id: "", invoice_number: "", invoice_date: today, received_at: localDateTimeValue(), invoice_total: "", due_date: "", payment_reminder_date: "", notes: "" });

export default function GoodsReceiptModule() {
  const [email,setEmail] = useState("");
  const [vendors,setVendors] = useState([]);
  const [items,setItems] = useState([]);
  const [receipts,setReceipts] = useState([]);
  const [purchaseOrders,setPurchaseOrders] = useState([]);
  const [varianceReviews,setVarianceReviews] = useState([]);
  const [varianceReason,setVarianceReason] = useState({});
  const [header,setHeader] = useState(blankHeader());
  const [lines,setLines] = useState([]);
  const [selectedItem,setSelectedItem] = useState("");
  const [message,setMessage] = useState("");
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState("");

  async function load() {
    setLoading(true);
    const {data:auth,error:authError} = await supabase.auth.getUser();
    const signedEmail = (auth?.user?.email || "").toLowerCase();
    setEmail(signedEmail);
    if(authError || signedEmail !== OWNER_EMAIL) { setLoading(false); return; }
    const [v,i,g,po,vr] = await Promise.all([
      supabase.from("vendors").select("id,vendor_code,vendor_name,active_status").eq("active_status","ACTIVE").order("vendor_name"),
      supabase.from("items").select("id,item_code,item_name,unit,active_status,track_expiry").eq("active_status","ACTIVE").order("item_name"),
      supabase.from("goods_receipts").select("id,grn_number,vendor_id,purchase_order_id,received_at,invoice_number,invoice_date,invoice_total,status,due_date,payment_reminder_date,vendors(vendor_name),purchase_orders(po_number),vendor_payments(amount),goods_receipt_lines(id,item_id,base_qty,base_uom,unit_cost_inc_tax,items(item_name))").order("created_at",{ascending:false}).limit(100),
      supabase.from("purchase_orders").select("id,po_number,vendor_id,status,vendors(vendor_name),purchase_order_lines(id,item_id,ordered_qty,received_qty,purchase_uom,unit_price,gst_rate,gst_treatment,items(item_name,unit))").in("status",["APPROVED","PARTIALLY_RECEIVED"]).order("created_at",{ascending:false}),
      supabase.from("supplier_invoice_variance_reviews").select("*").order("created_at",{ascending:false}).limit(200)
    ]);
    const err = v.error || i.error || g.error || po.error || vr.error;
    if(err) setMessage("Goods Receipt data load failed: "+err.message);
    else { setVendors(v.data||[]); setItems(i.data||[]); setReceipts(g.data||[]); setPurchaseOrders(po.data||[]); setVarianceReviews(vr.data||[]); }
    setLoading(false);
  }
  useEffect(()=>{load();},[]);

  const computedTotal = useMemo(()=>lines.reduce((s,l)=>s+Number(l.received_qty||0)*Number(l.unit_cost_inc_tax||0),0),[lines]);
  function setHeaderValue(key,value){setHeader(current=>({...current,[key]:value}));}
  function selectPurchaseOrder(id){
    const po=purchaseOrders.find(x=>x.id===id);
    setHeader(current=>({...current,purchase_order_id:id,vendor_id:po?.vendor_id||""}));
    setLines([]);
    setSelectedItem("");
  }
  function addLine(){
    if(header.purchase_order_id){
      const po=purchaseOrders.find(x=>x.id===header.purchase_order_id);
      const poLine=po?.purchase_order_lines?.find(x=>x.id===selectedItem);
      if(!poLine){setMessage("Select an open PO line first.");return;}
      const item=items.find(x=>x.id===poLine.item_id);
      if(!item){setMessage("PO item is no longer active in inventory.");return;}
      const remaining=Number(poLine.ordered_qty)-Number(poLine.received_qty||0);
      const price=Number(poLine.unit_price||0),rate=Number(poLine.gst_rate||0);
      const ex=poLine.gst_treatment==="INCLUSIVE"?(rate?price/(1+rate/100):price):price;
      const inc=poLine.gst_treatment==="EXCLUSIVE"?price*(1+rate/100):price;
      setLines(current=>[...current,{key:crypto.randomUUID(),purchase_order_line_id:poLine.id,item_id:item.id,item_name:item.item_name,received_qty:String(remaining),purchase_uom:poLine.purchase_uom,base_qty:poLine.purchase_uom===item.unit?String(remaining):"",base_uom:item.unit,unit_cost_ex_tax:ex.toFixed(4),gst_rate:String(rate),gst_treatment:poLine.gst_treatment,unit_cost_inc_tax:inc.toFixed(4),expiry_date:"",batch_number:"",open_qty:remaining}]);
    }else{
      const item=items.find(x=>x.id===selectedItem);
      if(!item){setMessage("Select an inventory item first.");return;}
      setLines(current=>[...current,{key:crypto.randomUUID(),purchase_order_line_id:null,item_id:item.id,item_name:item.item_name,received_qty:"1",purchase_uom:item.unit,base_qty:"1",base_uom:item.unit,unit_cost_ex_tax:"0",gst_rate:"5",gst_treatment:"EXCLUSIVE",unit_cost_inc_tax:"0",expiry_date:"",batch_number:""}]);
    }
    setSelectedItem("");
  }
  function updateLine(key,field,value){
    setLines(current=>current.map(l=>{
      if(l.key!==key)return l;
      if(field==="received_qty"&&l.purchase_order_line_id){
        const oldQty=Number(l.received_qty),factor=oldQty>0?Number(l.base_qty)/oldQty:0;
        return {...l,[field]:value,...(factor>0?{base_qty:String(Number(value)*factor)}:{})};
      }
      return {...l,[field]:value};
    }));
  }
  function removeLine(key){setLines(current=>current.filter(l=>l.key!==key));}
  function applyHeaderTotal(){setHeaderValue("invoice_total",computedTotal.toFixed(2));}

  function applyExtractedInvoice(data){
    setHeader(current=>({...current,purchase_order_id:data.purchase_order_id||"",vendor_id:data.vendor_id||current.vendor_id,invoice_number:data.invoice_number||current.invoice_number,invoice_date:data.invoice_date||current.invoice_date,invoice_total:data.invoice_total!==""?String(data.invoice_total):current.invoice_total,notes:[current.notes,data.vendor_name?"OCR supplier: "+data.vendor_name:"","Imported from invoice photo – verify all values"].filter(Boolean).join("\n")}));
    setLines((data.lines||[]).map(l=>{const treatment=l.gst_treatment||"";const rate=Number(l.unit_rate)||0;const gst=Number(l.gst_rate)||0;const inclusive=treatment==="INCLUSIVE"||treatment==="EXEMPT"||treatment==="NIL";return {key:crypto.randomUUID(),purchase_order_line_id:l.purchase_order_line_id||null,item_id:l.item_id,item_name:l.item_name,received_qty:String(l.quantity),purchase_uom:l.purchase_uom||l.unit,base_qty:l.base_qty===""?"":String(l.base_qty??l.quantity),base_uom:l.base_uom||l.unit,unit_cost_ex_tax:treatment==="INCLUSIVE"?String(rate/(1+gst/100)):String(rate),gst_rate:String(gst),gst_treatment:treatment,unit_cost_inc_tax:String(inclusive?rate:rate*(1+gst/100)),expiry_date:"",batch_number:"",open_qty:l.open_qty};}));
    setMessage("OCR data applied. Verify supplier, invoice details, every quantity, UOM, rate and GST before saving the draft.");
  }

  async function saveDraft(){
    if(header.purchase_order_id){
      const po=purchaseOrders.find(x=>x.id===header.purchase_order_id);
      if(!po||po.vendor_id!==header.vendor_id){setMessage("Linked PO is unavailable or supplier does not match.");return;}
      const linked=lines.filter(l=>l.purchase_order_line_id);
      if(linked.length!==lines.length){setMessage("Every invoice line must be matched to a line on the selected PO. Remove unmatched lines or use a manual GRN.");return;}
      if(new Set(linked.map(l=>l.purchase_order_line_id)).size!==linked.length){setMessage("The same PO line is used more than once. Combine duplicate invoice lines before saving.");return;}
      for(const line of linked){
        const poLine=po.purchase_order_lines.find(x=>x.id===line.purchase_order_line_id);
        const remaining=poLine?Math.max(0,Number(poLine.ordered_qty)-Number(poLine.received_qty||0)):0;
        if(!poLine||Number(line.received_qty)>remaining+0.000001){setMessage("PO quantity exceeded for "+line.item_name+". Remaining: "+remaining+" "+(poLine?.purchase_uom||"units")+".");return;}
      }
    }
    if(lines.some(l=>!["EXCLUSIVE","INCLUSIVE","EXEMPT","NIL"].includes(l.gst_treatment))){setMessage("Confirm the GST treatment for every invoice line before saving.");return;}
    if(!header.vendor_id || !header.invoice_number.trim() || !header.invoice_total || lines.length===0){setMessage("Supplier, invoice number, invoice total and at least one line are required.");return;}
    let payload;
    try {
      payload=lines.map(l=>{
        let ex=Number(l.unit_cost_ex_tax),inc=Number(l.unit_cost_inc_tax);
        if(l.purchase_order_line_id){
          const poLine=purchaseOrders.find(po=>po.id===header.purchase_order_id)?.purchase_order_lines?.find(x=>x.id===l.purchase_order_line_id);
          if(!poLine) throw new Error("Linked PO line is no longer available.");
          const factor=Number(l.base_qty)/Number(l.received_qty);
          if(!Number.isFinite(factor)||factor<=0) throw new Error("Enter a valid base quantity conversion for "+l.item_name);
          // Keep actual supplier invoice rate; database records PO price variance for Owner review.
        }
        const factor=Number(l.base_qty)/Number(l.received_qty);
        if(!Number.isFinite(factor)||factor<=0) throw new Error("Enter a valid base quantity conversion for "+l.item_name);
        // UI rates are per purchase UOM; GRN/FIFO stores cost per base UOM.
        return {purchase_order_line_id:l.purchase_order_line_id||null,item_id:l.item_id,received_qty:Number(l.received_qty),purchase_uom:l.purchase_uom,base_qty:Number(l.base_qty),base_uom:l.base_uom,unit_cost_ex_tax:ex/factor,gst_rate:Number(l.gst_rate),gst_treatment:l.gst_treatment,unit_cost_inc_tax:inc/factor,expiry_date:l.expiry_date||null,batch_number:l.batch_number||null};
      });
    } catch(e) { setMessage(e.message); return; }
    if(payload.some(l=>!Number.isFinite(l.received_qty)||l.received_qty<=0||!Number.isFinite(l.base_qty)||l.base_qty<=0||!Number.isFinite(l.unit_cost_ex_tax)||l.unit_cost_ex_tax<0||!Number.isFinite(l.unit_cost_inc_tax)||l.unit_cost_inc_tax<0)){setMessage("Check quantities and unit costs. Quantities must be positive and costs cannot be negative.");return;}
    setBusy("save");setMessage("");
    const {data,error}=await supabase.rpc("create_goods_receipt",{p_header:{...header,received_at:new Date(header.received_at).toISOString(),invoice_total:Number(header.invoice_total)},p_lines:payload});
    if(error)setMessage("Draft GRN creation failed: "+error.message);
    else {setMessage("Draft GRN created. Stock has not changed. Review it below and post when invoice and received quantities are verified.");setHeader(blankHeader());setLines([]);await load();}
    setBusy("");
  }
  async function postReceipt(receipt){
    if(!window.confirm("Post "+receipt.grn_number+"? This creates FIFO stock batches and PURCHASE_RECEIPT stock movements. This action cannot be undone from this screen."))return;
    setBusy(receipt.id);setMessage("");
    const {data,error}=await supabase.rpc("post_goods_receipt",{p_receipt_id:receipt.id});
    if(error)setMessage("Stock posting failed: "+error.message);
    else {setMessage(receipt.grn_number+" posted. "+(data?.posted_lines||0)+" FIFO batch lines added; stock value ₹"+Number(data?.stock_value||0).toFixed(2)+".");await load();}
    setBusy("");
  }

  if(loading)return <section style={{background:"#FFFCF7",border:"1px solid #DDD3C4",borderRadius:9,padding:16,color:"#5C554E"}}>Loading Goods Receipt…</section>;
  if(email!==OWNER_EMAIL)return null;

  return <section style={{background:"#FFFCF7",border:"1px solid #DDD3C4",borderRadius:9,padding:16,display:"grid",gap:14}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
      <div><div style={{color:"#9C3B2E",fontSize:11,letterSpacing:1.5,fontWeight:700}}>PURCHASING · FIFO INVENTORY</div><h3 style={{color:"#262220",fontSize:19,margin:"5px 0"}}>Goods Receipt & Supplier Invoice</h3><p style={{color:"#5C554E",fontSize:12,margin:0}}>Create a draft GRN first. FIFO stock is added only after you post the verified receipt.</p></div>
      <button onClick={load} style={{...btn,background:"#F1EAE0",color:"#262220",display:"inline-flex",gap:6,alignItems:"center"}}><RefreshCw size={13}/>Refresh</button>
    </div>
    {message&&<div role="status" style={{background:"#F1EAE0",borderRadius:6,padding:10,color:"#5C554E",fontSize:12}}>{message}</div>}
    <InvoicePhotoCapture vendors={vendors} items={items} receipts={receipts} purchaseOrders={purchaseOrders} onApply={applyExtractedInvoice}/>
    <div style={{border:"1px solid #DDD3C4",borderRadius:8,padding:13,display:"grid",gap:10}}>
      <div style={{display:"flex",alignItems:"center",gap:7,color:"#262220",fontWeight:700}}><ClipboardPlus size={16}/> New Goods Receipt Draft</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:9}}>
        <label style={{fontSize:11,color:"#5C554E"}}>Link approved PO (optional)<select value={header.purchase_order_id} onChange={e=>selectPurchaseOrder(e.target.value)} style={{...input,marginTop:4}}><option value="">Manual GRN · no PO</option>{purchaseOrders.map(po=><option key={po.id} value={po.id}>{po.po_number} · {po.vendors?.vendor_name} · {po.status}</option>)}</select></label>
        <label style={{fontSize:11,color:"#5C554E"}}>Supplier<select disabled={!!header.purchase_order_id} value={header.vendor_id} onChange={e=>setHeaderValue("vendor_id",e.target.value)} style={{...input,marginTop:4}}><option value="">Select supplier</option>{vendors.map(v=><option key={v.id} value={v.id}>{v.vendor_name}{v.vendor_code?" · "+v.vendor_code:""}</option>)}</select></label>
        <label style={{fontSize:11,color:"#5C554E"}}>Supplier invoice no.<input value={header.invoice_number} onChange={e=>setHeaderValue("invoice_number",e.target.value)} style={{...input,marginTop:4}} placeholder="Invoice number"/></label>
        <label style={{fontSize:11,color:"#5C554E"}}>Invoice date<input type="date" value={header.invoice_date} onChange={e=>setHeaderValue("invoice_date",e.target.value)} style={{...input,marginTop:4}}/></label>
        <label style={{fontSize:11,color:"#5C554E"}}>Received date<input type="datetime-local" value={header.received_at} onChange={e=>setHeaderValue("received_at",e.target.value)} style={{...input,marginTop:4}}/></label>
        <label style={{fontSize:11,color:"#5C554E"}}>Due date<input type="date" value={header.due_date} onChange={e=>setHeaderValue("due_date",e.target.value)} style={{...input,marginTop:4}}/></label>
        <label style={{fontSize:11,color:"#5C554E"}}>Payment reminder<input type="date" value={header.payment_reminder_date} onChange={e=>setHeaderValue("payment_reminder_date",e.target.value)} style={{...input,marginTop:4}}/></label>
        <label style={{fontSize:11,color:"#5C554E"}}>Invoice total (₹)<input type="number" min="0.01" step="0.01" value={header.invoice_total} onChange={e=>setHeaderValue("invoice_total",e.target.value)} style={{...input,marginTop:4}} placeholder="0.00"/></label>
      </div>
      <label style={{fontSize:11,color:"#5C554E"}}>Notes<textarea value={header.notes} onChange={e=>setHeaderValue("notes",e.target.value)} rows={2} style={{...input,marginTop:4,resize:"vertical"}} placeholder="Delivery condition, invoice notes…"/></label>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        <select value={selectedItem} onChange={e=>setSelectedItem(e.target.value)} style={{...input,flex:"1 1 230px"}}><option value="">{header.purchase_order_id?"Choose open PO line":"Choose inventory item to add"}</option>{header.purchase_order_id?(purchaseOrders.find(po=>po.id===header.purchase_order_id)?.purchase_order_lines||[]).filter(l=>Number(l.ordered_qty)>Number(l.received_qty||0)&&!lines.some(existing=>existing.purchase_order_line_id===l.id)).map(l=><option key={l.id} value={l.id}>{l.items?.item_name||"Item"} · open {Number(l.ordered_qty)-Number(l.received_qty||0)} {l.purchase_uom}</option>):items.map(i=><option key={i.id} value={i.id}>{i.item_name} · {i.unit}</option>)}</select>
        <button onClick={addLine} style={{...btn,background:"#9C3B2E",color:"#fff",display:"inline-flex",gap:5,alignItems:"center"}}><Plus size={13}/>Add line</button>
      </div>
      {lines.map((l,index)=><div key={l.key} style={{border:"1px solid #EEE6DA",borderRadius:7,padding:10,display:"grid",gap:8}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}><b style={{fontSize:12,color:"#262220"}}>{index+1}. {l.item_name}</b><button onClick={()=>removeLine(l.key)} style={{...btn,background:"#F7E9E5",color:"#9C3B2E",padding:6}}><Trash2 size={13}/></button></div>
        {l.purchase_order_line_id&&(()=>{const poLine=purchaseOrders.find(po=>po.id===header.purchase_order_id)?.purchase_order_lines?.find(x=>x.id===l.purchase_order_line_id);return poLine?<div style={{fontSize:10,color:Number(l.received_qty)>Math.max(0,Number(poLine.ordered_qty)-Number(poLine.received_qty||0))+0.000001?"#9C3B2E":"#426342"}}>PO: Ordered {poLine.ordered_qty} · Previously received {poLine.received_qty||0} · Remaining {Math.max(0,Number(poLine.ordered_qty)-Number(poLine.received_qty||0))} · This invoice {l.received_qty}</div>:null;})()}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(105px,1fr))",gap:7}}>
          {[["Received qty","received_qty"],["Purchase UOM","purchase_uom"],["Base qty","base_qty"],["Base UOM","base_uom"],["Unit cost ex GST / purchase UOM (₹)","unit_cost_ex_tax"],["GST %","gst_rate"],["Unit cost incl GST / purchase UOM (₹)","unit_cost_inc_tax"],["Batch no.","batch_number"],["Expiry date","expiry_date"]].map(([label,key])=><label key={key} style={{fontSize:10,color:"#81766A"}}>{label}<input disabled={false} type={key==="expiry_date"?"date":key.includes("qty")||key.includes("cost")||key==="gst_rate"?"number":"text"} min={key.includes("qty")?"0.0001":key.includes("cost")?"0":"0"} max={key==="received_qty"&&l.open_qty?l.open_qty:undefined} step={key.includes("qty")||key.includes("cost")||key==="gst_rate"?"0.0001":undefined} value={l[key]} onChange={e=>updateLine(l.key,key,e.target.value)} style={{...input,marginTop:3,opacity:1}}/></label>)}
          <label style={{fontSize:10,color:"#81766A"}}>GST treatment<select value={l.gst_treatment} onChange={e=>updateLine(l.key,"gst_treatment",e.target.value)} style={{...input,marginTop:3}}>{["EXCLUSIVE","INCLUSIVE","EXEMPT","NIL"].map(x=><option key={x}>{x}</option>)}</select></label>
        </div>
      </div>)}
      {lines.length>0&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",background:"#F1EAE0",padding:10,borderRadius:6}}>
        <div style={{fontSize:12,color:"#5C554E"}}>Calculated invoice total (received qty × purchase-UOM rate): <b>₹{computedTotal.toFixed(2)}</b>{header.purchase_order_id&&<span> · Linked PO quantity is checked again at posting</span>}</div>
        <button onClick={applyHeaderTotal} style={{...btn,background:"#fff",color:"#262220"}}>Use as invoice total</button>
      </div>}
      <div style={{display:"flex",justifyContent:"flex-end"}}><button disabled={busy==="save"||!lines.length} onClick={saveDraft} style={{...btn,background:"#5C7A5C",color:"#fff"}}>{busy==="save"?"Saving…":"Save Goods Receipt Draft"}</button></div>
    </div>
    <div style={{display:"flex",alignItems:"center",gap:7,color:"#262220",fontWeight:700}}><FileText size={16}/> Recent GRNs & Supplier Invoices</div>
    {receipts.map(r=>{
      const paid=(r.vendor_payments||[]).reduce((s,p)=>s+Number(p.amount||0),0);
      const balance=Math.max(0,Number(r.invoice_total||0)-paid);
      return <article key={r.id} style={{border:"1px solid #DDD3C4",borderRadius:8,padding:12,display:"grid",gap:8}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><div><b style={{fontSize:13,color:"#262220"}}>{r.grn_number}</b><div style={{fontSize:11,color:"#81766A",marginTop:3}}>{r.vendors?.vendor_name||"Supplier"} · Invoice {r.invoice_number||"—"} · {r.invoice_date||"—"}</div></div><span style={{fontSize:10,fontWeight:700,padding:"5px 8px",borderRadius:20,background:r.status==="POSTED"?"#E7F0E6":"#F1EAE0",color:r.status==="POSTED"?"#426342":"#5C554E",height:"fit-content"}}>{r.status}</span></div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(105px,1fr))",gap:8,fontSize:11,color:"#81766A"}}>
          <div>Invoice total<br/><b style={{color:"#262220"}}>₹{Number(r.invoice_total||0).toFixed(2)}</b></div>
          <div>Paid<br/><b style={{color:"#262220"}}>₹{paid.toFixed(2)}</b></div>
          <div>Balance<br/><b style={{color:balance>0?"#9C3B2E":"#426342"}}>₹{balance.toFixed(2)}</b></div>
          <div>Due date<br/><b style={{color:"#262220"}}>{r.due_date||"—"}</b></div>
        </div>
        <div style={{fontSize:11,color:"#5C554E"}}>{r.purchase_orders?.po_number&&<b>{r.purchase_orders.po_number} · </b>}{(r.goods_receipt_lines||[]).length} lines · {(r.goods_receipt_lines||[]).map(l=>l.items?.item_name||"Item").join(", ")}</div>
        {varianceReviews.some(x=>x.goods_receipt_id===r.id)&&<div style={{border:"1px solid #D7B98A",borderRadius:6,padding:9,display:"grid",gap:7}}>
          <b style={{fontSize:11,color:"#9C3B2E"}}>PO price variance · Owner review</b>
          {varianceReviews.filter(x=>x.goods_receipt_id===r.id).map(x=><div key={x.id} style={{fontSize:11,color:"#5C554E"}}>{x.item_name_snapshot} · PO ₹{Number(x.po_unit_price_ex_tax).toFixed(4)} vs Invoice ₹{Number(x.invoice_unit_price_ex_tax).toFixed(4)} · Difference {Number(x.variance_percent).toFixed(2)}% · Qty {x.received_qty} · {x.status}</div>)}
          {varianceReviews.some(x=>x.goods_receipt_id===r.id&&x.status==="PENDING")&&<><textarea rows={2} value={varianceReason[r.id]||""} onChange={e=>setVarianceReason(s=>({...s,[r.id]:e.target.value}))} placeholder="Owner reason for accepting this invoice price" style={input}/><button disabled={busy===r.id||!(varianceReason[r.id]||"").trim()} onClick={async()=>{setBusy(r.id);const {error}=await supabase.rpc("approve_supplier_invoice_variance",{p_receipt_id:r.id,p_reason:varianceReason[r.id]});setMessage(error?"Variance approval failed: "+error.message:"Invoice price variance approved by Owner.");if(!error)await load();setBusy("");}} style={{...btn,background:"#9C3B2E",color:"#fff"}}>Approve invoice variance</button></>}
          {varianceReviews.filter(x=>x.goods_receipt_id===r.id).every(x=>x.status==="APPROVED")&&<div style={{fontSize:11,color:"#426342"}}>Approved by {varianceReviews.find(x=>x.goods_receipt_id===r.id)?.approved_by}</div>}
        </div>}
        {r.status==="DRAFT"&&<div style={{display:"flex",justifyContent:"flex-end"}}><button disabled={busy===r.id||varianceReviews.some(x=>x.goods_receipt_id===r.id&&x.status==="PENDING")} onClick={()=>postReceipt(r)} style={{...btn,background:"#5C7A5C",color:"#fff",display:"inline-flex",gap:6,alignItems:"center"}}><PackageCheck size={13}/>{busy===r.id?"Posting…":"Verify & post to FIFO stock"}</button></div>}
      </article>;
    })}
    {!receipts.length&&<div style={{padding:22,textAlign:"center",color:"#81766A",border:"1px dashed #DDD3C4",borderRadius:8,fontSize:12}}>No Goods Receipts recorded yet.</div>}
    <div style={{background:"#F1EAE0",borderRadius:6,padding:10,color:"#5C554E",fontSize:11,lineHeight:1.5}}>Draft save does not change inventory. Posting creates one FIFO stock batch and one PURCHASE_RECEIPT movement per line. Supplier payments remain in the existing Vendor Payments module; this screen only displays paid and outstanding amounts.</div>
  </section>;
}
