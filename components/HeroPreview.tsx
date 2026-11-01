// A small editor-style card on the Home page that shows what a finding looks like.
// It's only an example, so the content is fixed and there's no logic. The scan animation plays once on load.
import KindBadge from "./report/KindBadge";

// "-" = the old code, "+" = the fix, " " = an unchanged line around them.
type Sign = " " | "-" | "+";

interface Line {
  no: number;
  sign: Sign;
  text: string;
}

const LINES: Line[] = [
  { no: 12, sign: " ", text: 'app.get("/health", (req, res) => {' },
  { no: 13, sign: "-", text: "  res.send(200);" },
  { no: 13, sign: "+", text: "  res.sendStatus(200);" },
  { no: 14, sign: " ", text: "});" },
];

const LINE_STYLES: Record<Sign, string> = {
  " ": "",
  "-": "bg-removed-bg text-removed",
  "+": "bg-added-bg text-added",
};

// The one-time "scan" story (animations live in globals.css):
// the scan line slides down → the old line turns orange as it passes (0.6s) → the fix fades in (0.9s) → the badge (1.3s).
const LINE_ANIMATIONS: Record<Sign, string> = {
  " ": "",
  "-": "motion-safe:animate-found motion-safe:[animation-delay:600ms]",
  "+": "motion-safe:animate-appear motion-safe:[animation-delay:900ms]",
};

const HeroPreview = ({ className = "" }: { className?: string }) => {
  return (
    <figure
      className={`flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xl shadow-black/5 ${className}`}
    >
      {/* Title bar, like a code editor window */}
      <div className="flex items-center gap-2 border-b border-line bg-subtle px-4 py-3" aria-hidden="true">
        {/* macOS window buttons: close, minimize, maximize. Same colors in both themes, like on a real Mac. */}
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-2 font-mono text-xs text-muted">routes/health.js</span>
      </div>

      <pre className="relative overflow-x-auto py-3 font-mono text-sm leading-7">
        {/* The scan line. opacity-0 by default, so with "Reduce motion" on it's simply never seen. */}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 h-0.5 bg-link opacity-0 shadow-[0_0_12px_2px] shadow-link/60 motion-safe:animate-scan"
        />
        <code>
          {LINES.map((line) => (
            <span
              key={`${line.no}${line.sign}`}
              className={`flex ${LINE_STYLES[line.sign]} ${LINE_ANIMATIONS[line.sign]}`}
            >
              {/* select-none: copying the code skips the line numbers and +/- signs */}
              <span className="w-10 shrink-0 pr-3 text-right opacity-60 select-none">{line.no}</span>
              <span className="w-4 shrink-0 select-none">{line.sign}</span>
              <span className="pr-4">{line.text}</span>
            </span>
          ))}
        </code>
      </pre>

      <figcaption className="flex flex-col gap-2 border-t border-line px-4 py-3.5 text-sm motion-safe:animate-appear motion-safe:[animation-delay:1300ms]">
        <span className="flex items-center gap-2">
          <KindBadge kind="removed" />
          <span className="font-mono font-semibold">R7</span>
        </span>
        <span className="text-muted">res.send(status) was removed in Express 5. Use res.sendStatus().</span>
      </figcaption>
    </figure>
  );
};

export default HeroPreview;
