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
function matchInventoryItem(description, items) {
  const clean = norm(description);
  const stop = new Set(["the","and","for","with","from","pcs","piece","pieces","pack","size","kg","gm","gms","ltr","litre","litres","ml","nos"]);
  const tokens = clean.split(" ").filter(w=>w.length>1&&!stop.has(w));
  let best = null, bestScore = 0;
  for (const item of items) {
    const name = norm(item.item_name);
    const code = norm(item.item_code);
    if (!name) continue;
    if (clean.includes(name) || (code && clean.includes(code))) return {item,score:1};
    const words = name.split(" ").filter(w=>w.length>1&&!stop.has(w));
    if (!words.length) continue;
    const matched = words.filter(w=>tokens.some(t=>t===w||t.startsWith(w)||w.startsWith(t))).length;
    const score = matched / words.length;
    if (score > bestScore) { best=item; bestScore=score; }
  }
  return bestScore>=0.45?{item:best,score:bestScore}:{item:null,score:0};
}
function parseInvoiceText(text, vendors, items) {
  const rows = String(text || "").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const all = rows.join("\n");
  const vendor = vendors.find(v => norm(all).includes(norm(v.vendor_name)) || (v.gstin && all.toUpperCase().includes(v.gstin.toUpperCase())));
  const invoiceMatch = all.match(/invoice\s*(?:number|no\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/-]{2,})/i) || all.match(/bill\s*(?:number|no\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/-]{2,})/i);
  const dateMatch = all.match(/(?:invoice\s*date|bill\s*date)\s*[:\-]?\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i) || all.match(/\b(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\b/);
  const invoiceValue = all.match(/invoice\s*value\s*[:₹ ]*([\d,]+(?:\.\d{1,2})?)/i);
  const labelledTotal = all.match(/(?:grand\s*total|invoice\s*total|amount\s*payable|total\s*amount|bill\s*total)\s*[:₹ ]*([\d,]+(?:\.\d{1,2})?)/i);
  const totalRow = rows.find(row=>/^total\s*:/i.test(row));
  const totalRowNumbers = totalRow?[...totalRow.matchAll(/\d+(?:,\d{3})*(?:\.\d{1,2})?/g)].map(m=>Number(m[0].replace(/,/g,""))):[];
  const invoiceTotal = invoiceValue?Number(invoiceValue[1].replace(/,/g,"")):labelledTotal?Number(labelledTotal[1].replace(/,/g,"")):totalRowNumbers.length?totalRowNumbers[totalRowNumbers.length-1]:null;

  const matchedLines = [];
  const consumed = new Set();
  for (let i=0;i<rows.length;i++) {
    const startMatch=rows[i].match(/^(\d{1,3})[.)]?\s+(.{3,})$/);
    if(!startMatch || /^(?:sl|s no|description|subtotal|total|page)\b/i.test(rows[i])) continue;
    let amountIndex=-1, nums=[], amountRow="";
    for(let j=i;j<Math.min(rows.length,i+7);j++){
      const candidate=rows[j];
      const values=[...candidate.matchAll(/\d+(?:,\d{3})*(?:\.\d{1,4})?/g)].map(m=>Number(m[0].replace(/,/g,""))).filter(Number.isFinite);
      if((candidate.includes("₹")||/%\s*(?:IGST|CGST|SGST)?/i.test(candidate))&&values.length>=4){
        amountIndex=j;nums=values;amountRow=candidate;break;
      }
      if(j>i && /^(?:TOTAL|HSN|GSTIN|Amount in Words)/i.test(candidate))break;
    }
    if(amountIndex<0)continue;
    const description=rows.slice(i,amountIndex).join(" ").replace(/^\d{1,3}[.)]?\s*/,"").replace(/\s+/g," ").trim();
    const gstMatch=amountRow.match(/(\d+(?:\.\d+)?)\s*%\s*(?:IGST|CGST|SGST)?/i);
    const quantity=nums[1];
    const unitRate=nums[0];
    const lineNet=nums[2];
    const lineTotal=nums[nums.length-1];
    if(!(quantity>0)||!(unitRate>=0))continue;
    const match=matchInventoryItem(description,items);
    matchedLines.push({
      item_id:match.item?.id||"",
      item_name:match.item?.item_name||description,
      unit:match.item?.unit||"",
      description,
      quantity,
      unit_rate:Number(unitRate.toFixed(4)),
      line_amount:Number((lineNet||quantity*unitRate).toFixed(2)),
      line_total:Number(lineTotal.toFixed(2)),
      gst_rate:gstMatch?Number(gstMatch[1]):0,
      confidence:match.score,
      match_status:match.item?"MATCHED":"NEEDS_ITEM_MATCH"
    });
    for(let j=i;j<=amountIndex;j++)consumed.add(j);
    i=amountIndex;
  }
  // Fallback for compact invoices where each item and its values share one row.
  if(!matchedLines.length){
    for(const row of rows){
      const clean=norm(row);
      if(!clean||/subtotal|grand total|invoice total|taxable|cgst|sgst|igst|round off|amount payable|hsn|description|quantity|qty\s+rate/i.test(row))continue;
      const nums=[...row.matchAll(/\d+(?:,\d{3})*(?:\.\d{1,4})?/g)].map(m=>Number(m[0].replace(/,/g,""))).filter(Number.isFinite);
      if(nums.length<3)continue;
      const description=row.replace(/[₹]?\s*\d[\d,]*(?:\.\d+)?/g," ").replace(/\s+/g," ").trim();
      const match=matchInventoryItem(description,items);
      if(!match.item)continue;
      const quantity=nums.length>=3?nums[nums.length-3]:nums[0];
      const unitRate=nums.length>=3?nums[nums.length-2]:nums[1];
      const gstMatch=row.match(/(\d+(?:\.\d+)?)\s*%/);
      if(quantity>0&&unitRate>=0)matchedLines.push({item_id:match.item.id,item_name:match.item.item_name,unit:match.item.unit,description,quantity,unit_rate:Number(unitRate.toFixed(4)),line_amount:Number((quantity*unitRate).toFixed(2)),gst_rate:gstMatch?Number(gstMatch[1]):0,gst_treatment:"",confidence:match.score,match_status:"MATCHED"});
    }
  }
  return { vendor_id:vendor?.id||"",vendor_name:vendor?.vendor_name||"",invoice_number:invoiceMatch?.[1]||"",invoice_date:toIsoDate(dateMatch?.[1]),invoice_total:Number.isFinite(invoiceTotal)?invoiceTotal:"",lines:matchedLines,raw_text:all };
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

