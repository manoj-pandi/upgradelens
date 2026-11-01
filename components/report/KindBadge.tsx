// A small colored label for a finding: orange "App crash" or blue "Silent bug".
// Same colors as the "What it checks" section on the Home page.
import type { RuleKind } from "@/lib/ruleMeta";

const STYLES: Record<RuleKind, string> = {
  removed: "border-removed-line bg-removed-bg text-removed",
  behavior: "border-behavior-line bg-behavior-bg text-behavior",
};

const LABELS: Record<RuleKind, string> = {
  removed: "App crash",
  behavior: "Silent bug",
};

const KindBadge = ({ kind }: { kind: RuleKind }) => {
  return (
    <span className={`rounded-full border px-2.5 py-0.5 text-[13px] font-semibold ${STYLES[kind]}`}>
      {LABELS[kind]}
    </span>
  );
};

export default KindBadge;
