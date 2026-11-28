# Fast make.fun line diff

[![Diff two texts faster](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![Rank](https://make.fun/badge/diff-speed-01-run-20261126/Alex-J4096/makefun-diff-speed-20261127/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard)
[![Reward](https://make.fun/badge/diff-speed-01-run-20261126/Alex-J4096/makefun-diff-speed-20261127/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

The solver interns equal lines within each input pair. It finds ordered runs of unique lines and splits the search only when skipping a run would require more edits than a known valid alignment. An exact Myers search resolves the gaps with the reference deletion-first tie rule. Large ambiguous gaps use an admissible bound on the number of remaining matches.

Run the entry with Node and the competition kit's cases:

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=/path/to/kit/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```
