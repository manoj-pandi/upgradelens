import Container from "./Container";
import GridBackground from "./GridBackground";
import HeroPreview from "./HeroPreview";
import ScanForm from "./ScanForm";

const Hero = () => {
  return (
    <section className="relative isolate overflow-hidden">
      <GridBackground />

      <Container className="grid items-center gap-10 pt-10 pb-12 sm:pt-12 sm:pb-14 lg:grid-cols-[3fr_2fr]">
        <div className="flex min-w-0 flex-col items-start gap-4">
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium text-muted">
            <span className="size-2 rounded-full bg-link" aria-hidden="true" />
            Now checking: Express 4 → 5
          </span>

          <h1 className="max-w-205 text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl">
            See what breaks before you upgrade.
          </h1>

          <p className="max-w-160 text-lg text-muted sm:text-[19px]">
            Paste a public GitHub repo. UpgradeLens reads your code the way a compiler does and lists
            every line that breaks in Express 5, fixes the safe ones for you, and explains the rest.
          </p>

          <div className="mt-1 w-full">
            <ScanForm />
          </div>
        </div>

        <HeroPreview className="hidden lg:flex" />
      </Container>
    </section>
  );
};

export default Hero;
