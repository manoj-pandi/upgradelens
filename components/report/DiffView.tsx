type DiffLineKind = "added" | "removed" | "context" | "hunk" | "note";

interface DiffLine {
  kind: DiffLineKind;
  text: string;
  oldNumber: number | null;
  newNumber: number | null;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

// Turns unified diff text into rows with old and new line numbers.
const parseDiff = (diff: string): DiffLine[] => {
  const rows: DiffLine[] = [];
  let oldNumber = 0;
  let newNumber = 0;

  for (const rawLine of diff.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (line.startsWith("---") || line.startsWith("+++") || line === "") continue;

    const hunk = HUNK_HEADER.exec(line);
    if (hunk) {
      oldNumber = Number(hunk[1]);
      newNumber = Number(hunk[2]);
      rows.push({ kind: "hunk", text: line, oldNumber: null, newNumber: null });
    } else if (line.startsWith("+")) {
      rows.push({ kind: "added", text: line.slice(1), oldNumber: null, newNumber: newNumber });
      newNumber = newNumber + 1;
    } else if (line.startsWith("-")) {
      rows.push({ kind: "removed", text: line.slice(1), oldNumber: oldNumber, newNumber: null });
      oldNumber = oldNumber + 1;
    } else if (line.startsWith("\\")) {
      rows.push({ kind: "note", text: line, oldNumber: null, newNumber: null }); // "\ No newline at end of file"
    } else {
      rows.push({ kind: "context", text: line.slice(1), oldNumber: oldNumber, newNumber: newNumber });
      oldNumber = oldNumber + 1;
      newNumber = newNumber + 1;
    }
  }
  return rows;
};

const ROW_STYLES: Record<DiffLineKind, string> = {
  added: "bg-added-bg",
  removed: "bg-old-code-bg",
  context: "",
  hunk: "bg-subtle text-muted",
  note: "text-muted",
};

const SIGNS: Record<DiffLineKind, string> = {
  added: "+",
  removed: "−",
  context: " ",
  hunk: "",
  note: "",
};

const SIGN_STYLES: Record<DiffLineKind, string> = {
  added: "text-added",
  removed: "text-old-code",
  context: "",
  hunk: "",
  note: "",
};

// Screen readers can't see colours, so each changed row says what it is.
const SR_LABELS: Record<DiffLineKind, string> = {
  added: "Added: ",
  removed: "Removed: ",
  context: "",
  hunk: "",
  note: "",
};

interface DiffViewProps {
  diff: string;
  id?: string;
  label: string;
}

const DiffView = ({ diff, id, label }: DiffViewProps) => {
  const rows = parseDiff(diff);

  return (
    <div
      id={id}
      role="region"
      aria-label={label}
      tabIndex={0}
      className="thin-scrollbar overflow-x-auto rounded-[10px] border border-line bg-background font-mono text-sm"
    >
      <div className="min-w-max py-1">
        {rows.map((row, index) => (
          <div key={index} className={`flex ${ROW_STYLES[row.kind]}`}>
            <span aria-hidden="true" className="w-12 shrink-0 pr-2 text-right text-muted select-none">
              {row.oldNumber ?? ""}
            </span>
            <span aria-hidden="true" className="w-12 shrink-0 pr-2 text-right text-muted select-none">
              {row.newNumber ?? ""}
            </span>
            <span aria-hidden="true" className={`w-5 shrink-0 text-center select-none ${SIGN_STYLES[row.kind]}`}>
              {SIGNS[row.kind]}
            </span>
            <span className="pr-4 whitespace-pre">
              {SR_LABELS[row.kind] && <span className="sr-only">{SR_LABELS[row.kind]}</span>}
              {row.text}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default DiffView;
