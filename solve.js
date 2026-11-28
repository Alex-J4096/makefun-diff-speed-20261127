import { prepareBounds } from './anchors.js';

// makefun-diff 1.0.0: make.fun's own line diff (MIT, LICENSE), derived from jsdiff 9.0.0's Myers line diff (its
// src/diff/base.js and src/diff/line.js, BSD-3-Clause, Copyright (c) 2009-2015, Kevin Decker; NOTICE carries its
// licence word for word). diffPatch({ old, new }) returns make.fun's own patch of the two texts, a string, by the rule
// below; jsdiff's own patch and its own choice between equally short edit scripts are not this rule's.
//
// Lines. A text is cut after every "\n" (the only separator; a "\r" is part of its line), and a last line with no "\n"
// is a line too, one that ends its file without a newline. The empty text has no lines; "\n" has one, an empty line.
// Two lines are equal when they are the same code units, their "\n" (or its absence) included.
//
// The edit script. The lines both texts share at their start are kept (the longest common prefix), then the lines
// both share at their end, of the lines left (the longest common suffix). Between them, Myers's greedy search runs
// from the first lines: for d = 0, 1, 2, ... edits and each diagonal k = x - y from -d to d in steps of 2 (x old lines
// and y new lines consumed), the furthest point a path of d edits reaches on k is either one old line past the
// furthest (d-1)-point on diagonal k - 1 (a deletion) or one new line past the furthest (d-1)-point on diagonal k + 1
// (an insertion), whichever lies further into the old text, and the deletion when both reach the same point; a move
// past the end of either text is no candidate, and jsdiff's pruning of diagonals at the edges is not done. From that
// point the path keeps every line equal in both texts as far as it can. The first path to reach the ends of both
// texts is the edit script, with the path it extends (and its own history) as its history.
//
// The patch. A first line "makefun-diff/1 old=<N> new=<M> hunks=<H> deleted=<D> inserted=<I>" (the texts' line
// counts, the hunks and the deleted and inserted lines), then each hunk: a line "@ <os> <ol> <ns> <nl>", where os is
// one more than the old lines before the hunk and ol the old lines it covers (ns and nl the same in the new text),
// then one line per line it covers: "=" and the line for a kept line, "-" for a deleted one, "+" for an inserted
// one. Each run of changes between two kept lines lists its deletions, then its insertions. A hunk holds every change
// run with up to 3 kept lines before and after it, and two runs with at most 6 kept lines between them share a
// hunk, every kept line between them shown. A line that ends its file without a newline is written with one and
// followed by a line "%". Identical texts are the first line alone, hunks=0.

/** The patch's first word. */
export const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
export const CONTEXT = 3;

