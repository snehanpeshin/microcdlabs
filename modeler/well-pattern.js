import { bindDialog, downloadText } from "../assets/scientific-ui.js?v=2.2.0-beta.1";
import { createSolidView } from "./solid-view.js";

import { wellCenters } from "./well-geometry.js";
export { wellCenters };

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
  const aiOpener = document.querySelector("#modeler-ai");
  bindDialog(dialog, [opener,aiOpener]);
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

  const cloud = dialog.querySelector("#cloud-wells");
  const cloudResult = dialog.querySelector("#cloud-well-result");
  const cloudButtons = [...cloud.querySelectorAll("[data-cloud-mode]")];
  const hosted = ["www.microcdlabs.com","microcdlabs.com"].includes(location.hostname);
  const endpoint = hosted ? "https://labops.microcdlabs.com/api/tools/design" : "/api/modeler/design";
  const actions = cloud.querySelector("#cloud-actions");
  const serviceStatus = cloud.querySelector("#cloud-service-status");
  const login = cloud.querySelector("#cloud-sign-in");
  login.addEventListener("click", () => {try {sessionStorage.setItem("microcd-return-to-ai","1");} catch {}});
  let availabilityCheck = 0;
  async function checkService() {
    const check = ++availabilityCheck;
    actions.hidden = login.hidden = true;
    serviceStatus.textContent = "Checking design service…";
    try {
      const response = await fetch(endpoint,{credentials:"include",cache:"no-store",signal:AbortSignal.timeout(8000)});
      if (check !== availabilityCheck) return;
      if (hosted && response.status === 401) {
        login.hidden = false;
        serviceStatus.textContent = "Sign in to request an OpenAI well pattern or minimize its footprint.";
        return;
      }
      if (!response.ok || !(await response.json()).available) throw new Error();
      if (check !== availabilityCheck) return;
      actions.hidden = false;
      serviceStatus.textContent = "Describe a radial pattern or compact the current layout while preserving well count, diameter and depth.";
    } catch {
      if (check === availabilityCheck) serviceStatus.textContent = "The cloud design service is unavailable. You can still edit and preview the wells above.";
    }
  }
  cloud.addEventListener("toggle", () => {if (cloud.open && dialog.open) void checkService();});
  opener.addEventListener("click", () => {if (cloud.open) void checkService();});
  aiOpener.addEventListener("click", () => {
    if (cloud.open) void checkService();
    cloud.open = true;
    refresh();
    cloud.querySelector("summary").focus();
  });
  for (const button of cloudButtons) button.addEventListener("click", async () => {
    const mode = button.dataset.cloudMode;
    const request = mode === "create" ? cloud.querySelector("input").value.trim() : "Minimize the pitch circle at the current minimum spacing.";
    if (!request) {cloudResult.textContent = "Describe the pattern first.";return;}
    const current = Object.fromEntries(fields.map(el => [el.dataset.well,el.valueAsNumber]));
    const project = getProject();
    const epoch = ++aiEpoch;
    cloudButtons.forEach(el => el.disabled = true);
    cloudResult.textContent = "Preparing a proposal…";
    try {
      const response = await fetch(endpoint,{credentials:"include",method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        mode, request, current, width:project.canvas.width, height:project.canvas.height,
        thickness:project.stock.thickness, minGap:Math.max(0.001,project.profile.minSpacing,project.profile.minWall)
      })});
      const result = await response.json();
      if (epoch !== aiEpoch) return;
      if (!response.ok) throw new Error(result.error || "Unable to generate a proposal.");
      wellCenters(result.draft,project);
      fields.forEach(el => {el.value = result.draft[el.dataset.well];});
      refresh();
      const span = d => Number((d.pitch + d.diameter).toFixed(3));
      cloudResult.textContent = "Outer pattern diameter: "+span(current)+" → "+span(result.draft)+" mm. Review the preview before adding wells.";
    } catch (error) {if(epoch === aiEpoch) cloudResult.textContent = error.message;}
    finally {cloudButtons.forEach(el => el.disabled = false);if(epoch !== aiEpoch) cloudResult.textContent = "";}
  });
  fields.forEach(el => el.addEventListener("input", () => {cloudResult.textContent = "";}));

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
  for (const entry of [opener,aiOpener]) entry.addEventListener("click", checkAI, {once:true});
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
