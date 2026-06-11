# ygo-analyzer

> A browser-based analytics dashboard for Yu-Gi-Oh! match data — load a CSV export, pick a player, and get per-card win-rate deltas, hand impact analysis, and side-by-side opponent comparison.

A single-page React app (Vite + React 19, no backend) that turns thousands of structured replay records into actionable signals: *"holding this card raises my win rate from 41% to 73%"* / *"opponent has handtrap X in 38% of openings against me."*

## Why this exists

Once you have a few thousand match records (see [ygo-feishu-sync](https://github.com/RemarkWang/ygo-feishu-sync) for how I collect them), the bottleneck shifts from *"do I have data?"* to *"can I look at the data in a way that's useful?"*

This tool answers questions like:

- **Conditional win rate** — for each card in my deck, what's my win rate when I open with it vs without?
- **Symmetric opponent view** — same analysis, but for the opponent's hands against me
- **Draw rate** — how often does each card actually show up in an opening hand?
- **Card-type bucketing** — handtraps, traps, spells, monsters detected by heuristic name-matching

All client-side. Drop a CSV in, no upload, no analytics, no auth.

## Architecture

```
CSV file → parseRealCSV()              ← 50-line streaming CSV parser
        ↓
   raw match records
        ↓
   normalizeMatches(myNames)           ← rebases p0/p1 into me/op perspective
        ↓
   per-match { my*, op* } records
        ↓
   analyzeCards(matches, "my" | "op")  ← computes win/draw rates, hand delta
        ↓
   sortable table of cards with conditional stats
```

All logic lives in `src/App.jsx` (~600 lines, deliberately one file).

## What's interesting in the code

- **Custom CSV parser** that handles quoted fields with embedded newlines (matching the format produced by [ygo-feishu-sync](https://github.com/RemarkWang/ygo-feishu-sync)). Faster than `papaparse` for this specific shape and zero dependencies.
- **Player normalization** turns `player0_*` / `player1_*` columns into "me" / "op" without losing data — the user picks which names count as "me" and unmatched matches are dropped.
- **Hand-conditional win rate delta** is the headline metric: `WR(hand_contains_X) − WR(hand_doesn't_contain_X)`. A positive delta means the card is doing real work; a negative one means it's a brick or worse-than-replacement.
- **Card-type heuristics** are name-keyword based (Chinese card names) — not perfect, but good enough to color-code the table without a card database.

## Quick start

```bash
npm install
npm run dev
# open http://localhost:5173
```

Then drag a CSV exported from [ygo-feishu-sync](https://github.com/RemarkWang/ygo-feishu-sync) (or any CSV matching the same schema) into the page, type your player name(s) in the input, and explore.

## CSV format expected

| Column | Type | Example |
|---|---|---|
| `match_id` | string | `2025-12-01-001` |
| `played_at` | ISO date | `2025-12-01T19:42:00Z` |
| `player0_name`, `player1_name` | string | |
| `player0_is_first`, `player1_is_first` | `True` / `False` | |
| `player0_deck_name`, `player1_deck_name` | string | |
| `player0_opening_hand`, `player1_opening_hand` | `\|`-separated card names | `灰流丽\|唱片师\|...` |
| `player0_main_cards`, `player1_main_cards` | `\|`-separated card names | |
| `winner`, `win_reason` | string | |
| `final_lp_p0`, `final_lp_p1` | int | |

This is the same schema [ygo-feishu-sync](https://github.com/RemarkWang/ygo-feishu-sync) writes.

## Stack

- **Vite 8** + **React 19**
- No router, no state library, no UI framework — just `useState` + `useMemo` + `useCallback`
- ESLint with `react-hooks` and `react-refresh`
- Built as a static SPA: `npm run build` → `dist/` → drop on any static host

## Related repositories

- [RemarkWang/ygo-feishu-sync](https://github.com/RemarkWang/ygo-feishu-sync) — Produces the CSVs this tool consumes
- [RemarkWang/yugioh-kt-copilot](https://github.com/RemarkWang/yugioh-kt-copilot) — Uses the same conditional-WR insights to inform decision-tree priors
- [RemarkWang/yrp-parser](https://github.com/RemarkWang/yrp-parser) — The replay-format parser underneath everything

## License

[MIT](LICENSE) — Tairan Wang, 2026.
