import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import createKernel from '../modeler/vendor/manifold-3.5.5/manifold.js';
import {COMPONENTS, createExampleProject, makeFeature} from '../modeler/modeler.js';
import {buildCandidate,describeLayout} from '../modeler/layout-assistant.js';
import {buildSolid,solidInputs} from '../modeler/solid-geometry.js';

const profile={target:-1,type:'sketch-profile',name:'Mounting tab',x:45,y:55,rotation:25,operation:'boss',
  points:[{x:-8,y:-4},{x:8,y:-4},{x:5,y:4},{x:-8,y:4}],dimensions:[{key:'depth',value:2}]};
const edit={target:1,type:'straight-channel',name:'Wider channel',x:80,y:50,rotation:0,operation:'cut',
  points:[],dimensions:[{key:'width',value:2}]};
test('preview builds a closed extruded profile and channel edit while preserving original geometry and IDs',async()=>{
  const project=createExampleProject();
  const {candidate}=buildCandidate(project,{features:[profile,edit]},COMPONENTS,makeFeature);
  assert.equal(project.features.length,3);assert.equal(project.features[1].parameters.width,1);
  assert.equal(candidate.features[1].id,project.features[1].id);assert.equal(candidate.features[1].parameters.width,2);
  const wasmBinary=await readFile(new URL('../modeler/vendor/manifold-3.5.5/manifold.wasm',import.meta.url));
  const kernel=await createKernel({wasmBinary});kernel.setup();
  const mesh=buildSolid(kernel,solidInputs(candidate));
  assert.ok(mesh.volume>0);assert.ok(mesh.indices.length);assert.equal(mesh.bounds.max[2],5);
});
test('hidden features stay private, locked targets cannot be edited, and malformed proposals are rejected',()=>{
  const project=createExampleProject();
  project.layers.push({id:'private',visible:false,locked:true});
  project.features[0].layerId='private';
  const context=describeLayout(project,new Set([project.features[1].id]),COMPONENTS);
  assert.equal(context.features.length,2);assert.equal(context.features[0].selected,true);
  project.layers[0].locked=true;
  assert.throws(()=>buildCandidate(project,{features:[edit]},COMPONENTS,makeFeature),/unlock/);
  project.layers[0].locked=false;
  for(const bad of [{...profile,x:0},{...profile,points:[]},{...edit,target:99}])
    assert.throws(()=>buildCandidate(project,{features:[bad]},COMPONENTS,makeFeature));
});
