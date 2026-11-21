import path from "node:path";
import os from "node:os";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { Unzip, UnzipInflate } from "fflate";
import { AUDIO_EXTENSIONS } from "@layerstage/engine";

const maxBytes = 256 * 1024 * 1024;
const audio = (name: string) => AUDIO_EXTENSIONS.some((ext) => path.extname(name).toLowerCase() === ext);

export async function withSoundPack<T>(source: string, kind: "folder" | "zip", consume: (files: string[]) => Promise<T>): Promise<T> {
  let total = 0;
  const files: string[] = [];
  const check = (size: number) => {
    total += size;
    if (total > maxBytes || files.length > 200) throw new Error("Choose up to 200 audio files totaling 256 MB per import.");
  };
  if (kind === "folder") {
    const scan = async (dir: string, depth: number) => {
      if (depth > 12) throw new Error("Sound pack folders may be nested up to 12 levels.");
      for (const entry of await readdir(dir,{withFileTypes:true})) {
        const file = path.join(dir,entry.name);
        if (entry.isDirectory()) await scan(file,depth+1);
        else if (entry.isFile() && audio(entry.name)) { files.push(file); check((await stat(file)).size); }
      }
    };
    await scan(source,0);
    return consume(files);
  }
  if ((await stat(source)).size > maxBytes) throw new Error("ZIP exceeds 256 MB.");
  const bytes = await readFile(source);
  const staging = await mkdtemp(path.join(os.tmpdir(),"layerstage-sounds-"));
  try {
    const writes: {file:string; chunks:Uint8Array[]}[] = [];
    const archive = new Unzip((entry) => {
      if (!audio(entry.name)) return;
      const relative = entry.name.replaceAll("\\","/");
      if (relative.startsWith("/") || relative.includes(":") || relative.split("/").some((part) => part === "..")) throw new Error("Unsafe path in sound pack.");
      const name = path.basename(relative).replace(/[^a-zA-Z0-9._ -]/g,"_").slice(-90);
      const file = path.join(staging, String(files.length+1) + "-" + name);
      files.push(file); check(0);
      const chunks:Uint8Array[] = [];
      writes.push({file,chunks});
      entry.ondata = (error,data) => { if (error) throw error; check(data.length); chunks.push(data.slice()); };
      entry.start();
    });
    archive.register(UnzipInflate);
    for (let i=0;i<bytes.length;i+=4096) archive.push(bytes.subarray(i,i+4096),i+4096>=bytes.length);
    for (const {file,chunks} of writes) await writeFile(file,Buffer.concat(chunks));
    return await consume(files);
  } finally { await rm(staging,{recursive:true,force:true}); }
}
