import createKernel from "./vendor/manifold-3.5.5/manifold.js";
import { buildSolid } from "./solid-geometry.js";

let ready;
self.onmessage = async ({ data: { revision, input } }) => {
  try {
    ready ??= createKernel().then(kernel => { kernel.setup(); return kernel; });
    const mesh = buildSolid(await ready, input);
    self.postMessage({ revision, mesh }, [mesh.vertices.buffer, mesh.indices.buffer, mesh.owners.buffer]);
  } catch (error) {
    self.postMessage({ revision, error: error.message || "The 3D geometry engine could not build this project." });
  }
};
