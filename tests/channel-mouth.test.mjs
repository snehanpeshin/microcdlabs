import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import createKernel from '../modeler/vendor/manifold-3.5.5/manifold.js';
import {buildSolid} from '../modeler/solid-geometry.js';
import {autoConnectFeature,makeFeature} from '../modeler/modeler.js';

test('snapped inlet and outlet cuts open across the channel width at the chamber wall', async () => {
  const wasmBinary = await readFile(new URL('../modeler/vendor/manifold-3.5.5/manifold.wasm', import.meta.url));
  const kernel = await createKernel({wasmBinary});
  kernel.setup();
  const chamber = makeFeature('rectangular-chamber', {x: 50, y: 40}, 'flow');
  Object.assign(chamber.parameters, {length: 12, width: 8, depth: 1});
  for (const [side, type] of [[-1, 'straight-channel'], [1, 'radial-channel']]) {
    const channel = makeFeature(type, {x: 50 + side * 12, y: 40}, 'flow');
    Object.assign(channel.parameters, {length: 10, width: 1, depth: 0.5});
    const wall = 50 + side * 6;
    function materialAtMouth() {
      const mesh = buildSolid(kernel, {stock: {thickness: 3, margin: 4}, features: [channel, chamber]});
      const solid = new kernel.Manifold(new kernel.Mesh({numProp: 3, vertProperties: mesh.vertices, triVerts: mesh.indices}));
      const box = kernel.Manifold.cube([0.2, 0.998, 0.2]);
      const probe = box.translate([wall - 0.1, -40.499, 2.6]);
      const material = solid.intersect(probe);
      const volume = material.volume();
      for (const object of [material, probe, box, solid]) object.delete();
      return volume;
    }
    assert.ok(materialAtMouth() > 0.01);
    assert.ok(autoConnectFeature(channel, [chamber]));
    assert.ok(materialAtMouth() < 1e-9);
  }
});
