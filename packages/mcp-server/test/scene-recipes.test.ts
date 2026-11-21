import { describe, expect, it } from "vitest";
import { runInNewContext } from "node:vm";
import { sceneRecipes, recipeSource, type RecipeId } from "../src/scene-recipes.ts";

describe("original source recipes", () => {
  for (const id of Object.keys(sceneRecipes) as RecipeId[]) {
    it("seeks " + id + " deterministically with editable copy", () => {
      const html = recipeSource(id,1080,1920);
      const source = html.match(/<script>([\s\S]*)<\/script>/)![1]!;
      const subject = { tagName:"path", textContent:"", style:{} as Record<string,string>, transform:"", setAttribute(_key:string,value:string){this.transform=value;} };
      const title = {textContent:""};
      const window = {} as {layerstage:{seek(t:number):void}};
      runInNewContext(source,{window,URLSearchParams,location:{hash:"#params="+encodeURIComponent(JSON.stringify({headline:"Test title"}))},document:{fonts:{ready:Promise.resolve()},querySelector:(s:string)=>s==="h1"?title:subject}});
      expect(title.textContent).toBe("Test title");
      window.layerstage.seek(0.9); const first=JSON.stringify([subject.transform,subject.style]);
      window.layerstage.seek(0.1); window.layerstage.seek(0.9);
      expect(JSON.stringify([subject.transform,subject.style])).toBe(first);
    });
  }
});
