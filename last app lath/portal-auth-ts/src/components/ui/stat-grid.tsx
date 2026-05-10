type Stat = { label: string; value: string | number };

export function StatGrid({ stats }: { stats: Stat[] }) {
  return (
    <div className="gridCards">
      {stats.map((s) => (
        <article key={s.label} className="card">
          <div className="muted">{s.label}</div>
          <div style={{ fontSize: 28, fontWeight: 700 }}>{s.value}</div>
        </article>
      ))}
    </div>
  );
}
