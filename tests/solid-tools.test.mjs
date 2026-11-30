import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import createKernel from '../modeler/vendor/manifold-3.5.5/manifold.js';
import {buildSolid, binaryGLB} from '../modeler/solid-geometry.js';

test('stock corner treatments and through cuts produce the expected volumes after a stock resize', async () => {
  const wasmBinary = await readFile(new URL('../modeler/vendor/manifold-3.5.5/manifold.wasm', import.meta.url));
  const kernel = await createKernel({wasmBinary});
  kernel.setup();
  const feature = {type:'sketch-profile', points:[[0,0],[2,0],[2,2],[0,2]], position:{x:0,y:0}, rotation:0, operation:'cut',parameters:{depth:1}};
  for (const thickness of [3,5]) {
    const stock = {margin:4,thickness,cornerSize:2};
    const build = () => buildSolid(kernel,{stock,features:[feature]});
    feature.throughAll = false;
    assert.equal(build().volume,100*thickness-4);
    feature.throughAll = true;
    assert.ok(Math.abs(build().volume-96*thickness)<1e-6);
    stock.cornerStyle = 'chamfer';
    assert.ok(Math.abs(build().volume-88*thickness)<1e-6);
    stock.cornerStyle = 'fillet';
    const mesh = build();
    assert.ok(Math.abs(mesh.volume-(96-16+4*Math.PI)*thickness)<0.1);
    const glb = binaryGLB(mesh);
    const header = new DataView(glb);
    assert.equal(header.getUint32(0,true),0x46546c67);
    assert.equal(header.getUint32(8,true),glb.byteLength);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,header.getUint32(12,true))));
    assert.equal(json.accessors[1].count, mesh.indices.length);
    assert.ok(Math.abs(json.accessors[0].max[1]-thickness/1000)<1e-8);
  }
});

test('driving dimensions resize a rotated profile and change spacing along the original direction', async () => {
  const {drivingDimensions, resizeFeature, moveToDistance} = await import('../modeler/sketch-dimensions.js');
  const profile = {type:'sketch-profile',points:[[1,2],[5,2],[3,8]],rotation:30,position:{x:10,y:20},parameters:{depth:1}};
  resizeFeature(profile,'length',8);
  assert.deepEqual(profile.points,[[-1,2],[7,2],[3,8]]);
  assert.deepEqual(drivingDimensions(profile),{length:8,width:6});
  const port = {type:'inlet',parameters:{diameter:3},position:{x:13,y:24}};
  resizeFeature(port,'diameter',5);
  moveToDistance(profile,port,10);
  assert.deepEqual(port.position,{x:16,y:28});
  assert.equal(port.parameters.diameter,5);
  assert.throws(()=>resizeFeature(port,'diameter',0));
});
