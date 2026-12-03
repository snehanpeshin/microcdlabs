import { drawDimensions, drawDistance, moveToDistance, resizeFeature } from "./sketch-dimensions.js";
import {attachLayoutAssistant} from "./layout-assistant.js";
import { mountToolAccount } from "../assets/tool-account.js";
import { APP_VERSION, bindDialog, downloadBlob, downloadText, safeFilename, setupTabs, toast } from "../assets/scientific-ui.js?v=2.2.0-beta.1";

import { attachWellPattern } from "./well-pattern.js";
import { channelPaths, sketchCornerRadius, validateOutline } from "./sketch-profile.js";
import { DEFAULT_STOCK } from "./solid-geometry.js";
import { attachSolidWorkspace } from "./solid-workspace.js";

export const PROJECT_SCHEMA = "microcd.modeler.project";
export const PROJECT_VERSION = 2;
const GUEST_STORAGE_KEY = "microcd-modeler-autosave-v2";
const SCALE = 6;
export const CONNECTION_TOLERANCE_MM = 0.25;
export const NEAR_CONNECTION_TOLERANCE_MM = 3;

export const COMPONENTS = {
  "sketch-profile": { name: "Sketch profile", depth: 1 },
  rectangle: {name: "Rectangle", length: 16, width: 10, depth: 2},
  slot: {name: "Slot", length: 10, width: 3, depth: 1},
  "straight-channel": { name: "Straight channel", length: 30, width: 1, depth: .2 },
  "curved-channel": { name: "Curved channel", length: 30, width: 1, depth: .2, radius: 8 },
  serpentine: { name: "Serpentine", length: 60, width: 1, depth: .2, turns: 4 },
  "t-junction": { name: "T-junction", length: 20, width: 1, depth: .2 },
  "y-junction": { name: "Y-junction", length: 20, width: 1, depth: .2, angle: 45 },
  inlet: { name: "Inlet", diameter: 3, depth: 1 },
  outlet: { name: "Outlet", diameter: 3, depth: 1 },
  "circular-chamber": { name: "Circular chamber", diameter: 12, depth: 1 },
  "rectangular-chamber": { name: "Rectangular chamber", length: 18, width: 10, depth: 1 },
  "detection-chamber": { name: "Detection chamber", length: 16, width: 8, depth: .5 },
  mixer: { name: "Mixer placeholder", length: 20, width: 8, depth: .5 },
  "filter-pocket": { name: "Filter / membrane pocket", length: 18, width: 12, depth: 1 },
  "lateral-flow-pocket": { name: "Lateral-flow strip pocket", length: 45, width: 8, depth: 1 },
  "radial-channel": { name: "Lab-on-disc radial channel", length: 30, width: 1.2, depth: .3, angle: 0 },
  cuvette: { name: "Lab-on-disc cuvette", length: 12, width: 8, depth: 2 }
};

export const DEFAULT_PROFILE = {
  name: "PDMS starting defaults", minWidth: .15, minWall: .15, minSpacing: .2, edgeClearance: 1,
  portClearance: 2, minRadius: .2, maxAspectRatio: 10
};
export const PROFILES = {
  pdms: { name: "PDMS starting defaults", minWidth: .15, minWall: .15, minSpacing: .2, edgeClearance: 1, portClearance: 2, minRadius: .2, maxAspectRatio: 10 },
  cnc: { name: "CNC starting defaults", minWidth: .5, minWall: .6, minSpacing: .6, edgeClearance: 2, portClearance: 3, minRadius: .5, maxAspectRatio: 6 },
  laser: { name: "Laser cutting starting defaults", minWidth: .25, minWall: .4, minSpacing: .4, edgeClearance: 1.5, portClearance: 2.5, minRadius: .25, maxAspectRatio: 8 },
  printing: { name: "3D printing starting defaults", minWidth: .6, minWall: .8, minSpacing: .8, edgeClearance: 2, portClearance: 3, minRadius: .6, maxAspectRatio: 6 }
};

export function createProject(name = "Untitled microfluidic project") {
  return {
    schema: PROJECT_SCHEMA, version: PROJECT_VERSION, appVersion: APP_VERSION, id: uid("project"), name,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), units: "mm",
    canvas: { width: 200, height: 120, grid: .5, snap: true, connectionTolerance: CONNECTION_TOLERANCE_MM, nearConnectionTolerance: NEAR_CONNECTION_TOLERANCE_MM },
    layers: [{ id: uid("layer"), name: "Flow layer", visible: true, locked: false }],
    stock: { ...DEFAULT_STOCK }, features: [], profile: { ...DEFAULT_PROFILE }, engineering: {
      inputMode: "flow", flowRateUlMin: "", inletPressureKPa: "", outletPressureKPa: "0",
      densityKgM3: "1000", viscosityPaS: "0.001", diffusivityUm2S: "", surfaceTensionMnM: ""
    }
  };
}

export function createExampleProject() {
 const p=createProject("Example — straight flow path"), layer=p.layers[0].id;
 p.features=[makeFeature("inlet",{x:65,y:50},layer),makeFeature("straight-channel",{x:80,y:50},layer),makeFeature("outlet",{x:95,y:50},layer)];
 p.engineering.flowRateUlMin="10"; return p;
}
export function createChannelDemo() {
  const project = createProject("Practice — channel to chamber");
  const layer = project.layers[0].id;
  const feature = (type, x, name) => ({
    ...makeFeature(type, {x, y: 60}, layer), name
  });
  project.features = [
    feature("inlet", 61, "Inlet port"),
    feature("straight-channel", 76, "Inlet channel"),
    feature("rectangular-chamber", 100, "Mixing chamber"),
    feature("straight-channel", 124, "Outlet channel"),
    feature("outlet", 139, "Outlet port")
  ];
  return project;
}

export function createSerpentineDemo() {
  const project = createProject("Practice — serpentine channel");
  const layer = project.layers[0].id;
  const channel = makeFeature("serpentine", {x:100, y:60}, layer);
  const half = channel.parameters.length / 2;
  project.features = [
    makeFeature("inlet", {x:100-half, y:60}, layer),
    channel,
    makeFeature("outlet", {x:100+half, y:60}, layer)
  ];
  return project;
}

export function createFixtureDemo() {
  const project = createProject("Practice — mounting fixture");
  const layer = project.layers[0].id;
  const seat = makeFeature("rectangular-chamber", {x:100, y:60}, layer);
  seat.name = "Recessed seat";
  project.features = [seat];
  for (const x of [84,116]) {
    for (const y of [49,71]) {
      const hole = makeFeature("circular-chamber", {x,y}, layer);
      hole.name = "Mounting hole";
      hole.parameters.diameter = 3;
      hole.throughAll = true;
      project.features.push(hole);
    }
  }
  return project;
}

export function migrateProject(input) {
  if (!input || typeof input !== "object") throw new Error("Project must be a JSON object.");
  if (input.schema === PROJECT_SCHEMA && input.version === 2) return normalizeProject(input);
  if (!input.version || input.version === 1) {
    const migrated = createProject(input.name || "Migrated project");
    migrated.id = input.id || migrated.id;
    migrated.features = (input.features || input.components || []).map((feature, index) => normalizeFeature({
      ...feature, id: feature.id || uid("feature"), name: feature.name || `Feature ${index + 1}`,
      type: feature.type || "straight-channel", layerId: feature.layerId || migrated.layers[0].id,
      position: feature.position || { x: feature.x || 20, y: feature.y || 20 }, parameters: feature.parameters || feature.dimensions || {}
    }, migrated.layers[0].id));
    return migrated;
  }
  throw new Error(`Unsupported project schema version: ${input.version}.`);
}

export function normalizeProject(input) {
  if (input.schema !== PROJECT_SCHEMA) throw new Error("Unrecognized project schema.");
  const project = createProject(input.name);
  const { canvas, engineering, layers } = project;
  Object.assign(project, input, { version: PROJECT_VERSION, appVersion: APP_VERSION });
  project.stock = { ...DEFAULT_STOCK, ...input.stock };
  project.layers = Array.isArray(input.layers) && input.layers.length ? input.layers.map((layer) => ({ id: String(layer.id), name: String(layer.name || "Layer"), visible: layer.visible !== false, locked: Boolean(layer.locked) })) : layers;
  project.features = (input.features || []).map((feature) => normalizeFeature(feature, project.layers[0].id));
  project.canvas = { ...canvas, ...(input.canvas || {}) };
  project.profile = { ...DEFAULT_PROFILE, ...(input.profile || {}) };
  project.engineering = { ...engineering, ...(input.engineering || {}) };
  return project;
}

