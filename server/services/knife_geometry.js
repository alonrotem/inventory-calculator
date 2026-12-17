// The measures of a knife drawing (knives.data), in cm. The same outline model as web/src/app/components/wings/knife-editor/knife-shape.ts:
// a closed path of nodes joined by straight lines or cubic Bezier curves, and regions which are runs of nodes along it.

const SAMPLE_STEPS = 16;

function bezier_point(a, b, c, d, t) {
  const mt = 1 - t;
  const k0 = mt * mt * mt, k1 = 3 * mt * mt * t, k2 = 3 * mt * t * t, k3 = t * t * t;
  return { x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x, y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y };
}

// the length of the segment which runs from nodes[i] to the next node
function segment_length(nodes, i) {
  const a = nodes[i], b = nodes[(i + 1) % nodes.length];
  const c1 = a.hOut ?? a.p, c2 = b.hIn ?? b.p;
  if (!a.hOut && !b.hIn) {
    return Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y);
  }
  let total = 0, previous = a.p;
  for (let step = 1; step <= SAMPLE_STEPS; step++) {
    const point = bezier_point(a.p, c1, c2, b.p, step / SAMPLE_STEPS);
    total += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
  }
  return total;
}

// the length of a region along the outline
function region_length(nodes, region) {
  let i = nodes.findIndex(n => n.id === region.from);
  const end = nodes.findIndex(n => n.id === region.to);
  if (i < 0 || end < 0) {
    return 0;
  }
  let total = 0, count = 0;
  while (i !== end && count < nodes.length) {
    total += segment_length(nodes, i);
    i = (i + 1) % nodes.length;
    count++;
  }
  return total;
}

// The length of the crown region of a knife (knives.data, as an object or as JSON text), in cm; null when the knife has none marked.
// This is what the crown of a wing made with the knife can hold: the wings that fit around a hat are counted by it.
function crown_width_cm(data) {
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return null; }
  }
  const nodes = data?.nodes;
  const crown = data?.regions?.crown;
  if (!Array.isArray(nodes) || nodes.length < 3 || !crown) {
    return null;
  }
  const length = region_length(nodes, crown);
  return length > 0 ? Math.round(length * 1000) / 1000 : null;
}

module.exports = { crown_width_cm };
