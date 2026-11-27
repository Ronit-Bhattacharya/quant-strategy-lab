import * as XLSX from 'xlsx';
import * as mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  '/pdf.worker.min.mjs';

export type ParsedArtifact={name:string;mediaType:string;size:number;text:string;provenance:{page?:number;sheet?:string;locator:string}[]};
const MAX=60000;
export async function parseArtifact(file:File):Promise<ParsedArtifact>{
 const ext=file.name.split('.').pop()?.toLowerCase();
 if(['txt','csv','py','json','md'].includes(ext||'')){const text=(await file.text()).slice(0,MAX);return{name:file.name,mediaType:file.type||'text/plain',size:file.size,text,provenance:[{locator:'entire file'}]}}
 if(ext==='docx'){const r=await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});return{name:file.name,mediaType:file.type,size:file.size,text:r.value.slice(0,MAX),provenance:[{locator:'DOCX body'}]}}
 if(ext==='xlsx'||ext==='xls'){const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});const chunks:string[]=[];const provenance:any[]=[];for(const sheet of wb.SheetNames){chunks.push(`\n[SHEET:${sheet}]\n${XLSX.utils.sheet_to_csv(wb.Sheets[sheet])}`);provenance.push({sheet,locator:`worksheet ${sheet}`})}return{name:file.name,mediaType:file.type,size:file.size,text:chunks.join('').slice(0,MAX),provenance}}
 if(ext==='pdf'){const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;const chunks:string[]=[];const provenance:any[]=[];for(let p=1;p<=pdf.numPages;p++){const page=await pdf.getPage(p);const content=await page.getTextContent();const text=content.items.map((x:any)=>x.str).join(' ');chunks.push(`\n[PAGE:${p}]\n${text}`);provenance.push({page:p,locator:`page ${p}`});if(chunks.join('').length>=MAX)break}return{name:file.name,mediaType:file.type,size:file.size,text:chunks.join('').slice(0,MAX),provenance}}
 throw new Error(`Unsupported artifact type: .${ext||'unknown'}`);
}