export default function InvoicePhotoCapture({ vendors=[], items=[], receipts=[], purchaseOrders=[], onApply }) {
  const [file,setFile]=useState(null);
  const [preview,setPreview]=useState("");
  const [progress,setProgress]=useState("");
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState(null);
  const [selectedPoId,setSelectedPoId]=useState("");
  const [error,setError]=useState("");
  const matchedCount=useMemo(()=>result?.lines?.length||0,[result]);
  const reviewTotal=useMemo(()=>result?.lines?.reduce((sum,line)=>{const rate=Number(line.unit_rate)||0;const gst=Number(line.gst_rate)||0;const treatment=line.gst_treatment;const gross=treatment==="EXCLUSIVE"?rate*(1+gst/100):rate;return sum+(Number(line.quantity)||0)*gross;},0)||0,[result]);
  const duplicate=useMemo(()=>duplicateFor(result,receipts),[result,receipts]);
  const selectedPO=useMemo(()=>purchaseOrders.find(po=>po.id===selectedPoId)||null,[purchaseOrders,selectedPoId]);
  const reconciliation=useMemo(()=>{
    if(!selectedPO||!result?.lines)return [];
    const used=new Set();
    return result.lines.map(line=>{
      const poLine=(selectedPO.purchase_order_lines||[]).find(candidate=>candidate.item_id===line.item_id&&!used.has(candidate.id));
      if(!poLine)return {line,poLine:null,remaining:0,excess:false};
      used.add(poLine.id);
      const remaining=Math.max(0,Number(poLine.ordered_qty||0)-Number(poLine.received_qty||0));
      return {line,poLine,remaining,excess:Number(line.quantity)>remaining+0.000001};
    });
  },[selectedPO,result]);
  const poVendorMismatch=!!selectedPO&&!!result?.vendor_id&&selectedPO.vendor_id!==result.vendor_id;
  const poReconciliationBlocked=!!selectedPO&&!!result&&(poVendorMismatch||reconciliation.length!==result.lines.length||reconciliation.some(x=>!x.poLine||x.excess));
  const canApply=!!result && !duplicate && !poReconciliationBlocked && !!result.vendor_id && !!result.invoice_number.trim() && Number(result.invoice_total)>0 && result.lines.length>0 && result.lines.every(line=>line.item_id && Number(line.quantity)>0 && Number(line.unit_rate)>=0 && Number(line.gst_rate)>=0 && ["EXCLUSIVE","INCLUSIVE","EXEMPT","NIL"].includes(line.gst_treatment));
  function updateResult(key,value){setResult(current=>({...current,[key]:value}));}
  function updateLine(index,key,value){setResult(current=>({...current,lines:current.lines.map((line,i)=>i===index?{...line,[key]:value}:line)}));}
  function chooseLineItem(index,itemId){const item=items.find(x=>x.id===itemId);if(!item)return;setResult(current=>({...current,lines:current.lines.map((line,i)=>i===index?{...line,item_id:item.id,item_name:item.item_name,unit:item.unit}:line)}));}
  function addLine(){const item=items[0];if(!item)return;setResult(current=>({...current,lines:[...current.lines,{item_id:item.id,item_name:item.item_name,unit:item.unit,quantity:1,unit_rate:0,gst_rate:0,gst_treatment:"",confidence:1}]}));}
  function chooseFile(next){
    setFile(next||null);setResult(null);setSelectedPoId("");setError("");setProgress("");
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
      <label style={{fontSize:10,color:"#5C554E"}}>Reconcile with approved Purchase Order (optional)<select value={selectedPoId} onChange={e=>setSelectedPoId(e.target.value)} style={{width:"100%",marginTop:3,padding:7,border:"1px solid #DDD3C4",borderRadius:5,background:"#fff"}}><option value="">Manual GRN · no PO link</option>{purchaseOrders.map(po=><option key={po.id} value={po.id}>{po.po_number} · {po.vendors?.vendor_name||"Supplier"}</option>)}</select></label>
      {selectedPO&&<div style={{border:"1px solid #DDD3C4",borderRadius:6,padding:9,display:"grid",gap:6}}>
        <b style={{fontSize:11,color:"#262220"}}>PO reconciliation · {selectedPO.po_number}</b>
        {poVendorMismatch&&<div role="alert" style={{fontSize:10,color:"#9C3B2E"}}>Supplier mismatch: selected invoice supplier does not match this PO supplier.</div>}
        {reconciliation.map((entry,index)=><div key={index} style={{fontSize:10,color:entry.excess||!entry.poLine?"#9C3B2E":"#426342",borderTop:"1px solid #EEE6DA",paddingTop:5}}>
          {entry.line.item_name}: {entry.poLine?"Ordered "+entry.poLine.ordered_qty+" · Received "+(entry.poLine.received_qty||0)+" · Remaining "+entry.remaining+" · Invoice "+entry.line.quantity+(entry.excess?" · EXCEEDS REMAINING QTY":" · Within PO balance"):"No matching PO line · map this item to the approved PO"}
        </div>)}
        {poReconciliationBlocked&&<div role="alert" style={{fontSize:10,color:"#9C3B2E"}}>Resolve every unmatched or excess line and supplier mismatch before applying to the GRN.</div>}
      </div>}
      {duplicate&&<div role="alert" style={{fontSize:11,color:"#9C3B2E",background:"#F7E9E5",padding:9,borderRadius:5,display:"flex",gap:6,alignItems:"flex-start"}}><AlertTriangle size={14}/> Possible duplicate: this supplier already has invoice {duplicate.invoice_number} recorded under GRN {duplicate.grn_number} ({duplicate.status}). OCR apply is blocked. Check the existing GRN before proceeding.</div>}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        <span style={{fontSize:11,color:"#5C554E"}}>{matchedCount} matched line(s) · Correct item, quantity, rate and GST</span>
        <button type="button" onClick={addLine} disabled={!items.length} style={{border:0,borderRadius:5,padding:"6px 9px",background:"#F1EAE0",color:"#262220",fontSize:11}}>+ Add item line</button>
      </div>
      {result.lines.map((line,index)=><div key={index} style={{border:"1px solid #DDD3C4",borderRadius:6,padding:9,display:"grid",gap:7}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <b style={{fontSize:11,color:"#262220"}}>Invoice line {index+1} {line.match_status==="NEEDS_ITEM_MATCH"?"· Select Item Master match":line.confidence<0.7?"· Check match":""}</b>
          <button type="button" onClick={()=>setResult(current=>({...current,lines:current.lines.filter((_,i)=>i!==index)}))} style={{border:0,background:"#F7E9E5",color:"#9C3B2E",padding:"4px 7px",borderRadius:4,fontSize:10}}>Remove</button>
        </div>
        <select value={line.item_id} onChange={e=>chooseLineItem(index,e.target.value)} style={{width:"100%",padding:7,border:"1px solid #DDD3C4",borderRadius:5,background:"#fff",fontSize:11}}>
          <option value="">Select inventory item</option>{items.map(item=><option key={item.id} value={item.id}>{item.item_name} · {item.unit}</option>)}
        </select>
        {line.description&&<div style={{fontSize:10,color:"#81766A"}}>Invoice description: {line.description}</div>}
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:6}}>
          <label style={{fontSize:9,color:"#5C554E"}}>Qty<input type="number" min="0.0001" step="0.0001" value={line.quantity} onChange={e=>updateLine(index,"quantity",e.target.value)} style={{width:"100%",padding:6,border:"1px solid #DDD3C4",borderRadius:4}}/></label>
          <label style={{fontSize:9,color:"#5C554E"}}>Rate ₹<input type="number" min="0" step="0.01" value={line.unit_rate} onChange={e=>updateLine(index,"unit_rate",e.target.value)} style={{width:"100%",padding:6,border:"1px solid #DDD3C4",borderRadius:4}}/></label>
          <label style={{fontSize:9,color:"#5C554E"}}>GST %<input type="number" min="0" max="100" step="0.1" value={line.gst_rate} onChange={e=>updateLine(index,"gst_rate",e.target.value)} style={{width:"100%",padding:6,border:"1px solid #DDD3C4",borderRadius:4}}/></label>
          <label style={{fontSize:9,color:"#5C554E",gridColumn:"1 / -1"}}>Invoice rate GST treatment<select value={line.gst_treatment||""} onChange={e=>updateLine(index,"gst_treatment",e.target.value)} style={{width:"100%",padding:6,border:"1px solid #DDD3C4",borderRadius:4,background:"#fff"}}><option value="">Confirm from invoice</option>{["EXCLUSIVE","INCLUSIVE","EXEMPT","NIL"].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
        </div>
        <div style={{fontSize:10,color:"#81766A"}}>Line invoice value: ₹{((Number(line.quantity)||0)*(Number(line.unit_rate)||0)*(line.gst_treatment==="EXCLUSIVE"?(1+(Number(line.gst_rate)||0)/100):1)).toFixed(2)}</div>
      </div>)}
      <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap",background:"#F1EAE0",padding:9,borderRadius:5,fontSize:11}}>
        <span>Calculated total incl. GST: <b>₹{reviewTotal.toFixed(2)}</b></span><span>Invoice: <b>₹{Number(result.invoice_total||0).toFixed(2)}</b></span>
      </div>
      {Math.abs(reviewTotal-Number(result.invoice_total||0))>1&&<div style={{fontSize:10,color:"#9C3B2E",display:"flex",gap:5,alignItems:"center"}}><AlertTriangle size={13}/> Difference ₹{Math.abs(reviewTotal-Number(result.invoice_total||0)).toFixed(2)}. Check discounts, freight, taxes and OCR values.</div>}
      {!canApply&&!duplicate&&<div style={{fontSize:10,color:"#9C3B2E"}}>Select supplier, enter invoice number and total, and ensure every line has an inventory item and valid quantity/rate/GST.</div>}
      <details><summary style={{fontSize:11,cursor:"pointer",color:"#5C554E"}}>Review raw OCR / PDF text</summary><textarea readOnly value={result.raw_text} rows={7} style={{width:"100%",marginTop:6,padding:8,border:"1px solid #DDD3C4",borderRadius:5,fontSize:11}}/></details>
      <button type="button" disabled={!canApply} onClick={()=>onApply({...result,purchase_order_id:selectedPO?.id||"",lines:result.lines.map((line,index)=>{const match=reconciliation[index];return {...line,purchase_order_line_id:match?.poLine?.id||null,purchase_uom:match?.poLine?.purchase_uom||line.unit,base_uom:line.unit,base_qty:match?.poLine?.purchase_uom===line.unit?Number(line.quantity):"",open_qty:match?.remaining,quantity:Number(line.quantity),unit_rate:Number(line.unit_rate),gst_rate:Number(line.gst_rate),gst_treatment:line.gst_treatment};})})} style={{border:0,borderRadius:6,padding:"9px 12px",background:canApply?"#5C7A5C":"#B7B0A6",color:"#fff",fontWeight:700,cursor:canApply?"pointer":"not-allowed"}}>Apply verified data to GRN form</button>
    </div>}
  </section>;
}
