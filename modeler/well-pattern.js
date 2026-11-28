import { bindDialog, downloadText } from "../assets/scientific-ui.js?v=2.2.0-beta.1";
import { createSolidView } from "./solid-view.js";

export function wellCenters({ count, diameter, pitch, depth }, {canvas, stock}) {
  if (!Number.isInteger(count) || count < 2 || count > 64) throw new Error("Choose 2–64 wells.");
  if (![diameter, pitch, depth].every(v => Number.isFinite(v) && v >= 0.001)) throw new Error("Enter dimensions of at least 0.001 mm.");
  if (depth > stock.thickness) throw new Error("Well depth exceeds stock thickness.");
  if (pitch * Math.sin(Math.PI / count) <= diameter) throw new Error("Wells touch or overlap. Increase pitch or reduce well diameter.");
  if (pitch + diameter > Math.min(canvas.width, canvas.height)) throw new Error("The pattern exceeds the design canvas.");
  return Array.from({length: count}, (_, i) => {
    const angle = 2 * Math.PI * i / count;
    return {x: canvas.width / 2 + pitch * Math.cos(angle) / 2, y: canvas.height / 2 - pitch * Math.sin(angle) / 2};
  });
}

export function solidCraftPattern(dimensions, project) {
  const centers = wellCenters(dimensions, project);
  const xs = centers.map(p => p.x), ys = centers.map(p => -p.y);
  const {thickness, margin} = project.stock;
  const edge = margin + dimensions.diameter / 2;
  const commands = [];
  const add = (command, params = {}) => commands.push({command, params});
  add("sketch.create", {plane:"XY", name:"BlankOutline"});
  add("sketch.rectangle.two_point", {p0:[Math.min(...xs)-edge, Math.min(...ys)-edge], p1:[Math.max(...xs)+edge, Math.max(...ys)+edge]});
  add("sketch.finish");
  add("solid.extrude", {sketch:"BlankOutline", distance:thickness, operation:"new", body_name:"Cartridge"});
  add("sketch.create", {plane:"XY", offset:thickness-dimensions.depth, name:"WellCircles"});
  for (const {x,y} of centers) add("sketch.circle.center", {center:[x,-y], radius:dimensions.diameter/2});
  add("sketch.finish");
  add("solid.extrude", {sketch:"WellCircles", profiles:"all", distance:dimensions.depth, operation:"cut", targets:["Cartridge"]});
  return {commands};
}

export function attachWellPattern({getProject, makeFeature, apply}) {
  const dialog = document.querySelector("#well-dialog");
  const opener = document.querySelector("#open-wells");
  bindDialog(dialog, [opener]);
  const fields = [...dialog.querySelectorAll("[data-well]")];
  const status = dialog.querySelector("#well-status");
  const accept = dialog.querySelector("#well-apply"), save = dialog.querySelector("#well-export");
  let revision = 0, worker, view, draft, timer, aiEpoch = 0;
  function refresh() {
    const current = ++revision;
    clearTimeout(timer);
    draft = null;
    accept.disabled = save.disabled = true;
    view?.clear();
    const dimensions = Object.fromEntries(fields.map(el => [el.dataset.well, el.valueAsNumber]));
    const project = getProject();
    try {
      const features = wellCenters(dimensions, project).map((center,i) => {
        const feature = makeFeature("circular-chamber", center, project.layers[0].id);
        feature.name = 'Well ' + (i+1);
        feature.parameters = {diameter:dimensions.diameter, depth:dimensions.depth};
        return feature;
      });
      status.textContent = "Building 3D preview…";
      timer = setTimeout(() => {
        try {
          worker?.terminate();
          worker = new Worker(new URL("./solid-worker.js", import.meta.url), {type:"module"});
          worker.onmessage = ({data}) => {
            if (data.revision !== revision) return;
            if (data.error) { status.textContent = data.error; return; }
            view ??= createSolidView(dialog.querySelector("canvas"), () => {});
            view.setMesh(data.mesh,true);
            draft = {features, dimensions};
            status.textContent = dimensions.count + " wells · " + dimensions.depth + " mm deep · " + Number(data.mesh.volume.toFixed(2)) + " mm³ remaining stock";
            accept.disabled = save.disabled = false;
          };
          worker.onerror = () => { if (current === revision) status.textContent = "Preview unavailable. Reopen the pattern to retry."; };
          worker.postMessage({revision:current, input:{stock:project.stock,features}});
        } catch (error) {status.textContent = error.message;}
      }, 150);
    } catch (error) {status.textContent = error.message;}
  }
  fields.forEach(el => el.addEventListener("input", () => {aiEpoch++; refresh();}));
  opener.addEventListener("click", refresh);
  dialog.addEventListener("close", () => { revision++; aiEpoch++; clearTimeout(timer); worker?.terminate(); worker = null; });
  accept.addEventListener("click", () => {
    if (!draft) return;
    try {apply(draft.features); dialog.close();} catch (error) {status.textContent = error.message;}
  });
  save.addEventListener("click", () => {
    if (draft) downloadText("radial-wells.solidcraft.json", JSON.stringify(solidCraftPattern(draft.dimensions,getProject()),null,2), "application/json");
  });

  const aiStatus = dialog.querySelector("#well-ai-status");
  const generate = dialog.querySelector("#well-generate");
  const api = globalThis.LanguageModel;
  const options = {expectedInputs:[{type:"text",languages:["en"]}],expectedOutputs:[{type:"text",languages:["en"]}]};
  async function checkAI() {
    try {
      if (api && await api.availability(options) !== "unavailable") {dialog.querySelector("#well-ai").hidden = false; return;}
    } catch {}
    aiStatus.textContent = "On-device AI is unavailable in this browser. Enter dimensions above.";
  }
  opener.addEventListener("click", checkAI, {once:true});
  generate.addEventListener("click", async () => {
    const request = dialog.querySelector("#well-request").value.trim();
    if (!request) {aiStatus.textContent = "Describe the well count and dimensions first."; return;}
    const epoch = ++aiEpoch;
    let session;
    generate.disabled = true;
    aiStatus.textContent = "Preparing on-device draft…";
    try {
      const keys = fields.map(field => field.dataset.well);
      const schema = {type:"object",additionalProperties:false,required:keys,properties:Object.fromEntries(keys.map(key => [key,{type:key === "count" ? "integer" : "number"}]))};
      session = await api.create(options);
      if (epoch !== aiEpoch) return;
      const current = Object.fromEntries(fields.map(el => [el.dataset.well, el.valueAsNumber]));
      const reply = await session.prompt("Update this radial well pattern. Use millimetres. Pitch is pitch circle diameter. Keep unspecified values. Current dimensions: "+JSON.stringify(current)+"\nRequested change: "+request,{responseConstraint:schema});
      if (epoch !== aiEpoch) return;
      const proposed = JSON.parse(reply);
      wellCenters(proposed,getProject());
      fields.forEach(el => {el.value = proposed[el.dataset.well];});
      refresh();
      aiStatus.textContent = "Review the drafted dimensions before adding the wells.";
    } catch (error) {
      if (epoch === aiEpoch) aiStatus.textContent = "Draft unavailable. " + error.message;
    } finally {session?.destroy(); generate.disabled = false; if (epoch !== aiEpoch) aiStatus.textContent = "";}
  });
}
