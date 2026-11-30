// Length and width follow the feature's local axes, including after rotation.
export function drivingDimensions(feature) {
  const p = feature.parameters;
  if (feature.type === "sketch-profile") {
    const xs = feature.points.map(point => point[0]), ys = feature.points.map(point => point[1]);
    return {length: Math.max(...xs) - Math.min(...xs), width: Math.max(...ys) - Math.min(...ys)};
  }
  if ("diameter" in p) return {diameter: p.diameter};
  return {length: p.length, width: p.width};
}

export function resizeFeature(feature, key, value) {
  const previous = drivingDimensions(feature)[key];
  if (!Number.isFinite(value) || value <= 0 || !(previous > 0)) throw new Error("Enter a positive dimension in millimetres.");
  if (feature.type === "sketch-profile") {
    const axis = key === "length" ? 0 : 1;
    const coordinates = feature.points.map(p => p[axis]);
    const center = (Math.min(...coordinates) + Math.max(...coordinates)) / 2;
    feature.points = feature.points.map(point => {
      const copy = [...point];
      copy[axis] = center + (copy[axis] - center) * value / previous;
      return copy;
    });
  } else feature.parameters[key] = value;
}

export function drawDimensions(group, feature, scale, edit) {
  group.replaceChildren();
  if (!feature) return;
  const dims = drivingDimensions(feature);
  const coordinates = feature.points || [];
  const midpoint = axis => {
    const values = coordinates.map(point => point[axis]);
    return values.length ? (Math.max(...values) + Math.min(...values)) * scale / 2 : 0;
  };
  const cx = midpoint(0), cy = midpoint(1);
  group.setAttribute("transform", `translate(${feature.position.x * scale} ${feature.position.y * scale}) rotate(${feature.rotation || 0})`);
  const halfX = (dims.length ?? dims.diameter) * scale / 2, halfY = (dims.width ?? dims.diameter) * scale / 2;
  for (const [key, value] of Object.entries(dims)) {
    const vertical = key === "width";
    const label = key === "diameter" ? "Ø" : vertical ? "W" : "L";
    const x = vertical ? cx + halfX + 14 : cx;
    const y = vertical ? cy : cy - halfY - 14;
    const create = name => document.createElementNS("http://www.w3.org/2000/svg",name);
    const line = create("path");
    const ends = vertical ? [[x, cy-halfY],[x,cy+halfY]] : [[cx-halfX,y],[cx+halfX,y]];
    const [[x1,y1],[x2,y2]] = ends;
    line.setAttribute("d", vertical
      ? `M${cx+halfX} ${y1}H${x+4} M${x} ${y1}V${y2} M${cx+halfX} ${y2}H${x+4}`
      : `M${x1} ${cy-halfY}V${y-4} M${x1} ${y}H${x2} M${x2} ${cy-halfY}V${y-4}`);
    const text = create("text");
    text.setAttribute("x",x); text.setAttribute("y",y-4);
    text.setAttribute("text-anchor",vertical ? "start" : "middle");
    text.setAttribute("transform",`rotate(${-feature.rotation} ${x} ${y})`);
    text.setAttribute("tabindex","0"); text.setAttribute("role","button");
    text.setAttribute("aria-label",`Edit ${key}, ${value} millimetres`);
    text.textContent = `${label} ${Number(value.toFixed(3))} mm`;
    text.addEventListener("click",() => edit(feature,key,value));
    text.addEventListener("keydown",e => {
      if (e.key === "Enter" || e.key === " ") {e.preventDefault();edit(feature,key,value);}
    });
    group.append(line,text);
  }
}


export function moveToDistance(reference, moving, distance) {
  const dx = moving.position.x - reference.position.x, dy = moving.position.y - reference.position.y;
  const initial = Math.hypot(dx, dy);
  if (!(distance > 0) || !Number.isFinite(distance)) throw new Error("Enter a positive distance.");
  moving.position = {
    x: reference.position.x + distance * (initial ? dx / initial : 1),
    y: reference.position.y + distance * (initial ? dy / initial : 0)
  };
}

export function drawDistance(group, reference, moving, scale, edit) {
  group.replaceChildren();
  group.removeAttribute("transform");
  const a = reference.position, b = moving.position;
  const distance = Math.hypot(a.x-b.x, a.y-b.y);
  const line = document.createElementNS("http://www.w3.org/2000/svg","path");
  line.setAttribute("d", `M${a.x*scale} ${a.y*scale}L${b.x*scale} ${b.y*scale}`);
  const label = document.createElementNS("http://www.w3.org/2000/svg","text");
  label.setAttribute("x",(a.x+b.x)*scale/2); label.setAttribute("y",(a.y+b.y)*scale/2-5);
  label.setAttribute("text-anchor","middle"); label.setAttribute("role","button"); label.setAttribute("tabindex","0");
  label.textContent = `Spacing ${Number(distance.toFixed(3))} mm`;
  label.addEventListener("click",()=>edit(moving,"origin spacing",distance,reference));
  label.addEventListener("keydown",event=>{
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); edit(moving,"origin spacing",distance,reference); }
  });
  group.append(line,label);
}
