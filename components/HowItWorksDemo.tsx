// The dark "code window" next to the How it works steps.
// It has no state of its own: the parent tells it which step is showing
// and how far along that step is (progress goes from 0 to 1).
// All demo content (acme/shop-api, file names, line numbers) is made up.

const WINDOW_TITLES = ["scan · github.com", "parse · routes/health.js", "report · fix list"];

const REPO = "github.com/acme/shop-api";

const FILES = [
  { path: "src/app.js", kept: true },
  { path: "src/routes/health.js", kept: true },
  { path: "src/routes/users.ts", kept: true },
  { path: "dist/", kept: false },
  { path: "src/db/index.ts", kept: true },
];

const CODE_LINES = [
  { code: "// res.send(200)", tag: "comment · ignored", isRealCall: false },
  { code: 'const s = "res.send(200)"', tag: "string · ignored", isRealCall: false },
  { code: "res.send(200)", tag: "real call", isRealCall: true },
];

const FINDINGS = [
  { where: "src/routes/health.js:12", kind: "Removed API", old: "res.send(200)", fix: "res.sendStatus(200)" },
  { where: "src/app.js:31", kind: "Removed API", old: "app.del('/item/:id', remove)", fix: "app.delete('/item/:id', remove)" },
  { where: "src/routes/users.ts:48", kind: "Behavior change", old: "app.get('/user/:id?', show)", fix: "app.get('/user{/:id}', show)" },
];

// Turns overall progress into progress between two points.
// Example: between(0.5, 0, 1) = 0.5, between(0.5, 0.6, 0.8) = 0.
const between = (progress: number, start: number, end: number) => {
  const value = (progress - start) / (end - start);
  return Math.max(0, Math.min(1, value));
};

// ---------- Step 1: paste a repo ----------
const RepoStep = ({ progress }: { progress: number }) => {
  const typedLength = Math.round(between(progress, 0.02, 0.32) * REPO.length);
  const fileCount = Math.min(FILES.length, Math.floor(between(progress, 0.42, 0.8) * FILES.length) + (progress >= 0.8 ? 1 : 0));
  const hasStarted = progress > 0.36;
  const isDone = fileCount === FILES.length;

  let buttonLabel = "Scan repo";
  if (hasStarted) buttonLabel = isDone ? "Downloaded" : "Scanning…";

  return (
    <div className="flex flex-1 flex-col gap-4 p-5.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex h-11 min-w-0 flex-[1_1_240px] items-center overflow-hidden rounded-[10px] border border-zinc-700 bg-zinc-950 px-3.5 font-mono text-sm whitespace-nowrap text-zinc-100">
          <span className="text-zinc-500">https://</span>
          {REPO.slice(0, typedLength)}
          <span className="ml-px inline-block h-[1.1em] w-0.5 bg-blue-400 motion-safe:animate-pulse" />
        </div>
        <span
          className={`inline-flex h-11 items-center rounded-[10px] px-4 text-sm font-semibold transition-colors duration-300 ${
            hasStarted ? "bg-blue-700 text-white" : "bg-zinc-100 text-zinc-900"
          }`}
        >
          {buttonLabel}
        </span>
      </div>

      <ul className="flex flex-col gap-1.5 font-mono text-[13px]">
        {FILES.slice(0, fileCount).map((file) => (
          <li
            key={file.path}
            className={`flex motion-safe:animate-appear justify-between gap-3 rounded-lg px-3 py-2 ${
              file.kept ? "bg-zinc-800 text-zinc-200" : "text-zinc-500 line-through"
            }`}
          >
            <span>{file.path}</span>
            <span className={`no-underline ${file.kept ? "text-green-300" : "text-zinc-500"}`}>
              {file.kept ? "parsed" : "skipped"}
            </span>
          </li>
        ))}
      </ul>

      {isDone && (
        <p className="mt-auto motion-safe:animate-appear text-[13px] text-zinc-400">
          Only JavaScript and TypeScript at the latest commit. Build output like dist/ is skipped.
        </p>
      )}
    </div>
  );
};

