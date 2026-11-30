import {proposeLayout} from "./layout.mjs";
import {wellCenters} from "../../modeler/well-geometry.js";

const keys = ["count", "diameter", "depth", "pitch"];
const format = {type:"json_schema", name:"well_pattern", strict:true, schema:{
  type:"object", additionalProperties:false, required:keys,
  properties:Object.fromEntries(keys.map(key => [key,{type:key === "count" ? "integer" : "number"}]))
}};
function publicError(message,status=400) { return Object.assign(new Error(message),{status}); }

export async function propose({mode, request, current, width, height, thickness, minGap}, fetchAPI=fetch) {
  if (!["create","optimize"].includes(mode) || typeof request !== "string" || !request.trim() || request.length > 700)
    throw publicError("Enter a request of 1–700 characters.");
  if (![width,height,thickness,minGap].every(v => Number.isFinite(v) && v > 0 && v <= 10000))
    throw publicError("Check the stock, canvas and minimum spacing.");
  const project = {canvas:{width,height},stock:{thickness}};
  try {wellCenters(current,project);} catch {throw publicError("Start with a valid reference pattern.");}
  const compact = mode === "optimize";
  const minPitch = (current.diameter + minGap) / Math.sin(Math.PI/current.count);
  const targetPitch = Math.ceil(minPitch*1000)/1000;
  if (compact && targetPitch >= current.pitch) throw publicError("The pattern cannot be compacted further at the specified minimum spacing.");
  const task = compact ? "Compact the pattern while preserving count, well diameter and depth. Use targetPitch as pitch in mm." :
    "Design a circular pattern matching the request. Keep unspecified values. All dimensions in mm. Maintain minimum edge-to-edge clearance between adjacent wells.";
  const response = await fetchAPI("https://api.openai.com/v1/responses",{
    method:"POST",headers:{Authorization:"Bearer "+process.env.OPENAI_API_KEY,"Content-Type":"application/json"},
    body:JSON.stringify({model:process.env.OPENAI_MODELER_MODEL || "gpt-4.1-mini",store:false,max_output_tokens:300,
      instructions:task+" Return only the four geometric parameters. Pitch means pitch circle diameter.",
      input:JSON.stringify({request,current,width,height,thickness,minGap,...(compact ? {targetPitch} : {})}),text:{format}}),
    signal:AbortSignal.timeout(25000)
  });
  if (!response.ok) {
    const reason = (await response.json().catch(()=>({}))).error?.code;
    if(reason==="insufficient_quota") throw publicError("The Modeler API project has no available credits.",503);
    throw publicError("OpenAI could not complete the request (HTTP "+response.status+").",502);
  }
  const result = await response.json();
  const content = result.output?.flatMap(item => item.content || []).find(item => item.type === "output_text");
  let draft;
  try {draft = JSON.parse(content.text); wellCenters(draft,project);} catch {throw publicError("The proposed geometry is invalid. Revise the request.",422);}
  const gap = draft.pitch*Math.sin(Math.PI/draft.count)-draft.diameter;
  if (gap+1e-8 < minGap) throw publicError("The proposed wells violate the minimum spacing.",422);
  if (compact && (draft.count!==current.count || draft.depth!==current.depth || draft.diameter!==current.diameter || Math.abs(draft.pitch-targetPitch)>1e-8))
    throw publicError("The proposal failed the footprint or capacity check.",422);
  return {draft};
}

export async function handler(event) {
  try {
    if(event.requestContext?.http?.method === "GET") return reply(200,{service:"microcd-modeler-ai",available:Boolean(process.env.OPENAI_API_KEY)});
    if(event.requestContext?.http?.method !== "POST") throw publicError("Use POST.",405);
    if(typeof event.body!=="string" || event.body.length>64000 || event.isBase64Encoded) throw publicError("Invalid request body.");
    let input; try {input=JSON.parse(event.body);} catch {throw publicError("Invalid JSON.");}
    if (!input || typeof input!=="object") throw publicError("Invalid request.");
    if (!process.env.OPENAI_API_KEY) throw publicError("The design service is not configured.",503);
    return reply(200,input.mode === "layout" ? await proposeLayout(input,process.env.OPENAI_API_KEY) : await propose(input));
  } catch(error) {return reply(error.status || 502,{error:error.status ? error.message : "The design service is unavailable."});}
}
function reply(statusCode,body) {return {statusCode,headers:{"content-type":"application/json","cache-control":"no-store"},body:JSON.stringify(body)};}
