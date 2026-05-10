type Props = {
  title: string;
  subtitle?: string;
};

export function PageHeader({ title, subtitle }: Props) {
  return (
    <div style={{ marginBottom: 16 }}>
      <h1 style={{ marginBottom: 8 }}>{title}</h1>
      {subtitle ? <p className="muted">{subtitle}</p> : null}
    </div>
  );
}
