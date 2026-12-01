/** Bounded DOM/SVG layout evidence, evaluated after a scene has sought and painted.
 * Range rectangles measure character advances, not painted glyph ink. Canvas text,
 * occlusion, arbitrary clip paths and contrast need separate pixel/visual review.
 */
export interface SceneTextBox { x: number; y: number; width: number; height: number }
export interface SceneTextElement {
  element_id: string;
  identity: "declared" | "html-id" | "dom-path";
  text: string;
  font_family: string;
  font_px: number;
  rendered_text_px: number;
  bounds: SceneTextBox;
  glyph_boxes: SceneTextBox[];
  visible_glyph_boxes?: SceneTextBox[];
  visible_glyphs: number;
  clipped_glyphs: number;
  /** Explicit overlap allowances, including native:<layer-id> for native text. */
  allow_overlap?: string[];
}
export interface SceneTextFinding {
  kind: "clipped_text" | "small_text" | "text_overlap" | "font_load_failure";
  basis: "technical" | "heuristic";
  severity: "fix" | "review";
  frame: number;
  time: number;
  element_id: string;
  related_element_id?: string;
  message: string;
  method: string;
  values: Record<string, number | string>;
}
export interface SceneTextFrame {
  frame: number;
  time: number;
  elements: SceneTextElement[];
  font_failures: string[];
  findings: SceneTextFinding[];
  truncated: boolean;
  error?: string;
}
export interface SceneTextReview {
  schema_version: 1;
  stage: { width: number; height: number; fps: number };
  sampled_frames: SceneTextFrame[];
  findings: SceneTextFinding[];
  limitations: string[];
}

/** First/last frames and known handovers come before evenly spaced coverage. */
export function sceneTextSampleFrames(total: number, samples = 12, handovers: readonly number[] = []): number[] {
  const count = Math.max(1, Math.floor(total));
  const limit = Math.min(count, Math.max(1, Math.min(12, Math.floor(samples) || 12)));
  const frames = new Set<number>();
  const add = (frame: number) => {
    if (frames.size < limit && Number.isFinite(frame)) frames.add(Math.max(0, Math.min(count - 1, Math.round(frame))));
  };
  for (const frame of [0, 1, count - 2, count - 1]) add(frame);
  for (const frame of handovers.slice(0, 12)) for (const delta of [-1, 0, 1]) add(frame + delta);
  const remaining = limit - frames.size;
  for (let index = 1; index <= remaining; index++) add(index * (count - 1) / (remaining + 1));
  for (let index = 1; index < limit * 2 && frames.size < limit; index++) add(index * (count - 1) / (limit * 2));
  return [...frames].sort((a, b) => a - b);
}

export function sceneTextReport(stage: SceneTextReview["stage"], frames: SceneTextFrame[]): SceneTextReview {
  return {
    schema_version: 1, stage, sampled_frames: frames,
    findings: frames.flatMap((frame) => frame.findings),
    limitations: [
      "DOM and SVG text only; canvas, video and raster text require pixel review.",
      "Character Range rectangles are axis-aligned layout boxes, not glyph ink or a contrast measurement.",
      "Rectangular viewport/overflow clipping is measured; arbitrary masks, clip paths and visual occlusion are not.",
      "Small text and intersecting text are heuristics; intentional composition can be annotated explicitly.",
      "At most 12 frames, 120 text elements and 2048 non-space character boxes per frame; bounds are reported when truncated.",
      "Declared element identifiers survive layout changes; DOM-path fallback identities can change after source rewrites.",
    ],
  };
}

