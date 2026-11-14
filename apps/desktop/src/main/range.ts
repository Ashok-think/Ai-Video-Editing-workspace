/**
 * Parses a single HTTP "bytes=a-b" range for a file of `size` bytes.
 * Returns undefined for no range (or one we choose to ignore, such as
 * multiple ranges) and "invalid" when the range cannot be satisfied.
 */
export function parseRange(header: string | null | undefined, size: number): [number, number] | undefined | "invalid" {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (m[1] === "" && m[2] === "")) return undefined;
  let start: number;
  let end: number;
  if (m[1] === "") {
    // Suffix range: the last N bytes.
    const n = Number(m[2]);
    if (n === 0) return "invalid";
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return "invalid";
  return [start, end];
}
