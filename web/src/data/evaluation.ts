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

export const evaluationNote = `${results.n_total} saved questions; ${results.n_answerable} answerable. Processing, rewriting, retries and generation off. Overall Hit@5 differences are not statistically distinguishable in this dataset.`;
