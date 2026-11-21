import { _electron as electron, test, expect } from "@playwright/test";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("Studio duration, canvas ratio, real tile drag and nonblocking activity", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "layerstage42-ui-"));
  const executablePath = process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app = await electron.launch({ ...(executablePath ? { executablePath, args: [] } : { args:[path.resolve("out/main/index.js")] }), env:{ ...process.env, LAYERSTAGE_USER_DATA:dir, LAYERSTAGE_PROJECTS_DIR:path.join(dir,"projects"), LAYERSTAGE_NO_UPDATES:"1" } });
  try {
    const page = await app.firstWindow();
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.setSize(1366,768));
    const proof = process.env.LAYERSTAGE_PROOF_DIR;
    await page.getByTestId("creative-studio").click();
    await page.getByTestId("ai-prompt").fill("Make a 40-second landscape tech reel about open source media tools");
    await expect(page.locator(".studio-start")).toContainText("40 s");
    await expect(page.getByTestId("ai-duration")).toBeHidden();
    if (proof) await page.screenshot({path:path.join(proof,"01-studio.png")});
    await page.getByTestId("modal-close").click();
    await page.getByTestId("new-video-16:9").click();
    await expect(page.getByTestId("canvas-ratio")).toHaveValue("16:9");
    await page.getByTestId("canvas-ratio").selectOption("1:1");
    await expect(page.getByTestId("canvas-ratio")).toHaveValue("1:1");
    await page.getByTestId("tl-undo").click();
    await expect(page.getByTestId("canvas-ratio")).toHaveValue("16:9");
    if (proof) await page.screenshot({path:path.join(proof,"02-canvas.png")});
    await page.getByTestId("go-home").click();
    await page.getByTestId("project-Launch kit").getByRole("button").first().click();
    await page.getByTestId("comp-reel").click();
    const file = path.join(dir,"projects","launch-kit","project.json");
    const count = async () => JSON.parse(await readFile(file,"utf8")).compositions.find((c:{composition_id:string})=>c.composition_id==="reel").nodes.length;
    const before = await count();
    const tile = page.locator('[data-testid^="media-"][draggable="true"]').first();
    await tile.dragTo(page.getByTestId("timeline"));
    await expect.poll(count).toBe(before+1);
    await page.getByTestId("tl-undo").click();
    await expect.poll(count).toBe(before);
    await page.getByTestId("open-pro").click();
    await expect(page.getByTestId("pro-panel")).toBeVisible();
    await expect(page.getByTestId("pro-panel")).toHaveJSProperty("tagName","ASIDE");
    const drawer = await page.getByTestId("pro-panel").boundingBox();
    const chat = await page.getByTestId("agent-panel").boundingBox();
    expect(drawer!.x + drawer!.width).toBeLessThanOrEqual(chat!.x + 1);
    await expect(page.getByTestId("composer")).toBeVisible();
    if (proof) await page.screenshot({path:path.join(proof,"04-activity.png")});
  } finally {await app.close();}
});
test("file drops reach their own target and workspace focus keeps the draft",async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),"layerstage42-drop-"));
  const executablePath=process.env.LAYERSTAGE_APP_EXECUTABLE;
  const app=await electron.launch({...(executablePath?{executablePath,args:[]}:{args:[path.resolve("out/main/index.js")]}),env:{...process.env,LAYERSTAGE_USER_DATA:dir,LAYERSTAGE_PROJECTS_DIR:path.join(dir,"projects"),LAYERSTAGE_NO_UPDATES:"1"}});
  try {
    const page=await app.firstWindow();
    await page.getByTestId("new-video-16:9").click();
    const drop=async(target:string,file:string)=>{
      await page.locator(target).waitFor({state:"visible"});
      await page.evaluate(()=>{const el=document.createElement("input");el.type="file";el.id="native-drop-fixture";document.body.append(el);});
      await page.locator("#native-drop-fixture").setInputFiles(path.resolve("../../examples/launch-kit/assets",file));
      await page.evaluate(({target})=>{
        const input=document.querySelector<HTMLInputElement>("#native-drop-fixture")!;
        const transfer=new DataTransfer();transfer.items.add(input.files![0]!);
        const element=document.querySelector(target)!;const rect=element.getBoundingClientRect();
        for(const type of ["dragenter","dragover","drop"])element.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer,clientX:rect.left+12,clientY:rect.top+12}));
        input.remove();
      },{target});
    };
    await drop('[data-testid="media-panel"]',"logo-mark.png");
    await expect(page.getByTestId("media-logo-mark")).toBeVisible();
    await drop('[data-testid="timeline"]',"whoosh.ogg");
    await expect(page.locator('[data-testid^="clip-"]').first()).toBeVisible();
    await page.getByTestId("composer").fill("Keep this draft while switching panels");
    await drop(".composer","motion-loop.webm");
    await expect(page.locator(".mention-row")).toContainText("motion-loop");
    await page.getByLabel("Workspace focus").selectOption("canvas");
    await page.getByLabel("Workspace focus").selectOption("split");
    await expect(page.getByTestId("composer")).toHaveValue("Keep this draft while switching panels");
    await expect(page.locator(".mention-row")).toContainText("motion-loop");
    for(const [width,height] of [[1366,768],[1536,864],[1920,1080]] as const) {
      await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0]!.setSize(size[0]!,size[1]!),[width,height]);
      await expect(page.getByTestId("send")).toBeInViewport();
      if(process.env.LAYERSTAGE_PROOF_DIR)await page.screenshot({path:path.join(process.env.LAYERSTAGE_PROOF_DIR,"03-chat-"+width+".png")});
    }
  }finally{await app.close();}
});
