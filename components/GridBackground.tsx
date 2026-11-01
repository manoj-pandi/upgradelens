// Decorative background: a faint dot grid and a soft blue glow in the top-left corner.
// Put it inside a parent with "relative isolate overflow-hidden", so it stays inside that parent, behind the content.
// className sets where the dot grid goes, e.g. "inset-0" (fill the parent) or "inset-x-0 top-0 h-112" (top part only).
const GridBackground = ({ className = "inset-0" }: { className?: string }) => {
  return (
    <>
      <div aria-hidden="true" className={`dot-grid absolute -z-10 ${className}`} />
      <div aria-hidden="true" className="absolute -top-40 -left-20 -z-10 size-120 rounded-full bg-link/15 blur-3xl" />
    </>
  );
};

export default GridBackground;
