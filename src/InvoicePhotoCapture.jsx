import React, { useMemo, useState } from "react";
import { Camera, ScanText, CheckCircle2, AlertTriangle, FileText } from "lucide-react";

const OCR_SCRIPT = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
const PDF_SCRIPT = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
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
function loadScript(src, attribute) {
  return new Promise((resolve,reject)=>{
    const existing=document.querySelector('script['+attribute+'="true"]');
    if(existing){if(existing.dataset.loaded==="true"){resolve();return;}existing.addEventListener("load",resolve,{once:true});existing.addEventListener("error",()=>reject(new Error("Could not load document reader.")),{once:true});return;}
    const script=document.createElement("script");script.src=src;script.async=true;script.setAttribute(attribute,"true");
    script.onload=()=>{script.dataset.loaded="true";resolve();};script.onerror=()=>reject(new Error("Could not load document reader. Check internet connection and retry."));
    document.head.appendChild(script);
  });
}
async function loadTesseract(){await loadScript(OCR_SCRIPT,"data-invoice-ocr");if(!window.Tesseract)throw new Error("OCR engine did not initialize.");return window.Tesseract;}
async function loadPdfJs(){await loadScript(PDF_SCRIPT,"data-invoice-pdf");if(!window.pdfjsLib)throw new Error("PDF reader did not initialize.");window.pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";return window.pdfjsLib;}
function pdfPageText(items){
  const lines=[];
  for(const item of items){const y=Math.round(item.transform?.[5]||0);let line=lines.find(x=>Math.abs(x.y-y)<=2);if(!line){line={y,text:""};lines.push(line);}line.text+=(line.text?" ":"")+item.str;}
  return lines.sort((a,b)=>b.y-a.y).map(x=>x.text).join("\n");
}
async function readPdf(file,setProgress){
  const pdfjs=await loadPdfJs();const pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const Tesseract=await loadTesseract();const pages=[];
  const pageCount=Math.min(pdf.numPages,10);
  for(let pageNo=1;pageNo<=pageCount;pageNo++){
    setProgress("Reading PDF page "+pageNo+" of "+pageCount+"…");
    const page=await pdf.getPage(pageNo);const content=await page.getTextContent();let text=pdfPageText(content.items||[]);
    if(text.replace(/\s/g,"").length<35){
      setProgress("Scanning image on PDF page "+pageNo+" of "+pageCount+"…");
      const viewport=page.getViewport({scale:1.7});const canvas=document.createElement("canvas");const ctx=canvas.getContext("2d");
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvasContext:ctx,viewport}).promise;
      const result=await Tesseract.recognize(canvas,"eng",{logger:m=>{if(m.status==="recognizing text")setProgress("OCR page "+pageNo+"/"+pageCount+" · "+Math.round((m.progress||0)*100)+"%");}});
      text=result.data.text||"";canvas.width=0;canvas.height=0;
    }
    pages.push("\n--- PDF PAGE "+pageNo+" ---\n"+text);
  }
  if(pdf.numPages>10)pages.push("\n[Only the first 10 pages were processed.]");
  return pages.join("\n");
}
function duplicateFor(result, receipts){
  if(!result?.vendor_id||!String(result.invoice_number||"").trim())return null;
  const invoice=String(result.invoice_number).trim().toLowerCase();
  return receipts.find(r=>r.vendor_id===result.vendor_id&&String(r.invoice_number||"").trim().toLowerCase()===invoice)||null;
}