export function makeFeature(type, position, layerId) {
  const definition = COMPONENTS[type];
  if (!definition) throw new Error(`Unknown component type: ${type}`);
  const { name, ...parameters } = definition;
  const profile = type === "sketch-profile" ? { points: [[-4, -3], [4, -3], [0, 4]] } : {};
  return { id: uid("feature"), name, type, ...profile, throughAll: false, operation: ["sketch-profile", "rectangle"].includes(type) ? "boss" : "cut", position: { x: position.x, y: position.y }, rotation: 0, layerId, parameters };
}

function normalizeFeature(feature, layerId) {
  const definition = COMPONENTS[feature.type] || COMPONENTS["straight-channel"];
  const { name, ...defaults } = definition;
  if (feature.type === "sketch-profile") {
    const issue = validateOutline(feature.points);
    if (issue) throw new Error(`Invalid sketch profile. ${issue}`);
  }
  return {
    ...(feature.type === "sketch-profile" ? { points: feature.points.map(p => [...p]) } : {}),
    id: String(feature.id || uid("feature")), name: String(feature.name || name), type: COMPONENTS[feature.type] ? feature.type : "straight-channel",
    position: { x: finite(feature.position?.x, 20), y: finite(feature.position?.y, 20) }, rotation: finite(feature.rotation, 0),
    operation: feature.operation === "boss" ? "boss" : "cut",
    throughAll: feature.throughAll === true,
    layerId: String(feature.layerId || layerId), parameters: { ...defaults, ...(feature.parameters || {}) }
  };
}

function localFeatureBounds(feature) {
  if (feature.type === "sketch-profile") {
    const xs = feature.points.map(p => p[0]), ys = feature.points.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x: feature.position.x + x, y: feature.position.y + y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
  const p = feature.parameters;
  if (["inlet", "outlet", "circular-chamber"].includes(feature.type)) {
    const d = finite(p.diameter, 0); return { x: feature.position.x - d / 2, y: feature.position.y - d / 2, width: d, height: d };
  }
  const length = finite(p.length, 10), width = finite(p.width, 8);
  const stroke = Math.max(width, 3 / SCALE);
  if (feature.type === "curved-channel") {
    const rise = Math.abs(finite(p.radius, 0)) / 2;
    return {x:feature.position.x-length/2-stroke/2,y:feature.position.y-rise-stroke/2,width:length+stroke,height:rise+stroke};
  }
  if (["t-junction", "y-junction"].includes(feature.type)) return {x:feature.position.x-length/2-stroke/2,y:feature.position.y-length/4-stroke/2,width:length+stroke,height:length/2+stroke};
  if (feature.type === "serpentine") {
    const rise = Math.sqrt(3); // extrema of the rendered cubic paths, with 6 mm control offsets
    return {x:feature.position.x-length/2-stroke/2,y:feature.position.y-rise-stroke/2,width:length+stroke,height:2*rise+stroke};
  }
  return { x: feature.position.x - length / 2, y: feature.position.y - width / 2, width: length, height: width };
}

export function featureBounds(feature) {
  const origin={x:0,y:0}, b=localFeatureBounds({...feature,position:origin});
  if (["inlet","outlet","circular-chamber"].includes(feature.type)) return localFeatureBounds(feature);
  const corners=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>rotatePoint({x,y},feature.rotation));
  const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys);
  return {x:feature.position.x+x,y:feature.position.y+y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};
}

function rotatePoint(point, degrees) {
  const radians = finite(degrees, 0) * Math.PI / 180;
  const cosine = Math.cos(radians); const sine = Math.sin(radians);
  return { x: point.x * cosine - point.y * sine, y: point.x * sine + point.y * cosine };
}

export function connectionAnchors(feature) {
  const p = feature.parameters; const length = finite(p.length, 10); const width = finite(p.width, 8); const diameter = finite(p.diameter, 0);
  let local;
  if (feature.type === "sketch-profile") local = feature.points.map(([x, y], i) => ({ role: `corner ${i + 1}`, x, y }));
  else if (["inlet", "outlet"].includes(feature.type)) local = [{ role: "center", x: 0, y: 0 }];
  else if (feature.type === "circular-chamber") {
    const radius = diameter / 2; local = [{ role: "left", x: -radius, y: 0 }, { role: "right", x: radius, y: 0 }, { role: "top", x: 0, y: -radius }, { role: "bottom", x: 0, y: radius }];
  } else if (feature.type === "t-junction") local = [{ role: "left", x: -length / 2, y: -length / 4 }, { role: "right", x: length / 2, y: -length / 4 }, { role: "branch", x: 0, y: length / 4 }];
  else if (feature.type === "y-junction") local = [{ role: "stem", x: 0, y: length / 4 }, { role: "left", x: -length / 2, y: -length / 4 }, { role: "right", x: length / 2, y: -length / 4 }];
  else if (["straight-channel", "curved-channel", "serpentine", "radial-channel"].includes(feature.type)) local = [{ role: "start", x: -length / 2, y: 0 }, { role: "end", x: length / 2, y: 0 }];
  else local = [{ role: "left", x: -length / 2, y: 0 }, { role: "right", x: length / 2, y: 0 }, { role: "top", x: 0, y: -width / 2 }, { role: "bottom", x: 0, y: width / 2 }];
  return local.map((anchor) => { const rotated = rotatePoint(anchor, feature.rotation); return { ...anchor, x: feature.position.x + rotated.x, y: feature.position.y + rotated.y }; });
}

export function nearestConnection(feature, others, tolerance = CONNECTION_TOLERANCE_MM, nearTolerance = NEAR_CONNECTION_TOLERANCE_MM) {
  let nearest = null;
  for (const other of others) {
    if (!other || other.id === feature.id || other.layerId !== feature.layerId) continue;
    for (const source of connectionAnchors(feature)) for (const target of connectionAnchors(other)) {
      const distance = Math.hypot(target.x - source.x, target.y - source.y);
      if (!nearest || distance < nearest.distance) nearest = { featureId: feature.id, otherId: other.id, source, target, dx: target.x - source.x, dy: target.y - source.y, distance };
    }
  }
  if (!nearest) return null;
  nearest.state = nearest.distance <= tolerance ? "connected" : nearest.distance <= nearTolerance ? "near" : "separate";
  return nearest;
}

export function autoConnectFeature(feature, others, nearTolerance = NEAR_CONNECTION_TOLERANCE_MM) {
  const nearest = nearestConnection(feature, others, CONNECTION_TOLERANCE_MM, nearTolerance);
  if (!nearest || nearest.distance > nearTolerance) return null;
  feature.position.x += nearest.dx; feature.position.y += nearest.dy;
  return { ...nearest, correctedDistance: 0 };
}

