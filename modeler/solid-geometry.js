import { featureContours, validateOutline } from "./sketch-profile.js";

export const DEFAULT_STOCK = Object.freeze({ thickness: 3, margin: 4 });

export function solidInputs(project) {
  const visible = new Set(project.layers.filter(layer => layer.visible).map(layer => layer.id));
  return {
    stock: { ...DEFAULT_STOCK, ...project.stock },
    features: project.features.filter(f => visible.has(f.layerId)).map(f => ({
      id: f.id, name: f.name, type: f.type, parameters: f.parameters, position: f.position, rotation: f.rotation,
      points: f.points, operation: f.operation === "boss" ? "boss" : "cut"
    }))
  };
}

function worldContours(feature) {
  const angle = feature.rotation * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return featureContours(feature).map(contour => contour.map(([x, y]) => [
    feature.position.x + x * c - y * s, -(feature.position.y + x * s + y * c)
  ]));
}

function positive(value) { return Number.isFinite(Number(value)) && Number(value) > 0; }

export function buildSolid(kernel, { stock, features }) {
  if (!features.length) throw new Error("Add a feature on a visible layer to build a solid.");
  if (!positive(stock.thickness) || !positive(stock.margin)) throw new Error("Stock thickness and edge margin must be positive.");
  const thickness = Number(stock.thickness), margin = Number(stock.margin);
  const { CrossSection, Manifold } = kernel;
  const objects = [];
  const own = object => { objects.push(object); return object; };
  try {
    const profiles = features.map(feature => {
      const { parameters: p } = feature;
      const dimensions = ["inlet", "outlet", "circular-chamber"].includes(feature.type) ? ["diameter", "depth"] : ["length", "width", "depth"];
      if (feature.type === "sketch-profile") {
        const issue = validateOutline(feature.points);
        if (issue) throw new Error(`${feature.name}: ${issue}`);
        dimensions.splice(0, dimensions.length, "depth");
      }
      if (feature.type === "curved-channel") dimensions.push("radius");
      const bad = dimensions.find(key => !positive(p[key]));
      if (bad) throw new Error(`Enter a positive ${bad} for ${feature.name}.`);
      if (![feature.position.x, feature.position.y, feature.rotation].every(Number.isFinite)) throw new Error(`Check the placement of ${feature.name}.`);
      const profile = own(new CrossSection(worldContours(feature), "NonZero"));
      if (profile.isEmpty()) throw new Error(`The outline of ${feature.name} is empty.`);
      return profile;
    });
    const bounds = profiles.map(profile => profile.bounds());
    const lo = [0, 1].map(axis => bounds.reduce((v, b) => Math.min(v, b.min[axis]), Infinity) - margin);
    const hi = [0, 1].map(axis => bounds.reduce((v, b) => Math.max(v, b.max[axis]), -Infinity) + margin);
    const stockSize = [hi[0] - lo[0], hi[1] - lo[1], thickness];
    const blank = own(own(Manifold.cube(stockSize)).translate([lo[0], lo[1], 0]));
    const bossHeight = features.reduce((h, f) => f.operation === "boss" ? Math.max(h, Number(f.parameters.depth)) : h, 0);
    const bosses = [blank], cuts = [], ownerMap = new Map();
    profiles.forEach((profile, i) => {
      const { operation, parameters } = features[i];
      const depth = Number(parameters.depth);
      const start = operation === "boss" ? thickness : Math.max(0, thickness - depth);
      const height = operation === "boss" ? depth : thickness + bossHeight - start;
      const primitive = own(profile.extrude(height));
      ownerMap.set(primitive.originalID(), i + 1);
      (operation === "boss" ? bosses : cuts).push(own(primitive.translate([0, 0, start])));
    });
    const raised = bosses.length === 1 ? blank : own(Manifold.union(bosses));
    const result = cuts.length ? own(Manifold.difference([raised, ...cuts])) : raised;
    if (result.status() !== "NoError" || result.isEmpty()) throw new Error("The solid could not be built. Review feature dimensions and stock settings.");
    const mesh = result.getMesh();
    const owners = new Uint32Array(mesh.triVerts.length / 3);
    for (let i = 0; i < mesh.runOriginalID.length; i++) {
      owners.fill(ownerMap.get(mesh.runOriginalID[i]) || 0, mesh.runIndex[i] / 3, mesh.runIndex[i + 1] / 3);
    }
    return {
      vertices: mesh.vertProperties.slice(), indices: mesh.triVerts.slice(), owners,
      featureIds: features.map(f => f.id), stockSize, bounds: result.boundingBox(), volume: result.volume()
    };
  } finally {
    for (const object of objects.reverse()) object.delete();
  }
}

export function binarySTL({ vertices, indices }) {
  const buffer = new ArrayBuffer(84 + indices.length / 3 * 50);
  const view = new DataView(buffer);
  new Uint8Array(buffer).set(new TextEncoder().encode("MicroCD Modeler | millimetres"));
  view.setUint32(80, indices.length / 3, true);
  let offset = 84;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ux = vertices[b] - vertices[a], uy = vertices[b+1] - vertices[a+1], uz = vertices[b+2] - vertices[a+2];
    const vx = vertices[c] - vertices[a], vy = vertices[c+1] - vertices[a+1], vz = vertices[c+2] - vertices[a+2];
    const normal = [uy*vz - uz*vy, uz*vx - ux*vz, ux*vy - uy*vx];
    const magnitude = Math.hypot(...normal) || 1;
    for (const component of normal) { view.setFloat32(offset, component / magnitude, true); offset += 4; }
    for (const start of [a, b, c]) for (let axis = 0; axis < 3; axis++) {
      view.setFloat32(offset, vertices[start + axis], true); offset += 4;
    }
    offset += 2;
  }
  return buffer;
}
