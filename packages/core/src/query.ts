import type { Composition, Node, Project } from "./schema.ts";
import { isTokenRef } from "./schema.ts";

export interface NodeLocation {
  composition: Composition;
  compositionIndex: number;
  node: Node;
  nodeIndex: number;
}

export function findComposition(project: Project, compositionId: string): Composition | undefined {
  return project.compositions.find((c) => c.composition_id === compositionId);
}

export function findNode(project: Project, nodeId: string): NodeLocation | undefined {
  for (let ci = 0; ci < project.compositions.length; ci++) {
    const composition = project.compositions[ci]!;
    const nodeIndex = composition.nodes.findIndex((n) => n.node_id === nodeId);
    if (nodeIndex >= 0) {
      return { composition, compositionIndex: ci, node: composition.nodes[nodeIndex]!, nodeIndex };
    }
  }
  return undefined;
}

export interface NodeDependencies {
  tokens: Set<string>;
  variables: Set<string>;
  assets: Set<string>;
}

/** Tokens, variables and assets a node reads. Font tokens include the font asset they point at. */
export function nodeDependencies(project: Project, node: Node): NodeDependencies {
  const deps: NodeDependencies = { tokens: new Set(), variables: new Set(), assets: new Set() };
  const paint = (p: unknown) => {
    if (isTokenRef(p)) deps.tokens.add(p.token);
  };
  switch (node.type) {
    case "text": {
      if ("variable" in node.text) deps.variables.add(node.text.variable);
      paint(node.style.color);
      paint(node.style.outline?.paint);
      paint(node.style.shadow?.paint);
      paint(node.style.box?.paint);
      const font = node.style.font;
      if (isTokenRef(font)) {
        deps.tokens.add(font.token);
        const token = project.tokens[font.token];
        if (token?.type === "font") deps.assets.add(token.asset_id);
      } else {
        deps.assets.add(font.asset_id);
      }
      break;
    }
    case "image":
    case "video":
    case "audio":
      deps.assets.add(node.asset_id);
      break;
    case "rect":
      paint(node.fill);
      if (node.stroke) paint(node.stroke.paint);
      break;
  }
  return deps;
}

export function compositionDependencies(project: Project, composition: Composition): NodeDependencies {
  const deps: NodeDependencies = { tokens: new Set(), variables: new Set(), assets: new Set() };
  if (isTokenRef(composition.stage.background)) deps.tokens.add(composition.stage.background.token);
  for (const node of composition.nodes) {
    const nd = nodeDependencies(project, node);
    nd.tokens.forEach((t) => deps.tokens.add(t));
    nd.variables.forEach((v) => deps.variables.add(v));
    nd.assets.forEach((a) => deps.assets.add(a));
  }
  return deps;
}

/** Which compositions use a variable or token. Used to tell the user and the agent what an edit will touch. */
export function usageOf(project: Project, kind: "variable" | "token", name: string): string[] {
  return project.compositions
    .filter((c) => {
      const deps = compositionDependencies(project, c);
      return kind === "variable" ? deps.variables.has(name) : deps.tokens.has(name);
    })
    .map((c) => c.composition_id);
}
