// Source: results/final_results.json, frozen runtime retrieval, processing off.
import { results } from './results';
import type { LevelStat } from '@/components/ui/stats-2';

const querySeconds = (level: LevelStat['level']) =>
  results.levels[level].saved_overall_at_cutoffs['5'].query_seconds;
const scores = (level: LevelStat['level']) => {
  const { metrics } = results.levels[level].overall;
  const seconds = querySeconds(level);
  return {
    level,
    rightPage: metrics['location_hit@5'],
    time:
      seconds < 1
        ? `${Math.round(seconds * 1000)} ms`
        : `${seconds.toFixed(1)} s`,
  };
};

export const levelStats: LevelStat[] = [
  {
    ...scores('L1'),
    name: 'Naive',
    description:
      'Page text, overlapping chunks and dense retrieval. A baseline you can follow.',
  },
  {
    ...scores('L2'),
    name: 'Intermediate',
    description:
      'Markdown, OCR and hybrid retrieval. Conversation history is planned for the hosted demo.',
  },
  {
    ...scores('L3'),
    name: 'Advanced',
    description:
      'Structured parsing, dense/sparse retrieval, reranking and parent context. Run this level locally.',
  },
];

export const searchOnlyNote =
  'These scores measure search only. Query rewriting, retries and answer writing were turned off.';

// Verdicts: results/comparison_table.md, "Existing paired comparisons". Hit@1 has no paired test.
// Passage caps: 1,500 tokens for Advanced's parents, 400 for the other levels' chunks.
export const significanceNote = `Measured on ${results.n_answerable} answerable questions. Advanced’s gains over Naive in MRR@5 and Recall@5 are statistically distinguishable; the Hit@5 differences are not, and Hit@1 was not tested. Advanced can also return longer passages than the other two levels, which can help its scores.`;

// comparison_table.md has no paired comparison for location_hit@5.
export const rightPageNote =
  'Right page found has no published significance test either, and Advanced’s longer passages can help that score too.';

export const speedNote =
  'Mean local retrieval time from the saved evaluation run. Not a benchmark; answer generation is not included.';
const slowdown = Number(
  (querySeconds('L3') / querySeconds('L1')).toPrecision(2),
);
export const speedTradeoff = `Advanced puts complete evidence first more often, but takes about ${slowdown} times as long as Naive.`;