/** Keep this self-contained: the source runs inside a sandbox without Node or imports. */
const MEASURE_TEXT = String.raw`((options) => {
  const maxElements = 120, maxGlyphs = 2048, maxNodes = 1200;
  const round = (v) => Math.round(v * 100) / 100;
  const box = (r) => ({ x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height) });
  const intersect = (a, b) => {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
  };
  const union = (rects) => {
    const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y));
    return box({ x, y, width: Math.max(...rects.map(r => r.x + r.width)) - x, height: Math.max(...rects.map(r => r.y + r.height)) - y });
  };
  const viewport = { x: 0, y: 0, width: options.width, height: options.height };
  const identity = (element) => {
    const owner = element.closest('[data-layerstage-id]');
    const declared = owner && owner.getAttribute('data-layerstage-id');
    if (declared) return { id: declared.slice(0, 160), kind: 'declared' };
    const named = element.closest('[id]');
    if (named && named.id) return { id: named.id.slice(0, 160), kind: 'html-id' };
    const parts = []; let current = element;
    while (current && current !== document.body && parts.length < 12) {
      let index = 1, sibling = current.previousElementSibling;
      while (sibling) { if (sibling.localName === current.localName) index++; sibling = sibling.previousElementSibling; }
      parts.unshift(current.localName + ':nth-of-type(' + index + ')'); current = current.parentElement;
    }
    return { id: 'dom:' + parts.join('>').slice(-300), kind: 'dom-path' };
  };
  const allows = (element, attribute, other) => {
    let current = element;
    while (current) {
      if (current.hasAttribute(attribute)) {
        const value = current.getAttribute(attribute).trim();
        if (!value || /^(true|all|\*)$/i.test(value)) return true;
        if (other && value.split(/[\s,]+/).includes(other)) return true;
      }
      current = current.parentElement;
    }
    return false;
  };
  const overlapRules = (element) => {
    const rules = new Set(); let current = element;
    while (current) {
      if (current.hasAttribute('data-layerstage-allow-overlap')) {
        const value = current.getAttribute('data-layerstage-allow-overlap').trim();
        if (!value || /^(true|all|\*)$/i.test(value)) return ['*'];
        for (const id of value.split(/[\s,]+/)) if (id && rules.size < 40) rules.add(id.slice(0, 320));
      }
      current = current.parentElement;
    }
    return [...rules];
  };
  const visible = (element) => {
    if (getComputedStyle(element).visibility !== 'visible') return false;
    let opacity = 1, current = element;
    while (current) {
      const style = getComputedStyle(current);
      if (style.display === 'none' || style.contentVisibility === 'hidden') return false;
      opacity *= Number(style.opacity); if (opacity <= 0.01) return false;
      current = current.parentElement;
    }
    const style = getComputedStyle(element);
    return !(style.color === 'rgba(0, 0, 0, 0)' && element.namespaceURI !== 'http://www.w3.org/2000/svg');
  };
  const clipping = (element) => {
    let result = { ...viewport }, current = element;
    while (current && current !== document.documentElement) {
      const style = getComputedStyle(current), bounds = current.getBoundingClientRect();
      const clipX = /^(hidden|clip|scroll|auto)$/.test(style.overflowX), clipY = /^(hidden|clip|scroll|auto)$/.test(style.overflowY);
      if (clipX || clipY) {
        const area = { x: clipX ? bounds.x : result.x, y: clipY ? bounds.y : result.y, width: clipX ? bounds.width : result.width, height: clipY ? bounds.height : result.height };
        result = intersect(result, area);
      }
      current = current.parentElement;
    }
    return result;
  };
  const elements = [], records = [], findings = [], grouped = new Map(), usedFamilies = new Map();
  let glyphCount = 0, nodeCount = 0, truncated = false;
  const family = (value) => value.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
  const finding = (kind, basis, severity, id, message, method, values, related) => {
    if (findings.length >= 160) { truncated = true; return; }
    findings.push({ kind, basis, severity, frame: options.frame, time: options.time, element_id: id, message, method, values, ...(related ? { related_element_id: related } : {}) });
  };
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (++nodeCount > maxNodes || glyphCount >= maxGlyphs) { truncated = true; break; }
    const parent = node.parentElement, text = node.nodeValue || '';
    if (!parent || !text.trim() || parent.closest('script,style,defs,title,metadata,noscript,template') || !visible(parent)) continue;
    const id = identity(parent), style = getComputedStyle(parent), key = id.kind + ':' + id.id;
    let record = grouped.get(key);
    if (!record) {
      if (elements.length >= maxElements) { truncated = true; break; }
      record = { element: { element_id: id.id, identity: id.kind, text: '', font_family: style.fontFamily.slice(0, 240), font_px: round(parseFloat(style.fontSize) || 0), rendered_text_px: 0, bounds: { x: 0, y: 0, width: 0, height: 0 }, glyph_boxes: [], visible_glyphs: 0, clipped_glyphs: 0, allow_overlap: overlapRules(parent) }, parent, visible: [], heights: [], clipAllowed: true, smallAllowed: true };
      grouped.set(key, record); elements.push(record.element); records.push(record);
    }
    record.element.text = (record.element.text + (record.element.text ? ' ' : '') + text.trim()).slice(0, 400);
    const rules = overlapRules(parent), previous = record.element.allow_overlap;
    record.element.allow_overlap = previous.includes('*') ? rules : rules.includes('*') ? previous : previous.filter(id => rules.includes(id));
    record.clipAllowed = record.clipAllowed && allows(parent, 'data-layerstage-allow-clip');
    record.smallAllowed = record.smallAllowed && allows(parent, 'data-layerstage-allow-small-text');
    const clip = clipping(parent), range = document.createRange(), before = glyphCount;
    let offset = 0;
    for (const glyph of text) {
      const next = offset + glyph.length;
      if (glyph.trim()) {
        if (glyphCount >= maxGlyphs) { truncated = true; break; }
        range.setStart(node, offset); range.setEnd(node, next);
        for (const raw of range.getClientRects()) {
          if (raw.width <= 0 || raw.height <= 0) continue;
          const bounds = box(raw), shown = intersect(bounds, clip);
          record.element.glyph_boxes.push(bounds); record.heights.push(bounds.height); glyphCount++;
          if (shown.width > 0 && shown.height > 0) { record.visible.push(shown); record.element.visible_glyphs++; }
          if (bounds.x < clip.x - 1.25 || bounds.y < clip.y - 1.25 || bounds.x + bounds.width > clip.x + clip.width + 1.25 || bounds.y + bounds.height > clip.y + clip.height + 1.25) record.element.clipped_glyphs++;
          if (glyphCount >= maxGlyphs) break;
        }
      }
      offset = next;
    }
    range.detach();
    if (glyphCount > before) for (const name of style.fontFamily.split(',')) usedFamilies.set(family(name), id.id);
  }
  for (const record of records) {
    const element = record.element;
    if (!element.glyph_boxes.length) continue;
    element.bounds = union(element.glyph_boxes);
    element.visible_glyph_boxes = record.visible.map(box);
    const sorted = record.heights.sort((a, b) => a - b);
    element.rendered_text_px = round(sorted[Math.floor(sorted.length / 2)] || 0);
    if (element.clipped_glyphs && !record.clipAllowed) finding('clipped_text', 'technical', 'fix', element.element_id, 'Text layout extends beyond the frame or an overflow clip.', 'Character Range rectangles against viewport and rectangular overflow bounds, with 1.25 px tolerance.', { clipped_glyphs: element.clipped_glyphs, glyphs: element.glyph_boxes.length });
    if (element.visible_glyphs && element.rendered_text_px < options.min_text_px && !record.smallAllowed) finding('small_text', 'heuristic', 'review', element.element_id, 'Text may be too small at the final output size.', 'Median rendered character-layout height in output pixels; readability depends on the typeface and composition.', { rendered_text_px: element.rendered_text_px, minimum_px: options.min_text_px, css_font_px: element.font_px });
  }
  pairs: for (let a = 0; a < records.length; a++) for (let b = a + 1; b < records.length; b++) {
    const first = records[a], second = records[b];
    if (!first.visible.length || !second.visible.length || first.parent.contains(second.parent) || second.parent.contains(first.parent)) continue;
    if (allows(first.parent, 'data-layerstage-allow-overlap', second.element.element_id) || allows(second.parent, 'data-layerstage-allow-overlap', first.element.element_id)) continue;
    const outer = intersect(first.element.bounds, second.element.bounds);
    if (outer.width <= 1 || outer.height <= 1) continue;
    let area = 0;
    for (const x of first.visible) {
      for (const y of second.visible) {
        const hit = intersect(x, y), candidate = hit.width * hit.height;
        if (hit.width > 1.25 && hit.height > 1.25 && candidate > Math.max(4, Math.min(x.width*x.height, y.width*y.height)*0.12)) { area = candidate; break; }
      }
      if (area) break;
    }
    if (area) finding('text_overlap', 'heuristic', 'review', first.element.element_id, 'Two independently identified text elements have intersecting character layout.', 'Visible character Range rectangles intersect by more than 12% of the smaller character box; intention and occlusion are not inferred.', { overlap_area_px: round(area) }, second.element.element_id);
    if (findings.length >= 160) { truncated = true; break pairs; }
  }
  const failed = [...(document.fonts || [])].filter(face => face.status === 'error').slice(0, 32);
  const fontFailures = [];
  for (const face of failed) {
    const used = usedFamilies.get(family(face.family));
    if (!used) continue;
    fontFailures.push(face.family);
    finding('font_load_failure', 'technical', 'fix', used, 'A requested font face failed to load; the visible text may use a fallback.', 'FontFace.status is error for a family requested by visible DOM/SVG text.', { family: face.family });
  }
  return { frame: options.frame, time: options.time, elements: elements.filter(element => element.glyph_boxes.length), font_failures: fontFailures, findings, truncated };
})`;

export function sceneTextReviewScript(frame: number, time: number, width: number, height: number, minTextPx?: number): string {
  const minimum = typeof minTextPx === "number" && Number.isFinite(minTextPx) ? Math.max(4, Math.min(96, minTextPx)) : Math.max(12, Math.min(width, height) * 0.018);
  return `${MEASURE_TEXT}(${JSON.stringify({ frame, time, width, height, min_text_px: minimum })})`;
}
