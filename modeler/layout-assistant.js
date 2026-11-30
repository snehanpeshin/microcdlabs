import {bindDialog} from "../assets/scientific-ui.js";
import {featureContours, validateOutline} from "./sketch-profile.js";
import {solidInputs} from "./solid-geometry.js";
import {createSolidView} from "./solid-view.js";

function visibleFeatures(project) {
  const visible=new Set(project.layers.filter(l=>l.visible).map(l=>l.id));
  return project.features.filter(f=>visible.has(f.layerId));
}

export function describeLayout(project,selected,components) {
  const {width,height}=project.canvas;
  const locked=new Set(project.layers.filter(l=>l.locked).map(l=>l.id));
  return {width,height,stock:project.stock,rules:project.profile,catalog:components,
    features:visibleFeatures(project).map((f,index)=>({index,editable:!locked.has(f.layerId),selected:selected.has(f.id),
      type:f.type,name:f.name,x:f.position.x,y:f.position.y,rotation:f.rotation,
      operation:f.operation,dimensions:f.parameters,points:f.points}))};
}

export function buildCandidate(project,plan,components,makeFeature) {
  if (!Array.isArray(plan.features) || !plan.features.length || plan.features.length>48) throw Error("Expected 1–48 feature changes.");
  const layer=project.layers.find(l=>l.visible&&!l.locked);
  if (!layer) throw Error("Show and unlock a layer first.");
  const existing=visibleFeatures(project), changed=new Map(), additions=[], labels=[];
  for(const item of plan.features) {
    if(!Number.isInteger(item.target) || item.target < -1 || item.target>=existing.length || !Object.hasOwn(components,item.type)) throw Error("Unknown feature target or shape.");
    const original=existing[item.target];
    if(original && (original.type!==item.type || changed.has(original.id) || project.layers.find(l=>l.id===original.layerId)?.locked)) throw Error("The draft tried to change a locked, repeated, or incompatible feature.");
    const f=original ? structuredClone(original) : makeFeature(item.type,{x:item.x,y:item.y},layer.id);
    if(![item.x,item.y,item.rotation].every(Number.isFinite) || !["boss","cut"].includes(item.operation) || typeof item.name!=="string" || !item.name.trim()) throw Error("Invalid feature placement or name.");
    f.name=item.name.trim().slice(0,100); f.position={x:item.x,y:item.y}; f.rotation=item.rotation; f.operation=item.operation;
    if(!Array.isArray(item.dimensions) || item.dimensions.length>12) throw Error("Invalid dimensions.");
    const seen=new Set();
    for(const {key,value} of item.dimensions) {
      if(!Object.hasOwn(f.parameters,key)||seen.has(key)||!Number.isFinite(value)||Math.abs(value)>10000||
        (key!=="angle" && value<=0) || (key==="turns" && (!Number.isInteger(value)||value>64))) throw Error("Invalid dimension for "+f.name+".");
      seen.add(key); f.parameters[key]=value;
    }
    if(!original && Object.keys(f.parameters).some(k=>!seen.has(k))) throw Error("The draft omitted a dimension for "+f.name+".");
    if(f.operation==="cut" && f.parameters.depth>project.stock.thickness+1e-8) throw Error("Cut depth exceeds stock thickness for "+f.name+".");
    if(!Array.isArray(item.points)||item.points.length>64) throw Error("Invalid sketch vertices.");
    if(f.type==="sketch-profile") {
      f.points=item.points.map(p=>[p.x,p.y]);
      const issue=validateOutline(f.points); if(issue) throw Error(issue);
    } else if(item.points.length) throw Error("Only a sketch profile accepts vertices.");
    const angle=f.rotation*Math.PI/180;
    for(const contour of featureContours(f)) for(const [x,y] of contour) {
      const px=item.x+x*Math.cos(angle)-y*Math.sin(angle), py=item.y+x*Math.sin(angle)+y*Math.cos(angle);
      if(!Number.isFinite(px+py)||px < -1e-7 || py < -1e-7 || px>project.canvas.width+1e-7 || py>project.canvas.height+1e-7) throw Error(f.name+" extends beyond the canvas.");
    }
    if(original) changed.set(f.id,f); else additions.push(f);
    labels.push((original?"Edit ":"Add ")+f.name+" · "+f.operation+" "+f.parameters.depth+" mm");
  }
  return {candidate:{...project,features:[...project.features.map(f=>changed.get(f.id)||f),...additions]},
    ids:[...changed.keys(),...additions.map(f=>f.id)], labels};
}