// ---------- Step 2: code becomes a syntax tree ----------
const TreeStep = ({ progress }: { progress: number }) => {
  // Each part of the tree fades in at its own moment.
  const showRoot = progress > 0.45;
  const showBranches = progress > 0.55;
  const showLeaves = progress > 0.65;
  const showMatch = progress > 0.78;

  return (
    <div className="flex flex-1 flex-wrap content-start gap-5 p-5.5">
      <div className="flex min-w-0 flex-[1_1_230px] flex-col gap-2 font-mono text-[13px]">
        <span className="text-[11px] tracking-wider text-zinc-500">routes/health.js</span>
        {CODE_LINES.map((line, i) => {
          const isTagged = progress > 0.22 + i * 0.12;
          const isHighlighted = line.isRealCall && isTagged;
          return (
            <div
              key={line.code}
              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-all duration-300 ${
                isHighlighted ? "border-blue-700 bg-blue-700/20" : "border-zinc-800 bg-zinc-950"
              } ${isTagged && !line.isRealCall ? "opacity-55" : ""}`}
            >
              <span className={`truncate ${line.isRealCall ? "text-zinc-100" : "text-zinc-400"}`}>{line.code}</span>
              {isTagged && (
                <span
                  className={`flex-none motion-safe:animate-appear rounded-full px-2 py-0.5 font-sans text-[11px] font-semibold ${
                    line.isRealCall ? "bg-blue-900 text-blue-200" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {line.tag}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <svg
        viewBox="0 0 260 230"
        className="h-auto max-w-[300px] min-w-0 flex-[1_1_220px] font-mono"
      >
        <g stroke="#3F3F46" strokeWidth="1.5" fill="none">
          <path d="M130 46 V70 M130 70 H66 V96 M130 70 H196 V96" opacity={showBranches ? 1 : 0} />
          <path d="M66 122 V146 M66 146 H28 V170 M66 146 H104 V170" opacity={showLeaves ? 1 : 0} />
        </g>
        <g opacity={showRoot ? 1 : 0}>
          <rect
            x="58" y="16" width="144" height="30" rx="8"
            fill={showMatch ? "#14532D" : "#27272A"}
            stroke={showMatch ? "#22C55E" : "#3F3F46"}
          />
          <text x="130" y="36" textAnchor="middle" fontSize="12" fill="#F4F4F5">CallExpression</text>
        </g>
        <g opacity={showBranches ? 1 : 0}>
          <rect x="6" y="96" width="120" height="26" rx="7" fill="#27272A" />
          <text x="66" y="113" textAnchor="middle" fontSize="11" fill="#D4D4D8">MemberExpression</text>
          <rect x="146" y="96" width="100" height="26" rx="7" fill="#27272A" />
          <text x="196" y="113" textAnchor="middle" fontSize="11" fill="#D4D4D8">arguments</text>
        </g>
        <g opacity={showLeaves ? 1 : 0}>
          <rect x="2" y="170" width="52" height="26" rx="7" fill="#1E3A8A" />
          <text x="28" y="187" textAnchor="middle" fontSize="11" fill="#BFDBFE">res</text>
          <rect x="72" y="170" width="64" height="26" rx="7" fill="#1E3A8A" />
          <text x="104" y="187" textAnchor="middle" fontSize="11" fill="#BFDBFE">send</text>
          <rect x="160" y="170" width="72" height="26" rx="7" fill="#422006" />
          <text x="196" y="187" textAnchor="middle" fontSize="11" fill="#FDE68A">200</text>
          <path d="M196 122 V170" stroke="#3F3F46" strokeWidth="1.5" />
        </g>
        <text
          x="130" y="222" textAnchor="middle" fontSize="11" fill="#86EFAC"
          className="font-sans" opacity={showMatch ? 1 : 0}
        >
          matches rule: res.send(status)
        </text>
      </svg>
    </div>
  );
};

// ---------- Step 3: the fix list ----------
const ReportStep = ({ progress }: { progress: number }) => {
  const findingCount = Math.min(FINDINGS.length, Math.floor(between(progress, 0.08, 0.6) * FINDINGS.length) + (progress >= 0.6 ? 1 : 0));
  const isCopied = progress > 0.78;

  return (
    <div className="flex flex-1 flex-col gap-2.5 p-5.5">
      {FINDINGS.slice(0, findingCount).map((finding) => (
        <div key={finding.where} className="motion-safe:animate-appear rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-3">
          <div className="flex justify-between gap-2.5 text-xs">
            <span className="font-mono text-zinc-400">{finding.where}</span>
            <span className={`font-semibold ${finding.kind === "Removed API" ? "text-orange-300" : "text-blue-300"}`}>
              {finding.kind}
            </span>
          </div>
          <div className="mt-2 flex flex-col gap-1 font-mono text-[13px]">
            <span className="rounded-md bg-red-400/10 px-2 py-0.5 text-red-300">− {finding.old}</span>
            <span className="rounded-md bg-green-400/10 px-2 py-0.5 text-green-300">+ {finding.fix}</span>
          </div>
        </div>
      ))}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] text-zinc-400">Same commit, same report.</span>
        <span
          className={`inline-flex h-9 items-center rounded-[9px] px-3.5 text-[13px] font-semibold transition-colors duration-300 ${
            isCopied ? "bg-green-900 text-green-300" : "bg-zinc-100 text-zinc-900"
          }`}
        >
          {isCopied ? "✓ Link copied" : "Copy share link"}
        </span>
      </div>
    </div>
  );
};

interface HowItWorksDemoProps {
  step: number;
  progress: number;
}

const HowItWorksDemo = ({ step, progress }: HowItWorksDemoProps) => {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-100 min-w-0 flex-[1.25_1_440px] flex-col overflow-hidden rounded-2xl bg-zinc-900 text-zinc-100 shadow-[0_24px_48px_-28px_rgba(24,24,27,0.6)] dark:bg-zinc-950 dark:ring-1 dark:ring-line"
    >
      {/* Title bar, like a code editor window */}
      <div className="flex items-center gap-2 border-b border-zinc-800 px-4 py-3">
        <span className="size-2.75 rounded-full bg-[#ff5f57]" />
        <span className="size-2.75 rounded-full bg-[#febc2e]" />
        <span className="size-2.75 rounded-full bg-[#28c840]" />
        <span className="ml-2 font-mono text-xs text-zinc-400">{WINDOW_TITLES[step]}</span>
      </div>

      {/* The key makes React swap in a fresh panel, so the fade-in replays on every step */}
      <div key={step} className="flex flex-1 motion-safe:animate-appear flex-col">
        {step === 0 && <RepoStep progress={progress} />}
        {step === 1 && <TreeStep progress={progress} />}
        {step === 2 && <ReportStep progress={progress} />}
      </div>
    </div>
  );
};

export default HowItWorksDemo;
