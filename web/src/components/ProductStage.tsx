import { ArrowUpRight } from 'lucide-react';
import { significanceNote, speedNote, speedTradeoff } from '@/data/evaluation';
import { withBase } from '@/lib/paths';
import Stats2, { type LevelStat } from './ui/stats-2';
export default function ProductStage({ stats }: { stats: LevelStat[] }) {
  return (
    <div className="product-stage">
      <div className="hero-stat-panel">
        <p className="eyebrow">SEARCH ACCURACY · HIT@1</p>
        <p className="text-body text-muted-foreground mt-2 mb-5">
          Hit@1: how often the first result contained all the evidence needed to
          answer.
        </p>
        <Stats2 stats={stats} compact />
      </div>
      <p
        className="text-body text-muted-foreground mt-5"
        data-significance-note
      >
        {significanceNote}
      </p>
      <p className="mt-5">{speedTradeoff}</p>
      <p className="text-utility-nav text-muted-foreground mt-2">{speedNote}</p>
      <a
        className="pipeline-cta animated-button"
        href={withBase('/pipeline/')}
        data-astro-prefetch="viewport"
      >
        <span className="pipeline-cta-title">
          Explore the pipelines <ArrowUpRight size={24} aria-hidden="true" />
        </span>
        <span className="text-body text-muted-foreground mt-4">
          Pick Naive, Intermediate or Advanced and follow each stage.
        </span>
      </a>
    </div>
  );
}
