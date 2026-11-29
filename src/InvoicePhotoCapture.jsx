import React, { useMemo, useState } from "react";
import { Camera, ScanText, CheckCircle2, AlertTriangle } from "lucide-react";

const OCR_SCRIPT = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
const norm = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function toIsoDate(value) {
  const m = String(value || "").match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  if (!m) return "";
  const year = m[3].length === 2 ? "20" + m[3] : m[3];
  return year + "-" + m[2].padStart(2,"0") + "-" + m[1].padStart(2,"0");
}
function parseInvoiceText(text, vendors, items) {
  const rows = String(text || "").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const all = rows.join("\n");
  const vendor = vendors.find(v => norm(all).includes(norm(v.vendor_name)) || (v.gstin && all.toUpperCase().includes(v.gstin.toUpperCase())));
  const invoiceMatch = all.match(/(?:invoice|bill)\s*(?:no\.?|number|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/-]{2,})/i);
  const dateMatch = all.match(/(?:invoice\s*date|bill\s*date|date)\s*[:\-]?\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i) || all.match(/\b(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\b/);
  const totalMatch = all.match(/(?:grand\s*total|invoice\s*total|net\s*amount|amount\s*payable|total\s*amount|bill\s*total)\s*[:₹ ]*([\d,]+(?:\.\d{1,2})?)/i);
  const invoiceTotal = totalMatch ? Number(totalMatch[1].replace(/,/g,"")) : null;
  const matchedLines = [];
  for (const row of rows) {
    const clean = norm(row);
    if (!clean || /subtotal|grand total|invoice total|taxable|cgst|sgst|igst|round off|amount payable|hsn|description|quantity|qty\s+rate/i.test(row)) continue;
    const nums = [...row.matchAll(/\d+(?:,\d{3})*(?:\.\d{1,4})?/g)].map(m=>Number(m[0].replace(/,/g,""))).filter(Number.isFinite);
    if (nums.length < 2) continue;
    let best = null, bestScore = 0;
    for (const item of items) {
      const name = norm(item.item_name);
      if (!name) continue;
      const words = name.split(" ").filter(w=>w.length>2);
      const score = words.length ? words.filter(w=>clean.includes(w)).length / words.length : 0;
      if (clean.includes(name)) { best=item; bestScore=1; break; }
      if (score > bestScore) { best=item; bestScore=score; }
    }
    if (!best || bestScore < 0.45) continue;
    const qty = nums.length >= 3 ? nums[nums.length-3] : nums[nums.length-2];
    const amount = nums[nums.length-1];
    const rate = nums.length >= 3 ? nums[nums.length-2] : (qty > 0 ? amount / qty : 0);
    if (!(qty > 0) || !(rate >= 0)) continue;
    const gstMatch = row.match(/(0|0\.1|0\.25|3|5|12|18|28)\s*%/);
    matchedLines.push({ item_id:best.id, item_name:best.item_name, unit:best.unit, quantity:qty, unit_rate:Number(rate.toFixed(4)), line_amount:amount, gst_rate:gstMatch?Number(gstMatch[1]):0, confidence:bestScore });
  }
  return { vendor_id:vendor?.id || "", vendor_name:vendor?.vendor_name || "", invoice_number:invoiceMatch?.[1] || "", invoice_date:toIsoDate(dateMatch?.[1]), invoice_total:Number.isFinite(invoiceTotal)?invoiceTotal:"", lines:matchedLines, raw_text:all };
}
async function loadTesseract() {
  if (window.Tesseract) return window.Tesseract;
  await new Promise((resolve,reject)=>{
    const existing=document.querySelector('script[data-invoice-ocr="true"]');
    if(existing){existing.addEventListener("load",resolve,{once:true});existing.addEventListener("error",reject,{once:true});return;}
    const script=document.createElement("script");script.src=OCR_SCRIPT;script.async=true;script.dataset.invoiceOcr="true";
    script.onload=resolve;script.onerror=()=>reject(new Error("OCR library could not load. Check internet connection and retry."));
    document.head.appendChild(script);
  });
  if(!window.Tesseract) throw new Error("OCR engine did not initialize.");
  return window.Tesseract;
}

