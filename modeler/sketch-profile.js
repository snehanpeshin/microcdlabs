// Local sketch coordinates use the same millimetres and downward Y axis as the 2D canvas.
const STEPS = 32;

function sample(curve, steps = STEPS) {
  return Array.from({ length: steps + 1 }, (_, index) => curve(index / steps));
}

export function channelPaths(feature) {
  const { length, radius } = feature.parameters;
  const half = Number(length) / 2;
  switch (feature.type) {
    case "curved-channel":
      return [sample(t => [(2 * t - 1) * half, -2 * radius * t * (1 - t)])];
    case "serpentine": {
      const path = [];
      for (const start of [-half, 0]) {
        const segment = sample(t => {
          const u = 1 - t;
          return [start + half * (0.9 * u * u * t + 2.1 * u * t * t + t ** 3), 18 * u * t * (t - u)];
        });
        path.push(...(path.length ? segment.slice(1) : segment));
      }
      return [path];
    }
    case "t-junction":
      return [[[-half, -half / 2], [half, -half / 2]], [[0, -half / 2], [0, half / 2]]];
    case "y-junction":
      return [[[0, half / 2], [0, 0]], [[0, 0], [-half, -half / 2]], [[0, 0], [half, -half / 2]]];
    default:
      return null;
  }
}

function strokeOutline(points, width) {
  const normals = points.slice(1).map(([x, y], index) => {
    const dx = x - points[index][0], dy = y - points[index][1];
    const length = Math.hypot(dx, dy);
    return [-dy / length, dx / length];
  });
  const left = [], right = [];
  points.forEach(([x, y], i) => {
    const a = normals[Math.max(0, i - 1)], b = normals[Math.min(i, normals.length - 1)];
    const scale = width / (2 * (1 + a[0] * b[0] + a[1] * b[1]));
    const dx = (a[0] + b[0]) * scale, dy = (a[1] + b[1]) * scale;
    left.push([x + dx, y + dy]);
    right.push([x - dx, y - dy]);
  });
  return left.concat(right.reverse());
}

export function sketchCornerRadius(type, operation, dimensions) {
  if (type === "slot") return Math.min(dimensions.length, dimensions.width) / 2;
  if (type === "rectangle") return 0;
  if (operation !== "boss" && ["straight-channel", "radial-channel"].includes(type)) return 0;
  return type.includes("channel") ? 4 / 6 : 8 / 6;
}

export function featureContours(feature) {
  if (feature.type === "sketch-profile") return [feature.points];
  const p = feature.parameters;
  const paths = channelPaths(feature);
  if (paths) return paths.map(path => strokeOutline(path, Number(p.width)));
  if (["inlet", "outlet", "circular-chamber"].includes(feature.type)) {
    return [sample(t => [p.diameter / 2 * Math.cos(t * Math.PI * 2), p.diameter / 2 * Math.sin(t * Math.PI * 2)], 72).slice(0, -1)];
  }
  const x = p.length / 2, y = p.width / 2, r = sketchCornerRadius(feature.type, feature.operation, p);
  if (r === 0) return [[[x, y], [-x, y], [-x, -y], [x, -y]]];
  const rx = Math.min(x, r), ry = Math.min(y, r);
  const points = [];
  [[x-rx, y-ry], [-x+rx, y-ry], [-x+rx, -y+ry], [x-rx, -y+ry]].forEach(([cx, cy], i) => {
    points.push(...sample(t => {
      const angle = (i + t) * Math.PI / 2;
      return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
    }, 12));
  });
  return [points];
}

// Closed sketch profiles store local vertices; the closing edge is implicit.
export function validateOutline(points) {
  if (!Array.isArray(points) || points.length < 3) return "Place at least three corners.";
  if (points.some(p => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))) return "Every corner needs two finite coordinates.";
  const cross = (a, b, c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
  const onLine = (a, b, c) => Math.abs(cross(a, b, c)) < 1e-9 &&
    c[0] >= Math.min(a[0],b[0])-1e-9 && c[0] <= Math.max(a[0],b[0])+1e-9 &&
    c[1] >= Math.min(a[1],b[1])-1e-9 && c[1] <= Math.max(a[1],b[1])+1e-9;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (Math.hypot(b[0]-a[0], b[1]-a[1]) < 1e-7) return "Give each corner a distinct position.";
    const prev = points[(i + points.length - 1) % points.length];
    if (onLine(prev, a, b) || onLine(a, b, prev)) return "Adjacent edges cannot double back.";
    area += a[0]*b[1] - a[1]*b[0];
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const c = points[j], d = points[(j + 1) % points.length];
      if ((cross(a,b,c)*cross(a,b,d) < 0 && cross(c,d,a)*cross(c,d,b) < 0) ||
        onLine(a,b,c) || onLine(a,b,d) || onLine(c,d,a) || onLine(c,d,b)) return "Move the corners so the outline does not cross itself.";
    }
  }
  return Math.abs(area) < 1e-9 ? "Give the closed outline a nonzero area." : "";
}
