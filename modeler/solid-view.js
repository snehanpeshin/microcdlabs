// Orthographic, depth-buffered rendering of the same triangle mesh used for STL.
// Canvas 2D also works when WebGL is unavailable on a managed browser or phone.
const presets = { iso: [.62, .64], top: [0, Math.PI / 2], front: [0, 0], right: [Math.PI / 2, 0] };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const rgba = (r, g, b) => (255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r);

function faceNormals(mesh) {
  const normals = new Float32Array(mesh.indices.length);
  const v = mesh.vertices, ids = mesh.indices;
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i]*3, b = ids[i+1]*3, c = ids[i+2]*3;
    const ux=v[b]-v[a], uy=v[b+1]-v[a+1], uz=v[b+2]-v[a+2];
    const vx=v[c]-v[a], vy=v[c+1]-v[a+1], vz=v[c+2]-v[a+2];
    const x=uy*vz-uz*vy, y=uz*vx-ux*vz, z=ux*vy-uy*vx, length=Math.hypot(x,y,z) || 1;
    normals.set([x/length, y/length, z/length], i);
  }
  return normals;
}

export function createSolidView(canvas, onSelect) {
  const ctx = canvas.getContext("2d");
  const layer = document.createElement("canvas"), raster = layer.getContext("2d");
  if (!ctx || !raster) throw new Error("Canvas 2D is unavailable.");
  let yaw, pitch, fitYaw, fitPitch, mag = 1, panX = 0, panY = 0;
  let model, normals, selected = new Set(), center, size, projected;
  let ids, depth, image, pixels, scheduled = false;
  const pointers = new Map();
  let moved = false, origin;

  function schedule() {
    if (!scheduled) { scheduled = true; requestAnimationFrame(draw); }
  }
  function orient(preset = "iso") {
    [yaw, pitch] = presets[preset] || presets.iso;
    fitYaw = yaw; fitPitch = pitch; mag = 1; panX = panY = 0;
    schedule();
  }
  function zoom(factor) { mag = clamp(mag * factor, .12, 60); schedule(); }
  function select(next) {
    const changed = next.size !== selected.size || [...next].some(id => !selected.has(id));
    if (changed) { selected = new Set(next); schedule(); }
  }
  function clear() { model = null; schedule(); }
  function setMesh(mesh, fit) {
    model = mesh;
    normals = faceNormals(mesh);
    projected = new Float64Array(mesh.vertices.length);
    const { min, max } = mesh.bounds;
    center = min.map((v, i) => (v + max[i]) / 2);
    size = max.map((v, i) => v - min[i]);
    if (fit) orient();
    schedule();
  }

  function draw() {
    scheduled = false;
    const cssW = canvas.clientWidth, cssH = canvas.clientHeight;
    if (!cssW || !cssH) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, 1500 / Math.max(cssW, cssH));
    const w = Math.max(1, Math.round(cssW*dpr)), h = Math.max(1, Math.round(cssH*dpr));
    if (!image || canvas.width !== w || canvas.height !== h) {
      canvas.width = layer.width = w; canvas.height = layer.height = h;
      image = raster.createImageData(w, h);
      pixels = new Uint32Array(image.data.buffer);
      depth = new Float32Array(w*h); ids = new Int32Array(w*h);
    }
    ctx.clearRect(0, 0, w, h);
    if (!model) return;
    const cos = Math.cos, sin = Math.sin;
    const fitWidth = size[0]*Math.abs(cos(fitYaw)) + size[1]*Math.abs(sin(fitYaw));
    const fitHeight = size[0]*Math.abs(sin(fitYaw)*sin(fitPitch)) + size[1]*Math.abs(cos(fitYaw)*sin(fitPitch)) + size[2]*Math.abs(cos(fitPitch));
    const scale = .80 * mag * Math.min(w / Math.max(fitWidth,.001), h / Math.max(fitHeight,.001));
    const ca=cos(yaw), sa=sin(yaw), cp=cos(pitch), sp=sin(pitch);
    const ox = w/2 + panX*dpr, oy = h*.54 + panY*dpr;
    // Coordinates relative to the model centre keep the depth buffer precise.
    function project(x,y,z) {
      const along = -sa*x + ca*y;
      return [ox + scale*(ca*x+sa*y), oy - scale*(sp*along+cp*z), -cp*along+sp*z];
    }
    const gridSpacing = 10 ** Math.floor(Math.log10(Math.max(...size) / 4));
    const floor = -size[2]/2, reach = gridSpacing * 24;
    ctx.beginPath();
    for (let n=-24; n<=24; n++) {
      const t = n*gridSpacing;
      for (const [a,b] of [[project(t,-reach,floor), project(t,reach,floor)], [project(-reach,t,floor),project(reach,t,floor)]]) {
        ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);
      }
    }
    ctx.strokeStyle="rgba(114,146,151,.17)";ctx.lineWidth=.7*dpr;ctx.stroke();

    depth.fill(-Infinity); ids.fill(-1); pixels.fill(0);
    const { vertices, indices, owners, featureIds } = model;
    for (let i=0;i<vertices.length;i+=3) {
      projected.set(project(vertices[i]-center[0],vertices[i+1]-center[1],vertices[i+2]-center[2]),i);
    }
    for (let i=0;i<indices.length;i+=3) {
      const face=i/3, nx=normals[i], ny=normals[i+1], nz=normals[i+2];
      if (nx*sa*cp - ny*ca*cp + nz*sp <= 0) continue;
      const a=indices[i]*3, b=indices[i+1]*3, c=indices[i+2]*3;
      const ax=projected[a], ay=projected[a+1], az=projected[a+2];
      const bx=projected[b], by=projected[b+1], bz=projected[b+2];
      const cx=projected[c], cy=projected[c+1], cz=projected[c+2];
      const den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if (Math.abs(den)<1e-10) continue;
      const owner=owners[face];
      const color=owner ? (selected.has(featureIds[owner-1]) ? [242,173,68] : [63,148,141]) : [170,197,201];
      const light=.69+.32*Math.max(0,-.35*nx-.42*ny+.83*nz)+.055*Math.max(0,nx);
      const shade=rgba(...color.map(c=>Math.min(255,c*light)));
      const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)), right=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5));
      const top=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)), bottom=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));
      if (left>right || top>bottom) continue;
      const du=(by-cy)/den, dv=(cy-ay)/den;
      for (let y=top;y<=bottom;y++) {
        let u=((by-cy)*(left+.5-cx)+(cx-bx)*(y+.5-cy))/den;
        let v=((cy-ay)*(left+.5-cx)+(ax-cx)*(y+.5-cy))/den;
        for(let x=left, k=y*w+x;x<=right;x++,k++,u+=du,v+=dv) {
          if (u< -1e-8 || v< -1e-8 || u+v>1.00000001) continue;
          const z=cz+(az-cz)*u+(bz-cz)*v;
          if(z>depth[k]) { depth[k]=z;ids[k]=face;pixels[k]=shade; }
        }
      }
    }
    function isEdge(a,b) {
      if(a===b) return false;
      if(b<0 || owners[a]!==owners[b]) return true;
      const i=a*3, j=b*3;
      return normals[i]*normals[j]+normals[i+1]*normals[j+1]+normals[i+2]*normals[j+2]<.87;
    }
    for(let k=0;k<ids.length-w;k++) {
      const face=ids[k];
      if(face>=0 && (isEdge(face,ids[k+1]) || isEdge(face,ids[k+w]))) {
        const col=pixels[k]; pixels[k]=rgba((col&255)*.68,((col>>>8)&255)*.70,((col>>>16)&255)*.72);
      }
    }
    raster.putImageData(image,0,0);
    ctx.drawImage(layer,0,0);
  }

  canvas.addEventListener("pointerdown", e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(pointers.size===1){origin=[e.clientX,e.clientY];moved=false;} else moved=true;
  });
  canvas.addEventListener("pointermove", e => {
    const old = pointers.get(e.pointerId);
    if(!old) return;
    const now=[e.clientX,e.clientY], dx=now[0]-old[0], dy=now[1]-old[1];
    if(pointers.size===2) {
      const other=[...pointers.entries()].find(([id])=>id!==e.pointerId)[1];
      const before=Math.hypot(old[0]-other[0],old[1]-other[1]), after=Math.hypot(now[0]-other[0],now[1]-other[1]);
      if(before>1 && after>1) zoom(after/before);
      panX+=dx/2;panY+=dy/2;
    } else if(e.shiftKey || e.buttons===2 || e.buttons===4) { panX+=dx;panY+=dy; }
    else { yaw-=dx*.009;pitch=clamp(pitch+dy*.009,-Math.PI/2,Math.PI/2); }
    pointers.set(e.pointerId,now);
    moved ||= Math.hypot(now[0]-origin[0],now[1]-origin[1])>3;
    schedule();
  });
  canvas.addEventListener("pointerup",e=>{
    const tracked=pointers.delete(e.pointerId);
    if(!tracked || pointers.size || moved || e.button!==0 || e.shiftKey || !model || !ids) return;
    const box=canvas.getBoundingClientRect();
    const x=Math.floor((e.clientX-box.left)*canvas.width/box.width), y=Math.floor((e.clientY-box.top)*canvas.height/box.height);
    const face=ids[y*canvas.width+x], owner=face>=0 ? model.owners[face] : 0;
    onSelect(owner ? model.featureIds[owner-1] : null);
  });
  canvas.addEventListener("lostpointercapture",e=>pointers.delete(e.pointerId));
  canvas.addEventListener("contextmenu",e=>e.preventDefault());
  canvas.addEventListener("wheel",e=>{e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-150,150)*.003));},{passive:false});
  canvas.addEventListener("keydown",e=>{
    const delta=.12;
    switch(e.key) {
      case "ArrowLeft": yaw-=delta;break;
      case "ArrowRight": yaw+=delta;break;
      case "ArrowUp": pitch=clamp(pitch+delta,-Math.PI/2,Math.PI/2);break;
      case "ArrowDown": pitch=clamp(pitch-delta,-Math.PI/2,Math.PI/2);break;
      case "+": case "=": zoom(1.35);break;
      case "-": zoom(1/1.35);break;
      case "f": case "F": orient();break;
      default: return;
    }
    e.preventDefault();schedule();
  });
  new ResizeObserver(schedule).observe(canvas);
  orient();
  return { setMesh, select, clear, orient, zoom };
}