export function validateProject(project) {
  const issues = [];
  const profile = project.profile;
  const add = (severity, ruleId, explanation, featureIds, actual, required, action) => issues.push({ severity, ruleId, explanation, featureIds, actual, required, action });
  const ports = project.features.filter((feature) => ["inlet", "outlet"].includes(feature.type));
  if (!project.features.some((feature) => feature.type === "inlet")) add("error", "FLOW_MISSING_INLET", "No inlet is present.", [], 0, 1, "Add at least one inlet.");
  if (!project.features.some((feature) => feature.type === "outlet")) add("error", "FLOW_MISSING_OUTLET", "No outlet is present.", [], 0, 1, "Add at least one outlet.");
  project.features.forEach((feature) => {
    if (!project.layers.some(layer=>layer.id===feature.layerId)) add("error","LAYER_MISSING",`${feature.name} references a missing layer.`,[feature.id],feature.layerId,"Existing layer","Assign the feature to an existing layer.");
    const p = feature.parameters;
    const dimensional = Object.entries(p).filter(([key]) => ["length", "width", "depth", "diameter", "radius"].includes(key));
    dimensional.forEach(([key, value]) => { if (!Number.isFinite(Number(value)) || Number(value) <= 0) add("error", "DIM_INVALID", `${feature.name} has an invalid ${key}.`, [feature.id], value, "> 0", `Enter a positive ${key}.`); });
    const width = Number(p.width || p.diameter);
    if (Number.isFinite(width) && width < profile.minWidth) add("warning", "MIN_FEATURE_WIDTH", `${feature.name} is narrower than the configured advisory minimum.`, [feature.id], `${width} mm`, `${profile.minWidth} mm`, "Increase width or review the fabrication profile.");
    if (p.radius && Number(p.radius) < profile.minRadius) add("warning", "MIN_INTERNAL_RADIUS", `${feature.name} has a small internal radius.`, [feature.id], `${p.radius} mm`, `${profile.minRadius} mm`, "Increase radius or document the process capability.");
    if (p.width && p.depth && Number(p.depth) > 0 && Number(p.width) / Number(p.depth) > profile.maxAspectRatio) add("warning", "ASPECT_RATIO", `${feature.name} exceeds the configured aspect-ratio advisory.`, [feature.id], (Number(p.width) / Number(p.depth)).toFixed(2), profile.maxAspectRatio, "Adjust width/depth or review process assumptions.");
    const b = featureBounds(feature);
    const edge = Math.min(b.x, b.y, project.canvas.width - b.x - b.width, project.canvas.height - b.y - b.height);
    if (edge < profile.edgeClearance) add("warning", "EDGE_CLEARANCE", `${feature.name} is close to the design boundary.`, [feature.id], `${edge.toFixed(2)} mm`, `${profile.edgeClearance} mm`, "Move the feature inward or revise the configured clearance.");
  });
  for (let i = 0; i < project.features.length; i += 1) for (let j = i + 1; j < project.features.length; j += 1) {
    if (project.features[i].layerId !== project.features[j].layerId) continue;
    const a = project.features[i], b = project.features[j], ab = featureBounds(a), bb = featureBounds(b);
    const overlapX = Math.min(ab.x + ab.width, bb.x + bb.width) - Math.max(ab.x, bb.x);
    const overlapY = Math.min(ab.y + ab.height, bb.y + bb.height) - Math.max(ab.y, bb.y);
    const anchorConnection = nearestConnection(a, [b], project.canvas.connectionTolerance, project.canvas.nearConnectionTolerance);
    const intentionalFlowConnection = anchorConnection?.state === "connected" && [a.type,b.type].some((type)=>type.includes("channel")||type.includes("junction")||type==="serpentine");
    if (overlapX > .05 && overlapY > .05 && !intentionalFlowConnection) add("warning", "FEATURE_OVERLAP", `${a.name} overlaps ${b.name}.`, [a.id, b.id], `${Math.min(overlapX, overlapY).toFixed(2)} mm`, "0 mm", "Separate features or confirm the overlap is an intentional connection.");
    else {
      const gapX=Math.max(0,Math.max(ab.x,bb.x)-Math.min(ab.x+ab.width,bb.x+bb.width));const gapY=Math.max(0,Math.max(ab.y,bb.y)-Math.min(ab.y+ab.height,bb.y+bb.height));const gap=Math.hypot(gapX,gapY);
      if(gap>0&&gap<profile.minSpacing)add("warning","MIN_FEATURE_SPACING",`${a.name} and ${b.name} are closer than the configured feature spacing.`,[a.id,b.id],`${gap.toFixed(2)} mm`,`${profile.minSpacing} mm`,"Increase spacing or review the process profile.");
      if(gap>0&&gap<profile.minWall)add("warning","MIN_WALL_THICKNESS",`The apparent wall between ${a.name} and ${b.name} is below the configured advisory.`,[a.id,b.id],`${gap.toFixed(2)} mm`,`${profile.minWall} mm`,"Increase the separation or document the intended shared wall.");
      if(["inlet","outlet"].includes(a.type)&&["inlet","outlet"].includes(b.type)&&gap<profile.portClearance)add("warning","PORT_CLEARANCE",`${a.name} and ${b.name} are close together.`,[a.id,b.id],`${gap.toFixed(2)} mm`,`${profile.portClearance} mm`,"Increase port spacing or review connector geometry.");
    }
  }
  if (ports.length === 1) add("warning", "PORT_CLEARANCE", "Only one port is defined; a complete flow path normally needs an inlet and outlet.", [ports[0].id], 1, 2, "Add the missing port.");
  project.features.filter((feature)=>feature.type.includes("channel")||feature.type.includes("junction")||feature.type==="serpentine").forEach((feature)=>{
    const nearest = nearestConnection(feature, project.features, project.canvas.connectionTolerance, project.canvas.nearConnectionTolerance);
    if (nearest?.state === "near") add("warning", "NEAR_NOT_CONNECTED", `${feature.name} is close to ${project.features.find((item)=>item.id===nearest.otherId)?.name || "another component"}, but its anchors do not meet.`, [feature.id, nearest.otherId], `${nearest.distance.toFixed(2)} mm gap`, `≤ ${project.canvas.connectionTolerance} mm`, "Use Auto-connect to close the measured anchor gap.");
    if (!nearest || nearest.state === "separate") add("warning", "DISCONNECTED_FLOW_PATH", `${feature.name} has no connected component anchor.`, [feature.id], nearest ? `${nearest.distance.toFixed(2)} mm to nearest anchor` : "No other component", `≤ ${project.canvas.connectionTolerance} mm`, `Move it within ${project.canvas.nearConnectionTolerance} mm, then use Auto-connect.`);
  });
  return issues;
}

export function engineeringEstimates(feature, inputs = {}) {
  if (!feature) return [];
  const p = feature.parameters; const w = Number(p.width); const h = Number(p.depth); const length = Number(p.length);
  if (![w, h, length].every((value) => Number.isFinite(value) && value > 0)) return [{ key: "status", label: "Not calculated", value: "Missing positive width, depth, or length", unit: "", method: "Input completeness check", warning: true }];
  const wm = w / 1000, hm = h / 1000, lm = length / 1000;
  const dh = 2 * wm * hm / (wm + hm); const volume = wm * hm * lm;
  const results = [
    { key: "hydraulicDiameter", label: "Hydraulic diameter", value: dh * 1000, unit: "mm", method: "Dh = 2wh/(w+h)" },
    { key: "volume", label: "Internal volume", value: volume * 1e9, unit: "µL", method: "Rectangular prism, V = w·h·L" }
  ];
  const rho = Number(inputs.densityKgM3), mu = Number(inputs.viscosityPaS);
  if (!(mu > 0)) return results.concat({ key: "fluid", label: "Not calculated", value: "Viscosity required", unit: "", method: "Flow / pressure estimates", warning: true });
  const alpha = Math.min(hm, wm) / Math.max(hm, wm);
  const correction = Math.max(1 - .63 * alpha, .1);
  const resistance = 12 * mu * lm / (Math.max(wm, hm) * Math.pow(Math.min(wm, hm), 3) * correction);
  const pressureDriven = inputs.inputMode === "pressure";
  const inletPressure = Number(inputs.inletPressureKPa); const outletPressure = Number(inputs.outletPressureKPa || 0);
  let q = Number(inputs.flowRateUlMin) * 1e-9 / 60;
  if (pressureDriven) {
    const pressurePa = (inletPressure - outletPressure) * 1000;
    if (!(pressurePa > 0)) return results.concat({ key: "pressureInput", label: "Not calculated", value: "Inlet pressure must exceed outlet pressure", unit: "", method: "Pressure-driven flow", warning: true });
    q = pressurePa / resistance;
  }
  if (!(q > 0)) return results.concat({ key: "flow", label: "Not calculated", value: "Positive flow rate required", unit: "", method: "Flow-driven estimates", warning: true });
  const area = wm * hm, velocity = q / area; const pressureDropPa = resistance * q;
  results.push(
    { key: "flowRate", label: pressureDriven ? "Calculated flow rate" : "Inlet flow rate", value: q * 60 * 1e9, unit: "µL/min", method: pressureDriven ? "Q = ΔP/R" : "User inlet condition" },
    { key: "velocity", label: "Mean velocity", value: velocity * 1000, unit: "mm/s", method: "v = Q/(w·h)" },
    { key: "residence", label: "Residence time", value: volume / q, unit: "s", method: "t = V/Q" },
    { key: "resistance", label: "Hydraulic resistance", value: resistance, unit: "Pa·s/m³", method: "Rectangular-channel approximation" },
    { key: "pressure", label: pressureDriven ? "Applied pressure drop" : "Required pressure drop", value: pressureDropPa / 1000, unit: "kPa", method: "ΔP = RQ", warning: true },
    { key: "shearRate", label: "Wall shear-rate estimate", value: 6 * velocity / Math.min(wm, hm), unit: "s⁻¹", method: "γ̇ ≈ 6v/h (parallel-plate estimate)", warning: true },
    { key: "wallShear", label: "Wall shear-stress estimate", value: mu * 6 * velocity / Math.min(wm, hm), unit: "Pa", method: "τ ≈ µγ̇", warning: true }
  );
  if (rho > 0) results.push({ key: "reynolds", label: "Reynolds number", value: rho * velocity * dh / mu, unit: "", method: "Re = ρvDh/µ" });
  else results.push({ key: "density", label: "Reynolds number", value: "Density required", unit: "", method: "Re = ρvDh/µ", warning: true });
  const diffusivity = Number(inputs.diffusivityUm2S) * 1e-12;
  if (diffusivity > 0) results.push({ key: "peclet", label: "Péclet number", value: velocity * dh / diffusivity, unit: "", method: "Pe = vDh/D" });
  const surfaceTension = Number(inputs.surfaceTensionMnM) / 1000;
  if (surfaceTension > 0) results.push({ key: "capillary", label: "Capillary number", value: mu * velocity / surfaceTension, unit: "", method: "Ca = µv/γ" });
  return results;
}

