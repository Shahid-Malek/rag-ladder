import { ArrowUpRight } from 'lucide-react';
import { withBase } from '@/lib/paths';
export interface LevelStat {
  level: 'L1' | 'L2' | 'L3';
  name: string;
  hit1: number;
  mrr5: number;
  recall5: number;
  time: string;
  description: string;
}
export default function Stats2({
  stats,
  compact = false,
}: {
  stats: LevelStat[];
  compact?: boolean;
}) {
  return (
    <div
      className={`stats-grid reactive-group ${compact ? 'stats-compact' : ''}`}
    >
      {stats.map((stat) => (
        <a
          key={stat.level}
          className="stat-card reactive-card"
          data-reactive
          href={withBase(`/${stat.name.toLowerCase()}/?view=how-it-works`)}
        >
          <div className="stat-accent" aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow">{stat.name.toUpperCase()}</span>
            {!compact && stat.level === 'L3' && (
              <small className="local-tag">Local only</small>
            )}
          </div>
          <p className="stat-value">
            <span className="sr-only">
              {`${(stat.hit1 * 100).toFixed(1)} percent Hit at 1`}
            </span>
            <span
              data-countup={stat.hit1 * 100}
              data-countup-key={`${compact ? 'hero' : 'ladder'}-${stat.level}`}
              aria-hidden="true"
            >
              {(stat.hit1 * 100).toFixed(1)}
            </span>
            <span className="stat-percent" aria-hidden="true">
              %
            </span>
          </p>
          <p className="text-utility-nav text-muted-foreground mt-2">Hit@1</p>
          {compact ? (
            <dl className="stat-secondary">
              <div>
                <dt>MRR@5</dt>
                <dd>{stat.mrr5.toFixed(2)}</dd>
              </div>
              <div>
                <dt>Recall@5</dt>
                <dd>{(stat.recall5 * 100).toFixed(1)}%</dd>
              </div>
              <div>
                <dt>Time/query</dt>
                <dd>{stat.time}</dd>
              </div>
            </dl>
          ) : (
            <>
              <p className="mt-6 mb-8 text-body text-muted-foreground">
                {stat.description}
              </p>
              <span className="stat-explore">
                Explore {stat.name}
                <ArrowUpRight size={16} aria-hidden="true" />
              </span>
            </>
          )}
        </a>
      ))}
    </div>
  );
}
