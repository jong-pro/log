export function Progress({ step, label }: { step: 1 | 2 | 3 | 4; label: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-muted">{label.replace("{n}", String(step))}</span>
      <div className="flex gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-1 flex-1 rounded-sm ${i <= step ? "bg-accent" : "bg-accent-track"}`} />
        ))}
      </div>
    </div>
  );
}
