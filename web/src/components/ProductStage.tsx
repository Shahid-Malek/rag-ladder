import type { ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';
import { heroComparisons, levelStats } from '@/data/evaluation';
import { withBase } from '@/lib/paths';

// Every comparison is rendered in the same grid cell, so the largest one sets
// the size. src/scripts/overview.ts moves `aria-hidden` between them.
const Stack = ({ children }: { children: (index: number) => ReactNode }) =>
  heroComparisons.map(({ heading }, index) => (
    <span
      key={heading}
      data-comparison={index}
      aria-hidden={index > 0 || undefined}
    >
      {children(index)}
    </span>
  ));

export default function ProductStage() {
  return (
    <div className="hero-stat-panel">
      <h2 className="comparison-stack">
        <Stack>{(index) => heroComparisons[index].heading}</Stack>
      </h2>
      <div className="stats-grid stats-compact reactive-group">
        {levelStats.map(({ level, name }, column) => (
          <a
            key={level}
            className="stat-card reactive-card"
            data-reactive
            href={withBase(`/${name.toLowerCase()}/?view=how-it-works`)}
          >
            <div className="stat-accent" aria-hidden="true" />
            <span className="eyebrow">{name.toUpperCase()}</span>
            <p className="stat-value comparison-stack">
              <Stack>
                {(index) => {
                  const { heading, values } = heroComparisons[index];
                  const { value, text, percent } = values[column];
                  return (
                    <>
                      <span className="sr-only">
                        {`${heading}: ${text}${percent ? ' percent' : ''}`}
                      </span>
                      <span aria-hidden="true">
                        {index === 0 ? (
                          <span
                            data-countup={value * 100}
                            data-countup-key={`hero-${level}`}
                          >
                            {text}
                          </span>
                        ) : (
                          text
                        )}
                        {percent && <span className="stat-percent">%</span>}
                      </span>
                    </>
                  );
                }}
              </Stack>
            </p>
          </a>
        ))}
      </div>
      <div className="hero-controls" role="group" aria-label="Comparison shown">
        {heroComparisons.map(({ heading, values }, index) => (
          <button
            type="button"
            key={heading}
            data-show-comparison={index}
            data-announce={`${heading}: ${values
              .map(
                ({ text, percent }, column) =>
                  `${levelStats[column].name} ${text}${percent ? ' percent' : ''}`,
              )
              .join(', ')}`}
            aria-label={`Show ${heading.toLowerCase()}`}
            aria-pressed={index === 0}
          />
        ))}
        <button type="button" data-rotation aria-label="Pause rotation">
          <Pause size={14} aria-hidden="true" />
          <Play size={14} aria-hidden="true" />
        </button>
      </div>
      <p className="sr-only" role="status" />
    </div>
  );
}