export default function InvoicePhotoCapture({ vendors=[], items=[], onApply }) {
  const [file,setFile]=useState(null);
  const [preview,setPreview]=useState("");
  const [progress,setProgress]=useState("");
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState(null);
  const [error,setError]=useState("");
  const matchedCount=useMemo(()=>result?.lines?.length||0,[result]);
  const reviewTotal=useMemo(()=>result?.lines?.reduce((sum,line)=>sum+(Number(line.quantity)||0)*(Number(line.unit_rate)||0)*(1+(Number(line.gst_rate)||0)/100),0)||0,[result]);
  const canApply=!!result && !!result.vendor_id && !!result.invoice_number.trim() && Number(result.invoice_total)>0 && result.lines.length>0 && result.lines.every(line=>line.item_id && Number(line.quantity)>0 && Number(line.unit_rate)>=0 && Number(line.gst_rate)>=0);
  function updateResult(key,value){setResult(current=>({...current,[key]:value}));}
  function updateLine(index,key,value){setResult(current=>({...current,lines:current.lines.map((line,i)=>i===index?{...line,[key]:value}:line)}));}
  function chooseLineItem(index,itemId){const item=items.find(x=>x.id===itemId);if(!item)return;setResult(current=>({...current,lines:current.lines.map((line,i)=>i===index?{...line,item_id:item.id,item_name:item.item_name,unit:item.unit}:line)}));}
  function addLine(){const item=items[0];if(!item)return;setResult(current=>({...current,lines:[...current.lines,{item_id:item.id,item_name:item.item_name,unit:item.unit,quantity:1,unit_rate:0,gst_rate:0,confidence:1}]}));}
  function chooseFile(next){
    setFile(next||null);setResult(null);setError("");
    if(preview) URL.revokeObjectURL(preview);
    setPreview(next?URL.createObjectURL(next):"");
  }
  async function scan(){
    if(!file)return;
    setBusy(true);setError("");setProgress("Loading on-device OCR engine…");
    try{
      const Tesseract=await loadTesseract();
      const {data}=await Tesseract.recognize(file,"eng",{logger:m=>{if(m.status==="recognizing text")setProgress("Reading invoice… "+Math.round((m.progress||0)*100)+"%");}});
      const parsed=parseInvoiceText(data.text||"",vendors,items);
      setResult(parsed);setProgress("Scan complete. Review every extracted value before saving.");
    }catch(e){setError(e.message||"Could not read this image.");setProgress("");}
    finally{setBusy(false);}
  }
  return <section style={{border:"1px solid #D7B98A",background:"#FFFCF7",borderRadius:8,padding:13,display:"grid",gap:9}}>
    <div style={{display:"flex",alignItems:"center",gap:8,color:"#262220",fontWeight:700}}><Camera size={17}/> Invoice Photo → Auto Data Entry</div>
    <p style={{margin:0,fontSize:11,color:"#5C554E",lineHeight:1.5}}>Take a clear photo of the supplier invoice. OCR runs in this browser; the image is not uploaded to our database. English text works best.</p>
    <input type="file" accept="image/*" capture="environment" onChange={e=>chooseFile(e.target.files?.[0])} style={{fontSize:12,color:"#5C554E"}}/>
    {preview&&<img src={preview} alt="Selected supplier invoice" style={{maxHeight:220,maxWidth:"100%",objectFit:"contain",borderRadius:6,border:"1px solid #DDD3C4"}}/>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <button type="button" disabled={!file||busy} onClick={scan} style={{border:0,borderRadius:6,padding:"8px 12px",background:"#9C3B2E",color:"#fff",fontWeight:650,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:6}}><ScanText size={14}/>{busy?"Scanning…":"Scan invoice"}</button>
      {file&&<button type="button" onClick={()=>chooseFile(null)} style={{border:0,borderRadius:6,padding:"8px 12px",background:"#F1EAE0",color:"#262220"}}>Clear photo</button>}
    </div>
    {progress&&<div role="status" style={{fontSize:11,color:"#5C554E"}}>{progress}</div>}
    {error&&<div role="alert" style={{fontSize:11,color:"#9C3B2E"}}>{error}</div>}
    {result&&<div style={{borderTop:"1px solid #EEE6DA",paddingTop:10,display:"grid",gap:8}}>
      <div style={{display:"flex",alignItems:"center",gap:6,fontSize:12,color:"#426342",fontWeight:700}}><CheckCircle2 size={15}/> OCR extracted data – verify before applying</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:7,fontSize:11,color:"#5C554E"}}>
        <div>Supplier match<br/><b>{result.vendor_name||"Not matched – select manually"}</b></div>
        <div>Invoice no.<br/><b>{result.invoice_number||"Not detected"}</b></div>
        <div>Invoice date<br/><b>{result.invoice_date||"Not detected"}</b></div>
        <div>Invoice total<br/><b>{result.invoice_total!==""?"₹"+Number(result.invoice_total).toFixed(2):"Not detected"}</b></div>
      </div>
      <div style={{fontSize:11,color:"#5C554E"}}>{matchedCount} inventory line(s) matched automatically. GST defaults to 0% where OCR did not detect a rate; check each line in the GRN form.</div>
      {result.lines.map((l,i)=><div key={i} style={{fontSize:11,padding:"6px 8px",background:"#F1EAE0",borderRadius:5,color:"#262220"}}>{l.item_name} · Qty {l.quantity} {l.unit} · Est. rate ₹{l.unit_rate.toFixed(2)} · GST {l.gst_rate}%</div>)}
      {!matchedCount&&<div style={{fontSize:11,color:"#9C3B2E",display:"flex",gap:5,alignItems:"center"}}><AlertTriangle size={13}/> No item rows matched. Use the OCR text below and add lines manually.</div>}
      <details><summary style={{fontSize:11,cursor:"pointer",color:"#5C554E"}}>Review raw OCR text</summary><textarea readOnly value={result.raw_text} rows={7} style={{width:"100%",marginTop:6,padding:8,border:"1px solid #DDD3C4",borderRadius:5,fontSize:11}}/></details>
      <button type="button" disabled={!canApply} onClick={()=>onApply(result)} style={{border:0,borderRadius:6,padding:"9px 12px",background:"#5C7A5C",color:"#fff",fontWeight:700,cursor:"pointer"}}>Apply detected data to GRN form</button>
    </div>}
  </section>;
}