/** The op of a kept, a deleted and an inserted line, as the patch writes them. */
const KEEP = '=';
const DELETE = '-';
const INSERT = '+';

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
export function tokenize(text) {
  const lines = [];
  let start = 0;
  for (let end = text.indexOf('\n'); end !== -1; end = text.indexOf('\n', start)) {
    lines.push(text.slice(start, end + 1));
    start = end + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

// Reuse the old IDs when a run continues in the new text. The map stores
// one representative old index for each value, and fresh IDs for new-only lines.
function encodePair(oldLines, newLines) {
  const dictionary = new Map();
  const oldIDs = new Uint32Array(oldLines.length);
  const newIDs = new Uint32Array(newLines.length);
  for (let i = 0; i < oldLines.length; i++) {
    const line = oldLines[i];
    let id = dictionary.get(line);
    if (id === undefined) {
      id = i + 1;
      dictionary.set(line, id);
    }
    oldIDs[i] = id;
  }
  let next = 0;
  let newID = oldLines.length;
  for (let i = 0; i < newLines.length; i++) {
    const line = newLines[i];
    if (line === oldLines[next]) {
      newIDs[i] = oldIDs[next++];
    } else {
      let id = dictionary.get(line);
      if (id === undefined) {
        id = ++newID;
        dictionary.set(line, id);
      }
      newIDs[i] = id;
      next = id;
    }
  }
  return [oldIDs, newIDs];
}

// ---------------------------------------------------------------- Myers's search (after jsdiff 9.0.0 base.js)

// Store consumed positions by diagonal. Only matching runs need history:
// between two matches, the patch always emits deletions before insertions.

function editRuns(oldTokens, newTokens) {
  if (oldTokens.length + newTokens.length < 256) return editRegion(oldTokens, newTokens);
  const n = oldTokens.length;
  const m = newTokens.length;
  let largest = 0;
  for (const id of oldTokens) largest = Math.max(largest, id);
  for (const id of newTokens) largest = Math.max(largest, id);

  // Zero means absent, -1 ambiguous, positive values are one-based positions.
  const positions = (tokens) => {
    const pos = new Int32Array(largest + 1);
    for (let i = 0; i < tokens.length; i++) {
      const id = tokens[i];
      pos[id] = pos[id] === 0 ? i + 1 : -1;
    }
    return pos;
  };
  const oldPos = positions(oldTokens);
  const newPos = positions(newTokens);
  // Select a longest increasing chain of unique-line pairs. In particular a
  // moved block should not displace thousands of later in-order candidates.
  const tail = new Int32Array(Math.min(n, m));
  const link = new Int32Array(n);
  let length = 0;
  let hasCommonLine = false;
  for (let x = 0; x < n; x++) {
    const id = oldTokens[x];
    const j = newPos[id];
    if (j !== 0) hasCommonLine = true;
    if (oldPos[id] < 1 || j < 1) continue;
    let slot = length;
    if (length && j < newPos[oldTokens[tail[length - 1]]]) {
      let lo = 0;
      while (lo < slot) {
        const mid = (lo + slot) >>> 1;
        if (newPos[oldTokens[tail[mid]]] < j) lo = mid + 1;
        else slot = mid;
      }
    }
    link[x] = slot ? tail[slot - 1] : -1;
    tail[slot] = x;
    if (slot === length) length++;
  }
  if (!hasCommonLine) return [{ kind: DELETE, count: n }, { kind: INSERT, count: m }];
  const chosen = new Uint8Array(n);
  for (let x = length ? tail[length - 1] : -1; x >= 0; x = link[x]) chosen[x] = 1;
  const anchors = [];
  let nextNew = 0;
  for (let x = 0; x < n; x++) {
    const id = oldTokens[x];
    if (!chosen[x] || newPos[id] <= nextNew) continue;
    let i = x;
    let j = newPos[id] - 1;
    let count = 0;
    let last = x;
    while (i < n && j < m && oldTokens[i] === newTokens[j]) {
      if (chosen[i]) {
        count++;
        last = i;
      }
      i++;
      j++;
    }
    if (count >= 4) {
      const y = newPos[oldTokens[last]] - 1;
      anchors.push({ x: last, y, weight: 2 * count });
      nextNew = y + 1;
      x = last;
    }
  }
  if (anchors.length === 0) return editRegion(oldTokens, newTokens);

  // For each gap construct an attainable script, and count the lines whose
  // absence in the opposite file forces an edit on every possible script.
  const slack = [];
  let fromX = 0;
  let fromY = 0;
  for (let a = 0; a <= anchors.length; a++) {
    const endX = anchors[a]?.x ?? n;
    const endY = anchors[a]?.y ?? m;
    let forced = 0;
    for (let x = fromX; x < endX; x++) if (!newPos[oldTokens[x]]) forced++;
    for (let y = fromY; y < endY; y++) if (!oldPos[newTokens[y]]) forced++;
    let x = fromX;
    let y = fromY;
    let rightX = endX;
    let rightY = endY;
    while (x < rightX && y < rightY && oldTokens[x] === newTokens[y]) { x++; y++; }
    while (x < rightX && y < rightY && oldTokens[rightX - 1] === newTokens[rightY - 1]) { rightX--; rightY--; }
    let cost = rightX - x + rightY - y;
    // Every in-order match saves two edits in this feasible script.
    while (x < rightX && y < rightY) {
      const id = oldTokens[x++];
      if (id === newTokens[y]) {
        cost -= 2; y++;
      } else if (chosen[x - 1] && newPos[id] > y && newPos[id] <= rightY) {
        cost -= 2; y = newPos[id];
      }
    }
    slack.push(cost - forced);
    fromX = endX + 1;
    fromY = endY + 1;
  }

  // Missing an anchor in a greedy path means missing every unique line
  // in its witness run: matching any of them snakes directly to the anchor.
  // The old and new copies then both cost edits, independently of absent
  // lines and of the witnesses of every other missed anchor.
  // For any consecutive stretch l..r of missed anchors between two kept
  // boundaries, sum(weight[l..r]) <= sum(slack[l..r+1]); otherwise its path
  // would cost more than the attainable script between those boundaries.
  // Prefix/suffix extrema check all stretches covering each pivot in O(k).
  const right = new Float64Array(anchors.length);
  const left = new Float64Array(anchors.length);
  let balance = 0;
  let maxLeft = -Infinity;
  for (let i = 0; i < anchors.length; i++) {
    maxLeft = Math.max(maxLeft, balance);
    left[i] = maxLeft;
    balance += anchors[i].weight - slack[i];
    right[i] = balance - slack[i + 1];
  }
  let minRight = Infinity;
  for (let i = anchors.length - 1; i >= 0; i--) {
    minRight = Math.min(minRight, right[i]);
    right[i] = minRight;
  }

  const runs = [];
  let startX = 0;
  let startY = 0;
  function appendRegion(endX, endY) {
    const part = editRegion(oldTokens.subarray(startX, endX), newTokens.subarray(startY, endY));
    for (const run of part) runs.push(run);
  }
  for (let i = 0; i < anchors.length; i++) {
    if (right[i] <= left[i]) continue;
    const { x, y } = anchors[i];
    appendRegion(x, y);
    runs.push({ kind: KEEP, count: 1 });
    startX = x + 1;
    startY = y + 1;
  }
  appendRegion(n, m);
  return runs;
}

function editRegion(oldTokens, newTokens) {
  const n = oldTokens.length;
  const m = newTokens.length;
  let prefix = 0;
  while (prefix < n && prefix < m && oldTokens[prefix] === newTokens[prefix]) prefix++;
  if (prefix) {
    const part = editRegion(oldTokens.subarray(prefix), newTokens.subarray(prefix));
    part.unshift({ kind: KEEP, count: prefix });
    return part;
  }
  if (!n) return m ? [{ kind: INSERT, count: m }] : [];
  if (!m) return [{ kind: DELETE, count: n }];
  // For larger unsplit regions retain only frontier states whose remaining
  // distance can still fit an actual complete script.
  const bounds = n + m >= 2048 ? prepareBounds(oldTokens, newTokens) : null;
  const offset = m + 1;
  const furthest = new Int32Array(n + m + 3).fill(-1);
  const histories = new Int32Array(furthest.length);
  const snakes = [0];
  furthest[offset] = 0; // The region starts at its first mismatch.

  for (let edits = 1; edits <= n + m; edits++) {
    // A path cannot perform more than n deletions or m insertions.
    const first = Math.max(-edits, edits - 2 * m);
    const last = Math.min(edits, 2 * n - edits);
    for (let diagonal = first; diagonal <= last; diagonal += 2) {
      const slot = offset + diagonal;
      const remove = furthest[slot - 1];
      const add = furthest[slot + 1];
      const byDeletion = remove >= 0 && remove < n ? remove + 1 : -1;
      const byInsertion = add >= 0 && add - diagonal <= m ? add : -1;
      if (byDeletion < 0 && byInsertion < 0) {
        furthest[slot] = -1;
        continue;
      }
      const from = byDeletion >= byInsertion ? slot - 1 : slot + 1;
      const start = furthest[from] + Number(from < slot);
      let x = start;
      let y = start - diagonal;
      while (x < n && y < m && oldTokens[x] === newTokens[y]) {
        x++;
        y++;
      }
      if (bounds) {
        const possible = Math.min(bounds.oldLIS[x], bounds.newLIS[y])
          + Math.min(bounds.oldRepeated[x], bounds.newRepeated[y]);
        if (edits + n - x + m - y - 2 * possible > bounds.upper) {
          furthest[slot] = -1;
          continue;
        }
      }
      let history = histories[from];
      if (x > start) {
        const record = snakes.length;
        snakes.push(history, start, start - diagonal, x - start);
        history = record;
      }
      if (x === n && y === m) {
        const runs = [];
        for (let record = history; record; record = snakes[record]) {
          const oldStart = snakes[record + 1];
          const newStart = snakes[record + 2];
          const count = snakes[record + 3];
          if (y > newStart + count) runs.push({ kind: INSERT, count: y - newStart - count });
          if (x > oldStart + count) runs.push({ kind: DELETE, count: x - oldStart - count });
          runs.push({ kind: KEEP, count });
          x = oldStart;
          y = newStart;
        }
        if (y) runs.push({ kind: INSERT, count: y });
        if (x) runs.push({ kind: DELETE, count: x });
        return runs.reverse();
      }
      furthest[slot] = x;
      histories[slot] = history;
    }
    // Clear the obsolete boundary diagonals before the next iteration.
    furthest[offset + first - 1] = -1;
    furthest[offset + last + 1] = -1;
  }
  return [];
}

// ---------------------------------------------------------------- the patch

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** make.fun's own patch of input.old into input.new (the header). */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  const oldMiddle = a.slice(prefix, n - suffix);
  const newMiddle = b.slice(prefix, m - suffix);
  if (!oldMiddle.length || !newMiddle.length) {
    if (oldMiddle.length) runs.push({ kind: DELETE, count: oldMiddle.length });
    if (newMiddle.length) runs.push({ kind: INSERT, count: newMiddle.length });
  } else {
    const [oldIDs, newIDs] = encodePair(oldMiddle, newMiddle);
    for (const r of editRuns(oldIDs, newIDs)) {
      runs.push(r);
    }
  }
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes.at(-1);
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.at(-1);
    const prev = h?.at(-1);
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h.at(-1);
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE, a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT, b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, a[at]));
  }
  return out.join('');
}