function uid(prefix) { return `${prefix}-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`; }
function finite(value, fallback) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }

if (typeof document !== "undefined") mountToolAccount("modeler").then(init);

function init(accountId) {
  const requestedDemo = new URLSearchParams(location.search).get("demo");
  const examples = {channel:createChannelDemo, serpentine:createSerpentineDemo, fixture:createFixtureDemo};
  const demo = Object.hasOwn(examples, requestedDemo) ? requestedDemo : null;
  const projectKey = accountId ? GUEST_STORAGE_KEY + ":" + accountId : GUEST_STORAGE_KEY;
  const STORAGE_KEY = demo ? projectKey + ":" + demo + "-demo" : projectKey;
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("/modeler/sw.js").catch(() => {});
  setupTabs();
  document.querySelector("#modeler-leave").addEventListener("click",()=>{
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(project));}catch{if(!confirm("Storage is unavailable. Download native JSON first to keep this design. Leave anyway?"))return;}location.href="/tools.html";
  });

  let project = demo ? examples[demo]() : recoverProject(); let selected = new Set(); let activeType = null; let history = []; let future = []; let dragging = null;
  const canvas = document.querySelector("#design-canvas"); const geometry = document.querySelector("#geometry-layer"); const selectionLayer = document.querySelector("#selection-layer");
  let sketchPoints = [];
  const sketchActions = document.querySelector("#sketch-actions");
  const projectTree = document.querySelector("#project-tree"); const inspector = document.querySelector("#inspector-body");
  const projectName = document.querySelector("#project-name"); const exportDialog = document.querySelector("#export-dialog");
  document.querySelector('[data-action="labops"]').addEventListener("click", () => {
    exportJSON();
    window.open("https://labops.microcdlabs.com/app/engineering-handoff", "_blank", "noopener,noreferrer");
    toast("Design snapshot downloaded. Select it in LabOps to finish the handoff.");
  });
  bindDialog(exportDialog, [document.querySelector('[data-action="export"]')]);
  document.querySelector(".version").textContent = `v${APP_VERSION}`;

  const solid = attachSolidWorkspace({
    getProject: () => project,
    getSelection: () => selected,
    selectFeature: id => { selected = new Set(id ? [id] : []); render(); },
    changeStock: (key, value) => mutate(() => { project.stock[key] = value; }, "Stock updated"),
    onStlExport: () => {
      if (demo !== "channel") return;
      const link = document.querySelector("#demo-review-link");
      const url = new URL(link.href);
      url.searchParams.set("utm_content", "after_stl_export");
      link.href = url.href;
    },
    loadExample: () => runAction("example")
  });

  attachLayoutAssistant({
    getProject: () => project, getSelection: () => selected, components: COMPONENTS, makeFeature,
    apply(candidate, ids) {
      mutate(() => { project.features = candidate.features; selected = new Set(ids); }, "AI proposal applied");
    }
  });
  attachWellPattern({
    getProject: () => project,
    makeFeature,
    apply(features) {
      const layer = project.layers.find(item => item.visible && !item.locked);
      if (!layer) throw new Error("Show and unlock a layer before adding wells.");
      mutate(() => {
        features.forEach(feature => { feature.layerId = layer.id; });
        project.features.push(...features);
        selected = new Set(features.map(feature => feature.id));
      }, `${features.length} wells added`);
    }
  });

  function recoverProject() {
    try { const saved = localStorage.getItem(STORAGE_KEY); return saved ? migrateProject(JSON.parse(saved)) : createProject(); }
    catch { return createProject(); }
  }
  function snapshot() { history.push(JSON.stringify(project)); if (history.length > 80) history.shift(); future = []; }
  function commit(message) { project.appVersion = APP_VERSION; project.updatedAt = new Date().toISOString(); try {localStorage.setItem(STORAGE_KEY,JSON.stringify(project)); document.querySelector("#save-state").textContent="Autosaved just now";} catch {document.querySelector("#save-state").textContent="Not saved — download JSON";toast("Storage unavailable. Download native JSON before leaving.","error");} updateHistoryButtons(); render(); if (message) toast(message); }
  function mutate(action, message) { snapshot(); action(); commit(message); }
  function updateHistoryButtons() { document.querySelector('[data-action="undo"]').disabled = !history.length; document.querySelector('[data-action="redo"]').disabled = !future.length; }
  function currentLayer() { return project.layers.find((layer) => !layer.locked) || project.layers[0]; }
  function snap(value) { return project.canvas.snap ? Math.round(value / project.canvas.grid) * project.canvas.grid : value; }
  function svgPoint(event) { const point = canvas.createSVGPoint(); point.x = event.clientX; point.y = event.clientY; const transformed = point.matrixTransform(canvas.getScreenCTM().inverse()); return { x: snap(transformed.x / SCALE), y: snap(transformed.y / SCALE) }; }

  const dimensionLayer = document.querySelector("#sketch-dimensions");
  const dimensionForm = document.querySelector("#dimension-form");
  const dimensionDialog = dimensionForm.closest("dialog");
  bindDialog(dimensionDialog, []);
  let editedDimension;
  function refreshDimensions() {
    const features = activeType === "dimension" ? [...selected].map(id => project.features.find(f => f.id === id))
      .filter(f => f && project.layers.some(l => l.id === f.layerId && l.visible)) : [];
    if (features.length === 2) drawDistance(dimensionLayer, features[0], features[1], SCALE, edit);
    else drawDimensions(dimensionLayer, features.length === 1 ? features[0] : null, SCALE, edit);
    function edit(f,key,value,reference) {
      if (project.layers.find(l => l.id === f.layerId)?.locked) { toast("Unlock the layer to edit this dimension.", "error"); return; }
      editedDimension = {f,key,reference};
      dimensionForm.querySelector("h2").textContent = "Edit " + key + " · " + f.name;
      dimensionForm.elements.size.value = value;
      dimensionDialog.showModal();
      dimensionForm.elements.size.select();
    }
  }
  dimensionForm.addEventListener("submit", event => {
    event.preventDefault();
    const value = dimensionForm.elements.size.valueAsNumber;
    if (!(value > 0) || !Number.isFinite(value)) { toast("Enter a positive dimension.", "error"); return; }
    const {f,key,reference} = editedDimension;
    mutate(() => reference ? moveToDistance(reference,f,value) : resizeFeature(f,key,value), "Sketch dimension updated");
    dimensionDialog.close();
  });
  function render() {
    projectName.value = project.name; document.querySelector("#grid-size").value = String(project.canvas.grid); document.querySelector("#snap-enabled").checked = project.canvas.snap;
    geometry.replaceChildren(...project.features.map(renderFeature)); renderConnectionGuide();
    renderTree(); renderInspector(); renderIssues(); renderEstimates();
    document.querySelectorAll("[data-solid-operation]").forEach(button => {
      const editable = project.features.some(f => selected.has(f.id) && project.layers.some(l => l.id === f.layerId && !l.locked));
      button.disabled = !editable;
    });
    drawSketch();
    refreshDimensions();
    solid.sync();
    document.querySelector("#selection-count").textContent = selected.size ? `${selected.size} selected` : "None";
    document.querySelectorAll('[data-action="duplicate"],[data-action="mirror"],[data-action="pattern"],[data-action="delete"]').forEach((button) => { button.disabled = !selected.size; });
  }

  function selectedConnection() {
    if (selected.size !== 1) return null;
    const feature = project.features.find((item) => selected.has(item.id));
    return feature ? { feature, nearest: nearestConnection(feature, project.features, project.canvas.connectionTolerance, project.canvas.nearConnectionTolerance) } : null;
  }

  function renderConnectionGuide() {
    selectionLayer.replaceChildren();
    const status = document.querySelector("#connection-status"); const autoButton = document.querySelector('[data-action="auto-connect"]'); const connection = selectedConnection();
    const connectedTolerance=project.canvas.connectionTolerance;const nearTolerance=project.canvas.nearConnectionTolerance;
    document.querySelector("#connected-threshold").textContent=`Connected ≤ ${formatNumber(connectedTolerance)} mm`;
    document.querySelector("#near-threshold").textContent=`Near: ${formatNumber(connectedTolerance)}–${formatNumber(nearTolerance)} mm`;
    document.querySelector("#separate-threshold").textContent=`Separate > ${formatNumber(nearTolerance)} mm`;
    autoButton.disabled = true; status.removeAttribute("data-state");
    if (!connection) { status.textContent = selected.size > 1 ? "Select one component to check its connection" : "Select a component to check its connection"; return; }
    const { nearest } = connection;
    if (!nearest) { status.dataset.state = "separate"; status.textContent = "No other component on this layer"; return; }
    const labels = { connected: "Connected", near: "Near, not connected", separate: "Not connected" };
    status.dataset.state = nearest.state; status.textContent = `${labels[nearest.state]} · ${nearest.distance.toFixed(2)} mm anchor gap`;
    autoButton.disabled = nearest.state !== "near";
    const ns = "http://www.w3.org/2000/svg"; const line = document.createElementNS(ns, "line");
    line.setAttribute("x1", nearest.source.x * SCALE); line.setAttribute("y1", nearest.source.y * SCALE); line.setAttribute("x2", nearest.target.x * SCALE); line.setAttribute("y2", nearest.target.y * SCALE); line.classList.add("connection-guide", `connection-guide--${nearest.state}`);
    const anchors = [nearest.source, nearest.target].map((point) => { const circle = document.createElementNS(ns, "circle"); circle.setAttribute("cx", point.x * SCALE); circle.setAttribute("cy", point.y * SCALE); circle.setAttribute("r", "5"); circle.classList.add("connection-anchor", `connection-anchor--${nearest.state}`); return circle; });
    selectionLayer.append(line, ...anchors);
  }

  function renderFeature(feature) {
    const layer = project.layers.find((item) => item.id === feature.layerId); const p = feature.parameters; const ns = "http://www.w3.org/2000/svg";
    const group = document.createElementNS(ns, "g"); group.dataset.id = feature.id; group.setAttribute("transform", `translate(${feature.position.x * SCALE} ${feature.position.y * SCALE}) rotate(${feature.rotation || 0})`); if (!layer?.visible) group.setAttribute("display", "none");
    const paths = channelPaths(feature);
    let shape;
    if (feature.type === "sketch-profile") {
      shape = document.createElementNS(ns, "polygon");
      shape.setAttribute("points", feature.points.map(([x, y]) => `${x * SCALE},${y * SCALE}`).join(" "));
    }
    else if (["inlet", "outlet", "circular-chamber"].includes(feature.type)) { shape = document.createElementNS(ns, "circle"); shape.setAttribute("r", String(p.diameter * SCALE / 2)); shape.classList.add("port"); }
    else if (paths) {
      shape = document.createElementNS(ns, "path");
      shape.setAttribute("d", paths.map(path => path.map(([x, y], i) => `${i ? "L" : "M"} ${x * SCALE} ${y * SCALE}`).join(" ")).join(" "));
      shape.classList.add("feature-line");
      shape.style.strokeWidth = String(Number(p.width) * SCALE);
    }
    else { shape = document.createElementNS(ns, "rect"); const b=localFeatureBounds({ ...feature, position:{x:0,y:0} }); shape.setAttribute("x", String(b.x*SCALE)); shape.setAttribute("y", String(b.y*SCALE)); shape.setAttribute("width", String(b.width*SCALE)); shape.setAttribute("height", String(b.height*SCALE)); shape.setAttribute("rx", String(sketchCornerRadius(feature.type, feature.operation, p) * SCALE)); }
    shape.classList.add("feature-shape"); if (selected.has(feature.id)) shape.classList.add("is-selected");
    shape.setAttribute("tabindex", "0"); shape.setAttribute("role", "button"); shape.setAttribute("aria-label", feature.name);
    group.append(shape); return group;
  }

  function renderTree() {
    projectTree.innerHTML = project.layers.map((layer) => `<section class="tree-layer"><div class="tree-layer__head"><button class="tree-icon" data-layer-visible="${layer.id}" aria-label="${layer.visible?'Hide':'Show'} ${escapeHtml(layer.name)}">${layer.visible?'◉':'○'}</button><span>${escapeHtml(layer.name)}</span><button class="tree-icon" data-layer-lock="${layer.id}" aria-label="${layer.locked?'Unlock':'Lock'} ${escapeHtml(layer.name)}">${layer.locked?'🔒':'🔓'}</button></div>${project.features.filter((f)=>f.layerId===layer.id).map((feature)=>`<button class="tree-feature" role="treeitem" aria-selected="${selected.has(feature.id)}" data-select="${feature.id}"><span>${symbolFor(feature.type)}</span><span>${escapeHtml(feature.name)}</span><small>${escapeHtml(feature.type)}</small></button>`).join("") || '<div class="empty-state">No features</div>'}</section>`).join("");
  }
  function renderInspector() {
    const features = project.features.filter((feature) => selected.has(feature.id));
    if (features.length !== 1) { inspector.innerHTML = `<div class="empty-state">${features.length ? "Multiple features selected. Use toolbar commands for group operations." : "Select a feature to edit dimensions and parameters."}</div>`; return; }
    const feature = features[0]; const fields = Object.entries(feature.parameters).map(([key,value]) => `<label class="field">${labelize(key)} <input data-param="${key}" ${key === "depth" && feature.operation === "cut" && feature.throughAll ? "disabled" : ""} type="number" step="0.01" value="${Number(value)}"><span class="help">${["turns","angle"].includes(key) ? (key === "angle" ? "degrees" : "count") : project.units}</span></label>`).join("");
    const vertices = feature.type === "sketch-profile" ? `<details class="sketch-vertices"><summary>Edit corners (local mm)</summary>${feature.points.map((point, i) => `<div class="field-row">${point.map((v, a) => `<label class="field">${i + 1} · ${a ? "Y" : "X"}<input type="number" step="any" data-vertex="${i}" data-axis="${a}" value="${v}"></label>`).join("")}</div>`).join("")}</details>` : "";
    const b=featureBounds(feature),depth=Number(feature.parameters.depth)||0,area=b.width*b.height,volume=area*depth;
    inspector.innerHTML = `<section class="inspector-section"><h3>Identity</h3><label class="field">Name<input data-feature-field="name" value="${escapeHtml(feature.name)}"></label><label class="field">Type<input value="${escapeHtml(feature.type)}" disabled></label><label class="field">Layer<select data-feature-field="layerId">${project.layers.map((l)=>`<option value="${l.id}" ${l.id===feature.layerId?'selected':''}>${escapeHtml(l.name)}</option>`).join("")}</select></label></section><section class="inspector-section"><h3>Position</h3><div class="field-row"><label class="field">X<input data-position="x" type="number" step="0.1" value="${feature.position.x}"></label><label class="field">Y<input data-position="y" type="number" step="0.1" value="${feature.position.y}"></label></div><label class="field">Rotation<input data-feature-field="rotation" type="number" step="1" value="${feature.rotation}"><span class="help">degrees</span></label></section><section class="inspector-section"><h3>Dimensions</h3>${fields}<label class="field">Solid operation<select data-feature-field="operation"><option value="cut" ${feature.operation !== "boss" ? "selected" : ""}>Extruded cut</option><option value="boss" ${feature.operation === "boss" ? "selected" : ""}>Extruded boss</option></select></label>${feature.operation === "cut" ? `<label class="field">Cut end condition<select data-cut-end><option value="blind">Blind</option><option value="through" ${feature.throughAll ? "selected" : ""}>Through all</option></select></label>` : ""}${vertices}</section><section class="inspector-section"><h3>Measurements</h3><p>Length: ${formatNumber(feature.parameters.length||b.width)} mm<br>Diameter: ${feature.parameters.diameter?`${formatNumber(feature.parameters.diameter)} mm`:"Not applicable"}<br>Bounding-box area: ${formatNumber(area)} mm²<br>Bounding volume: ${depth>0?`${formatNumber(volume)} µL`:"Not calculated — depth required"}</p></section>`;
  }
  function drawSketch() {
    const g = document.querySelector("#sketch-overlay");
    g.replaceChildren();
    sketchActions.hidden = activeType !== "sketch-profile";
    document.querySelector("#finish-sketch").disabled = sketchPoints.length < 3;
    if (!sketchPoints.length) return;
    const ns = "http://www.w3.org/2000/svg";
    const line = document.createElementNS(ns, "polyline");
    line.setAttribute("points", sketchPoints.map(([x,y]) => `${x*SCALE},${y*SCALE}`).join(" "));
    g.append(line);
    sketchPoints.forEach(([x, y], i) => {
      const point = document.createElementNS(ns, "circle");
      point.setAttribute("cx", x*SCALE); point.setAttribute("cy", y*SCALE);
      point.setAttribute("r", i ? 3 : 5); g.append(point);
    });
  }
  function finishSketch() {
    const issue = validateOutline(sketchPoints), layer = currentLayer();
    if (issue || layer.locked || !layer.visible) { toast(issue || "Choose a visible, unlocked layer.", "error"); return; }
    const center = [0,1].map(axis => sketchPoints.reduce((sum,p) => sum + p[axis], 0) / sketchPoints.length);
    const profile = makeFeature("sketch-profile", {x:center[0], y:center[1]}, layer.id);
    profile.points = sketchPoints.map(([x,y]) => [x-center[0], y-center[1]]);
    document.querySelector('[data-tool="select"]').click();
    mutate(() => { project.features.push(profile); selected = new Set([profile.id]); }, "Closed profile added");
  }
  document.querySelector("#finish-sketch").addEventListener("click", finishSketch);
  document.querySelector("#cancel-sketch").addEventListener("click", () => document.querySelector('[data-tool="select"]').click());
  function renderIssues() {
    document.querySelectorAll("[data-profile]").forEach(input=>input.value=project.profile[input.dataset.profile]);
    document.querySelectorAll("[data-canvas]").forEach(input=>input.value=project.canvas[input.dataset.canvas]);
    if (!project.features.length) {
     document.querySelector("#issue-count").textContent="Start here";
     document.querySelector("#issues").innerHTML='<div class="empty-state"><strong>Start a flow path.</strong><span>Add an inlet, channel, and outlet, or use the optional example. Connection and geometry checks begin when features exist.</span><button type="button" class="button" id="empty-example">Load illustrative example</button></div>';
     document.querySelector("#empty-example").addEventListener("click",()=>runAction("example")); return;
    }
    const issues = validateProject(project); document.querySelector("#issue-count").textContent = String(issues.length);
    document.querySelectorAll("[data-profile]").forEach((input)=>{input.value=project.profile[input.dataset.profile]});
    document.querySelectorAll("[data-canvas]").forEach((input)=>{input.value=project.canvas[input.dataset.canvas]});
    document.querySelector("#issues").innerHTML = issues.length ? issues.map((issue,index)=>`<div class="issue"><span class="status-badge status-badge--${issue.severity==='error'?'error':'warn'}">${issue.severity}</span><span><strong>${issue.ruleId}</strong> — ${escapeHtml(issue.explanation)}<br><small>Actual: ${escapeHtml(issue.actual)} · Target: ${escapeHtml(issue.required)} · ${escapeHtml(issue.action)}</small></span><span class="issue-actions"><button data-issue-focus="${index}">Focus</button>${issue.ruleId === "NEAR_NOT_CONNECTED" ? `<button class="issue-fix" data-issue-fix="${index}">Fix now</button>` : ""}</span></div>`).join("") : '<div class="empty-state"><span class="status-badge status-badge--ok">No advisory issues</span><span>All configured checks pass. This is not manufacturing validation.</span></div>';
    document.querySelectorAll("[data-issue-focus]").forEach((button)=>button.addEventListener("click",()=>{ const issue=issues[Number(button.dataset.issueFocus)]; selected=new Set(issue.featureIds); render(); }));
    document.querySelectorAll("[data-issue-fix]").forEach((button)=>button.addEventListener("click",()=>{ const issue=issues[Number(button.dataset.issueFix)]; const feature=project.features.find((item)=>item.id===issue.featureIds[0]); if(!feature)return; mutate(()=>{autoConnectFeature(feature,project.features,project.canvas.nearConnectionTolerance);selected=new Set([feature.id]);},"Near-miss corrected and anchors connected"); }));
  }
  function renderEstimates() {
    const feature = project.features.find((item)=>selected.has(item.id)); const results=engineeringEstimates(feature,project.engineering);
    const pressureMode = project.engineering.inputMode === "pressure";
    document.querySelector("#estimates").innerHTML = `<div class="estimate-inputs"><label class="field">Inlet control<select data-engineering="inputMode"><option value="flow" ${pressureMode?'':'selected'}>Flow rate</option><option value="pressure" ${pressureMode?'selected':''}>Pressure</option></select></label>${pressureMode?`<label class="field">Inlet pressure (kPa)<input data-engineering="inletPressureKPa" type="number" step="0.1" value="${project.engineering.inletPressureKPa}"></label><label class="field">Outlet pressure (kPa)<input data-engineering="outletPressureKPa" type="number" step="0.1" value="${project.engineering.outletPressureKPa}"></label>`:`<label class="field">Inlet flow rate (µL/min)<input data-engineering="flowRateUlMin" type="number" step="0.1" value="${project.engineering.flowRateUlMin}"></label>`}<label class="field">Density (kg/m³)<input data-engineering="densityKgM3" type="number" step="1" value="${project.engineering.densityKgM3}"></label><label class="field">Viscosity (Pa·s)<input data-engineering="viscosityPaS" type="number" step="0.0001" value="${project.engineering.viscosityPaS}"></label><label class="field">Diffusivity (µm²/s, optional)<input data-engineering="diffusivityUm2S" type="number" step="1" value="${project.engineering.diffusivityUm2S}"></label><label class="field">Surface tension (mN/m, optional)<input data-engineering="surfaceTensionMnM" type="number" step="0.1" value="${project.engineering.surfaceTensionMnM}"></label><p class="estimate-note">Calculations use the selected rectangular channel and inlet conditions. Pressure, shear, and transport values are reduced-order research estimates; verify with the complete network and fabrication geometry.</p></div><div class="estimate-grid">${results.map((result)=>`<div class="estimate"><span>${result.label}</span><strong>${typeof result.value==='number'?formatNumber(result.value):escapeHtml(result.value)} ${result.unit}</strong><small>${result.method}${result.warning?' · Review assumptions':''}</small></div>`).join("") || '<div class="empty-state">Select a channel with valid width, depth, and length.</div>'}</div>`;
  }

  document.addEventListener("click", (event) => {
    const dimensionButton = event.target.closest("[data-tool=dimension]");
    if (dimensionButton) {
      document.querySelector('[aria-controls="canvas-2d"]').click();
      activeType = "dimension"; sketchPoints = []; drawSketch();
      document.querySelectorAll(".tool").forEach(b => b.classList.toggle("is-active", b === dimensionButton));
      document.querySelector("#active-tool").textContent = "Select a feature · Shift-click another for spacing";
      refreshDimensions(); return;
    }
    const componentButton=event.target.closest("[data-component]"); if(componentButton){document.querySelector('[aria-controls="canvas-2d"]').click();activeType=componentButton.dataset.component;sketchPoints=[];drawSketch();refreshDimensions();document.querySelectorAll(".tool").forEach((b)=>b.classList.toggle("is-active",b===componentButton));document.querySelector("#active-tool").textContent=activeType === "sketch-profile" ? "Click sketch corners" : `Place ${COMPONENTS[activeType].name}`;return;}
    const selectButton=event.target.closest("[data-tool=select]"); if(selectButton){activeType=null;sketchPoints=[];drawSketch();refreshDimensions();document.querySelectorAll(".tool").forEach((b)=>b.classList.toggle("is-active",b===selectButton));document.querySelector("#active-tool").textContent="Select";}
    const treeSelection=event.target.closest("[data-select]"); if(treeSelection){selected=new Set([treeSelection.dataset.select]);render();}
    const visibility=event.target.closest("[data-layer-visible]"); if(visibility) mutate(()=>{const l=project.layers.find(x=>x.id===visibility.dataset.layerVisible);l.visible=!l.visible;},"Layer visibility updated");
    const lock=event.target.closest("[data-layer-lock]"); if(lock) mutate(()=>{const l=project.layers.find(x=>x.id===lock.dataset.layerLock);l.locked=!l.locked;},"Layer lock updated");
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (activeType === "dimension") {
      if (dimensionLayer.contains(event.target)) return;
      const feature = event.target.closest("[data-id]");
      if (event.shiftKey && feature && selected.size === 1) selected.add(feature.dataset.id);
      else selected = new Set(feature ? [feature.dataset.id] : []);
      render(); return;
    }
    if (activeType === "sketch-profile") {
      const {x, y} = svgPoint(event);
      if (sketchPoints.length >= 3 && Math.hypot(x-sketchPoints[0][0], y-sketchPoints[0][1]) < Math.max(.3, project.canvas.grid)) { finishSketch(); return; }
      sketchPoints.push([x,y]); drawSketch(); return;
    }
    const featureEl=event.target.closest("[data-id]");
    if(activeType && !featureEl){const layer=currentLayer();if(layer.locked){toast("Unlock a layer before placing features.","error");return;}const point=svgPoint(event);mutate(()=>{const feature=makeFeature(activeType,point,layer.id);project.features.push(feature);selected=new Set([feature.id]);},`${COMPONENTS[activeType].name} added`);return;}
    if(featureEl){const id=featureEl.dataset.id;if(event.shiftKey){selected.has(id)?selected.delete(id):selected.add(id);}else if(!selected.has(id))selected=new Set([id]);const feature=project.features.find(x=>x.id===id);const layer=project.layers.find(x=>x.id===feature.layerId);if(!layer.locked){snapshot();dragging={start:svgPoint(event),positions:new Map(project.features.filter(x=>selected.has(x.id)).map(x=>[x.id,{...x.position}]))};canvas.setPointerCapture(event.pointerId);}render();}
    else if(!activeType){selected.clear();render();}
  });
  canvas.addEventListener("pointermove",(event)=>{if(!dragging)return;const point=svgPoint(event);const dx=point.x-dragging.start.x,dy=point.y-dragging.start.y;project.features.forEach((f)=>{const start=dragging.positions.get(f.id);if(start){f.position.x=snap(start.x+dx);f.position.y=snap(start.y+dy);}});render();});
  canvas.addEventListener("pointerup",()=>{if(dragging){dragging=null;commit("Feature position updated");}});
  document.addEventListener("change",(event)=>{
    if(event.target===projectName){mutate(()=>project.name=event.target.value.trim()||"Untitled project","Project renamed");return;}
    if(event.target.id==="grid-size"){mutate(()=>project.canvas.grid=Number(event.target.value),"Grid updated");return;}
    if(event.target.id==="snap-enabled"){mutate(()=>project.canvas.snap=event.target.checked,"Snapping updated");return;}
    if(event.target.dataset.profile){mutate(()=>{project.profile[event.target.dataset.profile]=Number(event.target.value);project.profile.name="Custom";},"Advisory profile updated");return;}
    if(event.target.dataset.canvas){const key=event.target.dataset.canvas;const value=Number(event.target.value);if(!(value>0)){toast("Connection distances must be positive.","error");render();return;}mutate(()=>{project.canvas[key]=key==="nearConnectionTolerance"?Math.max(value,project.canvas.connectionTolerance):Math.min(value,project.canvas.nearConnectionTolerance);},"Connection guidance updated");return;}
    if(event.target.id==="profile-preset"){const preset=PROFILES[event.target.value];if(preset)mutate(()=>project.profile={...preset},"Fabrication starting defaults loaded");return;}
    const feature=project.features.find(x=>selected.has(x.id)); if(!feature)return;
    if (event.target.hasAttribute("data-vertex") && feature.type === "sketch-profile") {
      const points = feature.points.map(p => [...p]);
      points[Number(event.target.dataset.vertex)][Number(event.target.dataset.axis)] = event.target.valueAsNumber;
      const issue = validateOutline(points);
      if (issue) { toast(issue, "error"); renderInspector(); return; }
      mutate(() => { feature.points = points; }, "Sketch corner updated"); return;
    }
    if(event.target.hasAttribute("data-cut-end")) mutate(()=>feature.throughAll=event.target.value==="through","Cut end condition updated");
    if(event.target.dataset.param) mutate(()=>feature.parameters[event.target.dataset.param]=Number(event.target.value),"Dimension updated");
    if(event.target.dataset.position) mutate(()=>feature.position[event.target.dataset.position]=Number(event.target.value),"Position updated");
    if(event.target.dataset.featureField) mutate(()=>feature[event.target.dataset.featureField]=event.target.type==="number"?Number(event.target.value):event.target.value,"Property updated");
    if(event.target.dataset.engineering) mutate(()=>project.engineering[event.target.dataset.engineering]=event.target.value);
  });
  document.addEventListener("keydown",(event)=>{if(document.querySelector("dialog[open]"))return;if(["INPUT","TEXTAREA","SELECT"].includes(event.target.tagName))return;if(event.key==="Enter" && activeType==="sketch-profile" && !document.querySelector("#canvas-2d").hidden){event.preventDefault();finishSketch();return;}if(event.key==="Escape"){activeType=null;selected.clear();document.querySelector('[data-tool="select"]').click();render();}if((event.key==="Delete"||event.key==="Backspace")&&selected.size)runAction("delete");if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="z"){event.preventDefault();runAction(event.shiftKey?"redo":"undo");}});
  document.querySelectorAll("[data-action]").forEach((button)=>button.addEventListener("click",()=>runAction(button.dataset.action)));
  document.querySelectorAll("[data-solid-operation]").forEach(button => button.addEventListener("click", () => {
    const mode = button.dataset.solidOperation;
    mutate(() => {
      for (const feature of project.features) {
        if (!selected.has(feature.id) || project.layers.find(l => l.id === feature.layerId)?.locked) continue;
        feature.operation = mode === "boss" ? "boss" : "cut";
        feature.throughAll = mode === "through";
      }
    }, button.textContent + " applied");
  }));
  const patternForm = document.querySelector("#pattern-form");
  bindDialog(patternForm.closest("dialog"), []);
  patternForm.elements.kind.addEventListener("change", () => {
    for (const type of ["linear", "circular"]) {
      const fields = patternForm.querySelector(`[data-${type}-pattern]`);
      fields.disabled = fields.hidden = patternForm.elements.kind.value !== type;
    }
  });
  patternForm.addEventListener("submit", event => {
    event.preventDefault();
    const fields = patternForm.elements;
    const circular = fields.kind.value === "circular";
    const angle = fields.angle.valueAsNumber, dx = fields.dx.valueAsNumber, dy = fields.dy.valueAsNumber;
    if (circular ? angle % 360 === 0 : dx === 0 && dy === 0) { toast("Enter a nonzero pattern step.", "error"); return; }
    const cx = fields.cx.valueAsNumber, cy = fields.cy.valueAsNumber;
    const sources = project.features.filter(f => selected.has(f.id) && !project.layers.find(l => l.id === f.layerId)?.locked);
    if (!sources.length) { toast("Unlock the source layer to create a pattern.", "error"); return; }
    mutate(() => {
      const copies = [];
      for (const feature of sources) {
        for (let i = 1; i < fields.instances.valueAsNumber; i++) {
          const copy = structuredClone(feature);
          copy.id = uid("feature");
          copy.name = `${feature.name} ${i + 1}`;
          if (circular) {
            const offset = rotatePoint({x: feature.position.x - cx, y: feature.position.y - cy}, i * angle);
            copy.position = {x: cx + offset.x, y: cy + offset.y};
            copy.rotation += i * angle;
          } else {
            copy.position.x += i * dx;
            copy.position.y += i * dy;
          }
          copies.push(copy);
        }
      }
      project.features.push(...copies);
      selected = new Set(copies.map(f => f.id));
    }, "Feature pattern created");
    patternForm.closest("dialog").close();
  });
  function runAction(action){
    if (["new","example","undo","redo","open","import"].includes(action) && activeType === "sketch-profile") document.querySelector('[data-tool="select"]').click();
    if(action==="example"&&(!project.features.length||confirm("Replace this design with an illustrative example? Download native JSON first to keep a copy."))){snapshot();project=createExampleProject();selected.clear();commit("Illustrative example loaded — not fabrication-ready");}

    if(action==="new"&&confirm("Start a new project? Download the current project first if needed.")){history=[];future=[];selected.clear();project=createProject();commit("New project created");}
    if(action==="open"||action==="import")document.querySelector("#project-file").click();
    if(action==="save")exportJSON();
    if(action==="undo"&&history.length){future.push(JSON.stringify(project));project=normalizeProject(JSON.parse(history.pop()));selected.clear();commit("Undid last change");}
    if(action==="redo"&&future.length){history.push(JSON.stringify(project));project=normalizeProject(JSON.parse(future.pop()));selected.clear();commit("Redid change");}
    if(action==="delete")mutate(()=>{project.features=project.features.filter(x=>!selected.has(x.id));selected.clear();},"Selected features deleted");
    if(action==="duplicate")mutate(()=>{const copies=project.features.filter(x=>selected.has(x.id)).map(x=>({...structuredClone(x),id:uid("feature"),name:`${x.name} copy`,position:{x:x.position.x+3,y:x.position.y+3}}));project.features.push(...copies);selected=new Set(copies.map(x=>x.id));},"Features duplicated");
    if(action==="mirror")mutate(()=>{project.features.filter(x=>selected.has(x.id)).forEach(x=>{x.position.x=project.canvas.width-x.position.x;x.rotation=(360-x.rotation)%360;});},"Features mirrored across vertical centerline");
    if(action==="pattern" && selected.size) {
      patternForm.elements.cx.value = project.canvas.width / 2;
      patternForm.elements.cy.value = project.canvas.height / 2;
      patternForm.closest("dialog").showModal();
    }
    if(action==="auto-connect"){const connection=selectedConnection();if(connection?.nearest?.state==="near")mutate(()=>{autoConnectFeature(connection.feature,project.features,project.canvas.nearConnectionTolerance);selected=new Set([connection.feature.id]);},"Component snapped to the nearest connection anchor");else toast("Move one selected component within 3 mm of another anchor first.","error");}
    if(action==="add-layer")mutate(()=>project.layers.push({id:uid("layer"),name:`Layer ${project.layers.length+1}`,visible:true,locked:false}),"Layer added");
    if(action==="fit"||action==="reset-view")canvas.setAttribute("viewBox","0 0 1200 720");
  }
  document.querySelector("#project-file").addEventListener("change",async(event)=>{const file=event.target.files[0];if(!file)return;try{const incoming=migrateProject(JSON.parse(await file.text()));snapshot();project=incoming;selected.clear();commit(`Opened ${file.name}`);}catch(error){toast(error.message,"error");}event.target.value="";});
  document.querySelectorAll("[data-export]").forEach((button)=>button.addEventListener("click",()=>{const type=button.dataset.export;if(type==="json")exportJSON();if(type==="svg")exportSVG();if(type==="png")exportPNG();if(type==="csv")exportCSV();if(type==="stl" || type==="glb"){exportDialog.close();solid.exportSolid(type);}}));
  function exportJSON(){downloadText(`${safeFilename(project.name)}.microcd.json`,JSON.stringify(project,null,2),"application/json");toast("Native project JSON downloaded");}
  function exportSVG(){const clone=canvas.cloneNode(true);clone.querySelector("#selection-layer")?.remove();clone.querySelector("#sketch-overlay")?.remove();clone.querySelector("#sketch-dimensions")?.remove();downloadText(`${safeFilename(project.name)}.svg`,new XMLSerializer().serializeToString(clone),"image/svg+xml");toast("SVG geometry downloaded");}
  function exportPNG(){const clone=canvas.cloneNode(true);clone.querySelector("#selection-layer")?.remove();clone.querySelector("#sketch-overlay")?.remove();clone.querySelector("#sketch-dimensions")?.remove();const svg=new XMLSerializer().serializeToString(clone);const image=new Image();image.onload=()=>{const out=document.createElement("canvas");out.width=1200;out.height=720;out.getContext("2d").drawImage(image,0,0);out.toBlob((blob)=>downloadBlob(`${safeFilename(project.name)}.png`,blob),"image/png");};image.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;toast("Preparing PNG snapshot");}
  function exportCSV(){const headers=["id","name","type","layer","x_mm","y_mm","rotation_deg","parameters_json"];const rows=project.features.map(f=>[f.id,f.name,f.type,project.layers.find(l=>l.id===f.layerId)?.name||"",f.position.x,f.position.y,f.rotation,JSON.stringify(f.parameters)]);downloadText(`${safeFilename(project.name)}-features.csv`,[headers,...rows].map(row=>row.map(csvCell).join(",")).join("\n"),"text/csv");toast("Feature list downloaded");}
  if (demo === "channel") {
    selected.add(project.features[1].id);
    document.querySelector("#channel-walkthrough").hidden = false;
    document.querySelector('[data-tool="dimension"]').click();
  }
  render(); updateHistoryButtons();
  let openAI = location.hash === "#modeler-ai";
  try {openAI ||= sessionStorage.getItem("microcd-return-to-ai") === "1"; sessionStorage.removeItem("microcd-return-to-ai");} catch {}
  if (demo && demo !== "channel") document.querySelector("#practice-return").hidden = false;
  if (openAI || location.hash === "#solid") document.querySelector('[aria-controls="solid-panel"]').click();
  if (openAI) document.querySelector("#modeler-ai").click();
}

function csvCell(value){const text=String(value??"");return /[",\n]/.test(text)?`"${text.replaceAll('"','""')}"`:text;}
function labelize(value){return value.replace(/([A-Z])/g," $1").replace(/^./,x=>x.toUpperCase());}
function symbolFor(type){return ({inlet:"●",outlet:"○","straight-channel":"━","curved-channel":"⌒",serpentine:"≋","t-junction":"┳","y-junction":"Y"})[type]||"◇";}
function formatNumber(value){if(!Number.isFinite(value))return "Not calculated";if(Math.abs(value)>=1e6||Math.abs(value)<.001&&value!==0)return value.toExponential(3);return new Intl.NumberFormat("en-US",{maximumFractionDigits:4}).format(value);}
function escapeHtml(value){return String(value??"").replace(/[&<>'"]/g,(char)=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"})[char]);}
