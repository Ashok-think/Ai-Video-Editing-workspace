import type { Composition, PatchOp } from "@layerstage/core";

/** Fit the entire authored stage, including absolute animated positions, into a new frame. */
export function fitComposition(comp: Composition, width: number, height: number): PatchOp[] {
  const scale = Math.min(width / comp.stage.width, height / comp.stage.height);
  const x = (width - comp.stage.width * scale) / 2;
  const y = (height - comp.stage.height * scale) / 2;
  const ops: PatchOp[] = [{ op:"update_composition", composition_id:comp.composition_id, set:{stage:{width,height}} }];
  for (const node of comp.nodes) {
    if (node.type === "audio") continue;
    const t = node.transform;
    ops.push({ op:"update_node",node_id:node.node_id,set:{
      transform:{x:t.x * scale+x, y:t.y * scale+y, width:t.width * scale, height:t.height * scale},
      ...(node.type === "text" ? {style:{size:Math.max(1,node.style.size*scale),letter_spacing:node.style.letter_spacing*scale}} : {}),
    }});
    if (node.animations?.some((a) => a.property === "x" || a.property === "y")) {
      ops.push({op:"set_animations",node_id:node.node_id,animations:node.animations.map((a) =>
        a.property === "x" || a.property === "y" ? {...a,keys:a.keys.map((key) => ({...key,value:key.value*scale+(a.property === "x" ? x : y)}))} : a
      )});
    }
  }
  return ops;
}
