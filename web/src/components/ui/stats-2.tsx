import { ArrowUpRight } from 'lucide-react';
import { withBase } from '@/lib/paths';
export interface LevelStat {
  level: 'L1' | 'L2' | 'L3';
  name: string;
  rightPage: number;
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
              {`${(stat.rightPage * 100).toFixed(1)} percent`}
            </span>
            <span
              data-countup={stat.rightPage * 100}
              data-countup-key={`${compact ? 'hero' : 'ladder'}-${stat.level}`}
              aria-hidden="true"
            >
              {(stat.rightPage * 100).toFixed(1)}
            </span>
            <span className="stat-percent" aria-hidden="true">
              %
            </span>
          </p>
          <p
            className={
              compact
                ? 'sr-only'
                : 'text-utility-nav text-muted-foreground mt-2'
            }
          >
            Found the right page
          </p>
          {!compact && (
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
