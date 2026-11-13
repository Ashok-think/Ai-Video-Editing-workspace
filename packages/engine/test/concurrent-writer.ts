// Child process used by store.test.ts: performs 10 independent edits on a shared project folder.
import { ProjectStore } from "../src/index.ts";

const [dir, worker] = process.argv.slice(2);
if (!dir || !worker) throw new Error("usage: concurrent-writer <dir> <worker>");
const store = await ProjectStore.open(dir);
for (let i = 0; i < 10; i++) {
  const result = await store.update(() => [{ op: "set_variable", name: `w${worker}.n${i}`, variable: { type: "text", value: String(i) } }]);
  if (!result.ok) {
    process.stderr.write(JSON.stringify(result));
    process.exit(1);
  }
}
