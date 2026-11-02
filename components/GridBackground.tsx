const GridBackground = ({ className = "inset-0" }: { className?: string }) => {
  return (
    <>
      <div aria-hidden="true" className={`dot-grid absolute -z-10 ${className}`} />
      <div aria-hidden="true" className="absolute -top-40 -left-20 -z-10 size-120 rounded-full bg-link/15 blur-3xl" />
    </>
  );
};

export default GridBackground;