export default function InvoicePhotoCapture({ vendors=[], items=[], receipts=[], onApply }) {
  const [file,setFile]=useState(null);
  const [preview,setPreview]=useState("");
  const [progress,setProgress]=useState("");
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState(null);
  const [error,setError]=useState("");
  const matchedCount=useMemo(()=>result?.lines?.length||0,[result]);
  const reviewTotal=useMemo(()=>result?.lines?.reduce((sum,line)=>sum+(Number(line.quantity)||0)*(Number(line.unit_rate)||0)*(1+(Number(line.gst_rate)||0)/100),0)||0,[result]);
  const duplicate=useMemo(()=>duplicateFor(result,receipts),[result,receipts]);
  const canApply=!!result && !duplicate && !!result.vendor_id && !!result.invoice_number.trim() && Number(result.invoice_total)>0 && result.lines.length>0 && result.lines.every(line=>line.item_id && Number(line.quantity)>0 && Number(line.unit_rate)>=0 && Number(line.gst_rate)>=0);
  function updateResult(key,value){setResult(current=>({...current,[key]:value}));}
  function updateLine(index,key,value){setResult(current=>({...current,lines:current.lines.map((line,i)=>i===index?{...line,[key]:value}:line)}));}
  function chooseLineItem(index,itemId){const item=items.find(x=>x.id===itemId);if(!item)return;setResult(current=>({...current,lines:current.lines.map((line,i)=>i===index?{...line,item_id:item.id,item_name:item.item_name,unit:item.unit}:line)}));}
  function addLine(){const item=items[0];if(!item)return;setResult(current=>({...current,lines:[...current.lines,{item_id:item.id,item_name:item.item_name,unit:item.unit,quantity:1,unit_rate:0,gst_rate:0,confidence:1}]}));}
  function chooseFile(next){
    setFile(next||null);setResult(null);setError("");setProgress("");
    if(preview)URL.revokeObjectURL(preview);
    setPreview(next&&next.type.startsWith("image/")?URL.createObjectURL(next):"");
  }
  async function scan(){
    if(!file)return;
    if(!file.type.startsWith("image/")&&file.type!=="application/pdf"&&!file.name.toLowerCase().endsWith(".pdf")){setError("Choose an image or PDF invoice.");return;}
    setBusy(true);setError("");setProgress("Preparing invoice reader…");
    try{
      let text="";
      if(file.type==="application/pdf"||file.name.toLowerCase().endsWith(".pdf"))text=await readPdf(file,setProgress);
      else{const Tesseract=await loadTesseract();const {data}=await Tesseract.recognize(file,"eng",{logger:m=>{if(m.status==="recognizing text")setProgress("Reading invoice… "+Math.round((m.progress||0)*100)+"%");}});text=data.text||"";}
      const parsed=parseInvoiceText(text,vendors,items);setResult(parsed);setProgress("Scan complete. Review every extracted value against the original invoice.");
    }catch(e){setError(e.message||"Could not read this invoice.");setProgress("");}
    finally{setBusy(false);}
  }
  return <section style={{border:"1px solid #D7B98A",background:"#FFFCF7",borderRadius:8,padding:13,display:"grid",gap:9}}>
    <div style={{display:"flex",alignItems:"center",gap:8,color:"#262220",fontWeight:700}}><Camera size={17}/> Invoice Photo / PDF → Auto Data Entry</div>
    <p style={{margin:0,fontSize:11,color:"#5C554E",lineHeight:1.5}}>Upload a photo or PDF. Text extraction and OCR run in this browser; the file is not uploaded to Supabase. Scanned PDFs are processed page-by-page. First 10 pages maximum; English works best.</p>
    <input type="file" accept="image/*,application/pdf,.pdf" capture="environment" onChange={e=>chooseFile(e.target.files?.[0])} style={{fontSize:12,color:"#5C554E"}}/>
    {preview&&<img src={preview} alt="Selected supplier invoice" style={{maxHeight:220,maxWidth:"100%",objectFit:"contain",borderRadius:6,border:"1px solid #DDD3C4"}}/>}
    {file&&file.type==="application/pdf"&&<div style={{fontSize:11,color:"#5C554E",display:"flex",alignItems:"center",gap:6}}><FileText size={15}/>{file.name} · PDF selected</div>}
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <button type="button" disabled={!file||busy} onClick={scan} style={{border:0,borderRadius:6,padding:"8px 12px",background:"#9C3B2E",color:"#fff",fontWeight:650,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:6}}><ScanText size={14}/>{busy?"Scanning…":"Scan invoice"}</button>
      {file&&<button type="button" onClick={()=>chooseFile(null)} style={{border:0,borderRadius:6,padding:"8px 12px",background:"#F1EAE0",color:"#262220"}}>Clear file</button>}
    </div>
    {progress&&<div role="status" style={{fontSize:11,color:"#5C554E"}}>{progress}</div>}
    {error&&<div role="alert" style={{fontSize:11,color:"#9C3B2E"}}>{error}</div>}
    {result&&<div style={{borderTop:"1px solid #EEE6DA",paddingTop:10,display:"grid",gap:9}}>
      <div style={{display:"flex",alignItems:"center",gap:6,fontSize:12,color:"#426342",fontWeight:700}}><CheckCircle2 size={15}/> Smart review – verify before applying</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:8}}>
        <label style={{fontSize:10,color:"#5C554E"}}>Supplier<select value={result.vendor_id} onChange={e=>{const v=vendors.find(x=>x.id===e.target.value);updateResult("vendor_id",e.target.value);updateResult("vendor_name",v?.vendor_name||"");}} style={{width:"100%",marginTop:3,padding:7,border:"1px solid #DDD3C4",borderRadius:5,background:"#fff"}}><option value="">Select supplier</option>{vendors.map(v=><option key={v.id} value={v.id}>{v.vendor_name}</option>)}</select></label>
        <label style={{fontSize:10,color:"#5C554E"}}>Invoice number<input value={result.invoice_number} onChange={e=>updateResult("invoice_number",e.target.value)} style={{width:"100%",marginTop:3,padding:7,border:"1px solid #DDD3C4",borderRadius:5}}/></label>
        <label style={{fontSize:10,color:"#5C554E"}}>Invoice date<input type="date" value={result.invoice_date} onChange={e=>updateResult("invoice_date",e.target.value)} style={{width:"100%",marginTop:3,padding:7,border:"1px solid #DDD3C4",borderRadius:5}}/></label>
        <label style={{fontSize:10,color:"#5C554E"}}>Invoice total ₹<input type="number" min="0" step="0.01" value={result.invoice_total} onChange={e=>updateResult("invoice_total",e.target.value)} style={{width:"100%",marginTop:3,padding:7,border:"1px solid #DDD3C4",borderRadius:5}}/></label>
      </div>
      {duplicate&&<div role="alert" style={{fontSize:11,color:"#9C3B2E",background:"#F7E9E5",padding:9,borderRadius:5,display:"flex",gap:6,alignItems:"flex-start"}}><AlertTriangle size={14}/> Possible duplicate: this supplier already has invoice {duplicate.invoice_number} recorded under GRN {duplicate.grn_number} ({duplicate.status}). OCR apply is blocked. Check the existing GRN before proceeding.</div>}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        <span style={{fontSize:11,color:"#5C554E"}}>{matchedCount} matched line(s) · Correct item, quantity, rate and GST</span>
        <button type="button" onClick={addLine} disabled={!items.length} style={{border:0,borderRadius:5,padding:"6px 9px",background:"#F1EAE0",color:"#262220",fontSize:11}}>+ Add item line</button>
      </div>
      {result.lines.map((line,index)=><div key={index} style={{border:"1px solid #DDD3C4",borderRadius:6,padding:9,display:"grid",gap:7}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <b style={{fontSize:11,color:"#262220"}}>Invoice line {index+1} {line.confidence<0.7?"· Check match":""}</b>
          <button type="button" onClick={()=>setResult(current=>({...current,lines:current.lines.filter((_,i)=>i!==index)}))} style={{border:0,background:"#F7E9E5",color:"#9C3B2E",padding:"4px 7px",borderRadius:4,fontSize:10}}>Remove</button>
        </div>
        <select value={line.item_id} onChange={e=>chooseLineItem(index,e.target.value)} style={{width:"100%",padding:7,border:"1px solid #DDD3C4",borderRadius:5,background:"#fff",fontSize:11}}>
          <option value="">Select inventory item</option>{items.map(item=><option key={item.id} value={item.id}>{item.item_name} · {item.unit}</option>)}
        </select>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:6}}>
          <label style={{fontSize:9,color:"#5C554E"}}>Qty<input type="number" min="0.0001" step="0.0001" value={line.quantity} onChange={e=>updateLine(index,"quantity",e.target.value)} style={{width:"100%",padding:6,border:"1px solid #DDD3C4",borderRadius:4}}/></label>
          <label style={{fontSize:9,color:"#5C554E"}}>Rate ₹<input type="number" min="0" step="0.01" value={line.unit_rate} onChange={e=>updateLine(index,"unit_rate",e.target.value)} style={{width:"100%",padding:6,border:"1px solid #DDD3C4",borderRadius:4}}/></label>
          <label style={{fontSize:9,color:"#5C554E"}}>GST %<input type="number" min="0" max="100" step="0.1" value={line.gst_rate} onChange={e=>updateLine(index,"gst_rate",e.target.value)} style={{width:"100%",padding:6,border:"1px solid #DDD3C4",borderRadius:4}}/></label>
        </div>
        <div style={{fontSize:10,color:"#81766A"}}>Line incl. GST: ₹{((Number(line.quantity)||0)*(Number(line.unit_rate)||0)*(1+(Number(line.gst_rate)||0)/100)).toFixed(2)}</div>
      </div>)}
      <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap",background:"#F1EAE0",padding:9,borderRadius:5,fontSize:11}}>
        <span>Calculated total incl. GST: <b>₹{reviewTotal.toFixed(2)}</b></span><span>Invoice: <b>₹{Number(result.invoice_total||0).toFixed(2)}</b></span>
      </div>
      {Math.abs(reviewTotal-Number(result.invoice_total||0))>1&&<div style={{fontSize:10,color:"#9C3B2E",display:"flex",gap:5,alignItems:"center"}}><AlertTriangle size={13}/> Difference ₹{Math.abs(reviewTotal-Number(result.invoice_total||0)).toFixed(2)}. Check discounts, freight, taxes and OCR values.</div>}
      {!canApply&&!duplicate&&<div style={{fontSize:10,color:"#9C3B2E"}}>Select supplier, enter invoice number and total, and ensure every line has an inventory item and valid quantity/rate/GST.</div>}
      <details><summary style={{fontSize:11,cursor:"pointer",color:"#5C554E"}}>Review raw OCR / PDF text</summary><textarea readOnly value={result.raw_text} rows={7} style={{width:"100%",marginTop:6,padding:8,border:"1px solid #DDD3C4",borderRadius:5,fontSize:11}}/></details>
      <button type="button" disabled={!canApply} onClick={()=>onApply({...result,lines:result.lines.map(line=>({...line,quantity:Number(line.quantity),unit_rate:Number(line.unit_rate),gst_rate:Number(line.gst_rate),gst_treatment:"EXCLUSIVE"}))})} style={{border:0,borderRadius:6,padding:"9px 12px",background:canApply?"#5C7A5C":"#B7B0A6",color:"#fff",fontWeight:700,cursor:canApply?"pointer":"not-allowed"}}>Apply verified data to GRN form</button>
    </div>}
  </section>;
}
