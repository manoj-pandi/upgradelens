import Container from "@/components/Container";

const Block = ({ className }: { className: string }) => (
  <div className={`animate-pulse rounded-[10px] bg-subtle ${className}`} aria-hidden="true" />
);

const ReportLoading = () => {
  return (
    <Container className="flex flex-col gap-8 py-10 sm:py-14">
      <p role="status" className="sr-only">Loading report…</p>

      <Block className="h-5 w-40" />
      {/* Title and commit info */}
      <div className="flex flex-col gap-3">
        <Block className="h-9 w-72 max-w-full" />
        <Block className="h-5 w-96 max-w-full" />
      </div>
      {/* Four summary cards */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        {[0, 1, 2, 3].map((i) => <Block key={i} className="h-28" />)}
      </div>
      {/* Findings */}
      <Block className="h-14" />
      <Block className="h-64" />
    </Container>
  );
};

export default ReportLoading;
