/** Self-check of compare.ts: CIEDE2000 against published test pairs (Sharma, Wu and Dalal 2005), KS and Pearson on known inputs. */
import { deltaE2000, hexToLab, ks2, pearson } from "./compare.ts";

const pairs: [[number, number, number], [number, number, number], number][] = [
  [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
  [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
  [[50, 2.5, 0], [73, 25, -18], 27.1492],
  [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
  [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
];
let ok = true;
for (const [a, b, want] of pairs) {
  const got = deltaE2000(a, b);
  const pass = Math.abs(got - want) < 1e-3;
  ok &&= pass;
  console.log(`dE2000 ${got.toFixed(4)} want ${want} ${pass ? "ok" : "FAIL"}`);
}
const white = hexToLab("#ffffff");
console.log(`white Lab ${white.map((v) => v.toFixed(2)).join(", ")} (want 100, 0, 0)`);
ok &&= Math.abs(white[0] - 100) < 0.02 && Math.abs(white[1]) < 0.02 && Math.abs(white[2]) < 0.02;
const same = ks2([1, 2, 3, 4], [1, 2, 3, 4]);
const apart = ks2([1, 2, 3], [10, 11, 12]);
console.log(`KS same ${same.d} (want 0), apart ${apart.d} (want 1)`);
ok &&= same.d === 0 && apart.d === 1;
console.log(`pearson ${pearson([1, 2, 3, 4], [2, 4, 6, 8])} (want 1), ${pearson([1, 2, 3, 4], [4, 3, 2, 1])} (want -1)`);
ok &&= pearson([1, 2, 3, 4], [2, 4, 6, 8]) === 1 && pearson([1, 2, 3, 4], [4, 3, 2, 1]) === -1;
console.log(ok ? "ALL OK" : "SOME FAILED");
process.exit(ok ? 0 : 1);
