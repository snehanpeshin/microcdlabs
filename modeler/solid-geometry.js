import { featureContours, validateOutline } from "./sketch-profile.js";

export const DEFAULT_STOCK = Object.freeze({ thickness: 3, margin: 4, cornerStyle: "square", cornerSize: 1 });

export function solidInputs(project) {
  const visible = new Set(project.layers.filter(layer => layer.visible).map(layer => layer.id));
  return {
    stock: { ...DEFAULT_STOCK, ...project.stock },
    features: project.features.filter(f => visible.has(f.layerId)).map(f => ({
      id: f.id, name: f.name, type: f.type, parameters: f.parameters, position: f.position, rotation: f.rotation,
      points: f.points, throughAll: f.throughAll === true, operation: f.operation === "boss" ? "boss" : "cut"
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
    let blank;
    if (stock.cornerStyle === "fillet" || stock.cornerStyle === "chamfer") {
      const r = Number(stock.cornerSize);
      if (!positive(r) || 2 * r >= Math.min(stockSize[0], stockSize[1])) {
        throw new Error("Corner size must be positive and less than half the shorter stock side.");
      }
      const corners = [[hi[0]-r, hi[1]-r], [lo[0]+r, hi[1]-r], [lo[0]+r, lo[1]+r], [hi[0]-r, lo[1]+r]];
      const segments = stock.cornerStyle === "fillet" ? 24 : 1;
      const outline = corners.flatMap(([x, y], i) => Array.from({length: segments + 1}, (_, j) => {
        const angle = (i + j / segments) * Math.PI / 2;
        return [x + r * Math.cos(angle), y + r * Math.sin(angle)];
      }));
      blank = own(own(new CrossSection([outline], "NonZero")).extrude(thickness));
    } else {
      blank = own(own(Manifold.cube(stockSize)).translate([lo[0], lo[1], 0]));
    }
    const bossHeight = features.reduce((h, f) => f.operation === "boss" ? Math.max(h, Number(f.parameters.depth)) : h, 0);
    const bosses = [blank], cuts = [], ownerMap = new Map();
    profiles.forEach((profile, i) => {
      const { operation, parameters, throughAll } = features[i];
      const depth = Number(parameters.depth);
      const start = operation === "boss" ? thickness : throughAll ? 0 : Math.max(0, thickness - depth);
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

// glTF uses metres and Y-up. The solid kernel uses millimetres and Z-up.
export function binaryGLB({vertices, indices}) {
  const positions = new Float32Array(vertices.length);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertices.length; i += 3) {
    positions.set([vertices[i]/1000, vertices[i+2]/1000, -vertices[i+1]/1000], i);
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], positions[i+axis]);
      max[axis] = Math.max(max[axis], positions[i+axis]);
    }
  }
  const triangles = new Uint32Array(indices);
  const bytes = positions.byteLength + triangles.byteLength;
  const doc = {asset:{version:"2.0"}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}, indices:1}]}],
    buffers:[{byteLength:bytes}], bufferViews:[
      {buffer:0,byteOffset:0,byteLength:positions.byteLength,target:34962},
      {buffer:0,byteOffset:positions.byteLength,byteLength:triangles.byteLength,target:34963}],
    accessors:[{bufferView:0,componentType:5126,count:positions.length/3,type:"VEC3",min,max},
      {bufferView:1,componentType:5125,count:triangles.length,type:"SCALAR"}]};
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const padded = Math.ceil(json.length/4)*4;
  const buffer = new ArrayBuffer(28 + padded + bytes);
  const header = new DataView(buffer);
  for (const [offset,value] of [[0,0x46546c67],[4,2],[8,buffer.byteLength],[12,padded],[16,0x4e4f534a],
    [20+padded,bytes],[24+padded,0x004e4942]]) header.setUint32(offset,value,true);
  const payload = new Uint8Array(buffer);
  payload.fill(32,20,20+padded);
  payload.set(json,20);
  payload.set(new Uint8Array(positions.buffer),28+padded);
  payload.set(new Uint8Array(triangles.buffer),28+padded+positions.byteLength);
  return buffer;
}
