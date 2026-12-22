// Source: results/final_results.json, frozen runtime retrieval, processing off.
import { results } from './results';
import type { LevelStat } from '@/components/ui/stats-2';

const scores = (level: LevelStat['level']) => {
  const { metrics } = results.levels[level].overall;
  return {
    level,
    hit1: metrics['hit@1'],
    mrr5: metrics['mrr@5'],
    recall5: metrics['recall@5'],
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