export function attachLayoutAssistant({getProject,getSelection,components,makeFeature,apply}) {
  const dialog=document.querySelector("#layout-dialog"), open=document.querySelector("#modeler-ai");
  bindDialog(dialog,[open]);
  const input=dialog.querySelector("textarea"),status=dialog.querySelector("[role=status]"),canvas=dialog.querySelector("canvas");
  const draftButton=dialog.querySelector("#layout-draft"),accept=dialog.querySelector("#layout-apply"),login=dialog.querySelector("a");
  const changes=dialog.querySelector("ul");
  const endpoint=["microcdlabs.com","www.microcdlabs.com"].includes(location.hostname)?"https://labops.microcdlabs.com/api/tools/design":"/api/modeler/design";
  let generation=0, worker, view, proposal, before, controller;
  function reset() {
    generation++;controller?.abort();worker?.terminate();worker=null;proposal=null;
    accept.disabled=true;draftButton.disabled=false;canvas.hidden=true;changes.replaceChildren();status.textContent="";login.hidden=true;
  }
  dialog.addEventListener("close",reset);
  input.addEventListener("input",reset);
  login.addEventListener("click",()=>{try {sessionStorage.setItem("microcd-return-to-ai","1");}catch{}});
  draftButton.addEventListener("click",async()=>{
    reset();
    if(!input.value.trim()){status.textContent="Describe the geometry or edit first.";input.focus();return;}
    const token=generation, project=getProject();
    before=JSON.stringify(project);
    const layout=describeLayout(project,getSelection(),components);
    if(layout.features.length>150){status.textContent="Show at most 150 features for one draft.";return;}
    controller=new AbortController();
    const timer=setTimeout(()=>controller?.abort(),70000);
    draftButton.disabled=true;status.textContent="Drafting design…";
    try {
      const response=await fetch(endpoint,{method:"POST",credentials:"include",cache:"no-store",headers:{"Content-Type":"application/json"},
        signal:controller.signal,body:JSON.stringify({mode:"layout",request:input.value.trim(),layout})});
      if(token!==generation)return;
      if(response.status===401){login.hidden=false;throw Error("Sign in to use Modeler AI.");}
      const result=await response.json();
      if(token!==generation)return;
      if(!response.ok) throw Error(result.error||"Design service unavailable.");
      if(!result.plan?.features?.length){status.textContent=result.plan?.summary||"No editable geometry was proposed.";return;}
      const built=buildCandidate(project,result.plan,components,makeFeature);
      status.textContent="Building proposed solid…";
      worker=new Worker(new URL("./solid-worker.js",import.meta.url),{type:"module"});
      worker.onmessage=({data})=>{
        if(token!==generation)return;
        worker.terminate();worker=null;
        if(data.error){status.textContent=data.error;return;}
        canvas.hidden=false;view??=createSolidView(canvas,()=>{});view.setMesh(data.mesh,true);view.select(new Set(built.ids));
        for(const label of built.labels){const li=document.createElement("li");li.textContent=label;changes.append(li);}
        status.textContent=result.plan.summary+" · Preview volume "+Number(data.mesh.volume.toFixed(2))+" mm³";
        proposal=built;accept.disabled=false;
      };
      worker.onerror=()=>{if(token===generation)status.textContent="The preview could not be built. Revise the request and try again.";};
      worker.postMessage({revision:token,input:solidInputs(built.candidate)});
    } catch(error){if(token===generation)status.textContent=error.name==="AbortError"?"Draft timed out. Try a smaller change.":error.message;}
    finally{clearTimeout(timer);if(token===generation)draftButton.disabled=false;}
  });
  accept.addEventListener("click",()=>{
    if(!proposal)return;
    if(JSON.stringify(getProject())!==before){reset();status.textContent="The sketch changed. Generate a fresh proposal.";return;}
    apply(proposal.candidate,proposal.ids);dialog.close();
  });
}
