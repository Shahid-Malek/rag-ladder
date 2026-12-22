import Stats2, { type LevelStat } from './ui/stats-2';
export default function ProductStage({ stats }: { stats: LevelStat[] }) {
  return (
    <div className="hero-stat-panel">
      <h2>Found the right page</h2>
      <Stats2 stats={stats} compact />
    </div>
  );
}
