export function Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <span className={`flex items-center gap-2 font-semibold tracking-tight ${inverted ? "text-white" : "text-slate-950"}`}>
      <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">CF</span>
      ChantierFlow
    </span>
  );
}
