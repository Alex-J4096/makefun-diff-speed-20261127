// Bounds for the exact Myers search, on two arrays of per-case integer line IDs.
// Separate lines into globally unique common tokens, other common tokens, and
// tokens absent from one side. Any common subsequence partitions the same way.
export function prepareBounds(oldIDs, newIDs) {
  const n = oldIDs.length;
  const m = newIDs.length;
  let maxID = 0;
  for (const id of oldIDs) if (id > maxID) maxID = id;
  for (const id of newIDs) if (id > maxID) maxID = id;

  // Zero means missing, -1 repeated, otherwise the one-based position.
  const oldPos = new Int32Array(maxID + 1);
  const newPos = new Int32Array(maxID + 1);
  for (let i = 0; i < n; i++) {
    const id = oldIDs[i];
    oldPos[id] = oldPos[id] === 0 ? i + 1 : -1;
  }
  for (let i = 0; i < m; i++) {
    const id = newIDs[i];
    newPos[id] = newPos[id] === 0 ? i + 1 : -1;
  }

  const oldLIS = new Int32Array(n + 1);
  const newLIS = new Int32Array(m + 1);
  const oldRepeated = new Int32Array(n + 1);
  const newRepeated = new Int32Array(m + 1);
  const tails = new Int32Array(Math.min(n, m));
  const indices = new Int32Array(tails.length);
  const next = new Int32Array(n);
  let longest = 0;
  for (let i = n - 1; i >= 0; i--) {
    const id = oldIDs[i];
    const p = newPos[id];
    const unique = oldPos[id] > 0 && p > 0;
    oldRepeated[i] = oldRepeated[i + 1] + Number(!unique && p !== 0);
    if (unique) {
      // Traverse both axes back to front. Among unique lines a common
      // subsequence is exactly an increasing subsequence of reversed positions.
      const reversePos = m - p;
      let slot = longest;
      if (longest && reversePos < tails[longest - 1]) {
        let low = 0;
        while (low < slot) {
          const mid = (low + slot) >>> 1;
          if (tails[mid] < reversePos) low = mid + 1;
          else slot = mid;
        }
      }
      next[i] = slot ? indices[slot - 1] : n;
      indices[slot] = i;
      tails[slot] = reversePos;
      if (slot === longest) longest++;
      newLIS[p - 1] = slot + 1;
    }
    oldLIS[i] = longest;
  }
  for (let j = m - 1; j >= 0; j--) {
    const id = newIDs[j];
    const p = oldPos[id];
    newRepeated[j] = newRepeated[j + 1] + Number(p !== 0 && (p < 0 || newPos[id] < 0));
    newLIS[j] = Math.max(newLIS[j], newLIS[j + 1]);
  }

  // Use one actual unique-line LIS as a candidate alignment. For each gap
  // its common ends are free matches, as is the exact LCS of a small middle.
  // Skipping a large middle only loosens the upper bound. The exact search
  // never has to use the anchors or make their tie-breaking decisions.
  let matched = longest;
  let oldStart = 0;
  let newStart = 0;
  const scratch = new Int32Array(65);
  let anchor = longest ? indices[longest - 1] : n;
  while (true) {
    let a = oldStart;
    let b = newStart;
    let endA = anchor;
    let endB = anchor < n ? newPos[oldIDs[anchor]] - 1 : m;
    oldStart = endA + 1;
    newStart = endB + 1;
    while (a < endA && b < endB && oldIDs[a] === newIDs[b]) {
      a++; b++; matched++;
    }
    while (a < endA && b < endB && oldIDs[endA - 1] === newIDs[endB - 1]) {
      endA--; endB--; matched++;
    }
    const width = endB - b;
    if (a < endA && width > 0 && width <= 64 && width * (endA - a) <= 1024) {
      scratch.fill(0, 0, width + 1);
      for (; a < endA; a++) {
        let diagonal = 0;
        for (let k = 1; k <= width; k++) {
          const prior = scratch[k];
          scratch[k] = oldIDs[a] === newIDs[b + k - 1] ? diagonal + 1 : Math.max(prior, scratch[k - 1]);
          diagonal = prior;
        }
      }
      matched += scratch[width];
    }
    if (anchor === n) break;
    anchor = next[anchor];
  }
  // In a suffix rectangle (x,y), the unique part of any LCS is bounded by
  // both one-axis suffix LIS lengths. Repeated matches cannot exceed either
  // suffix's supply. Thus min(oldLIS[x],newLIS[y]) + min(oldRepeated[x],
  // newRepeated[y]) upper-bounds its LCS; remaining edit cost >= N+M-2*LCS.
  return { upper: n + m - 2 * matched, oldLIS, newLIS, oldRepeated, newRepeated };
}
