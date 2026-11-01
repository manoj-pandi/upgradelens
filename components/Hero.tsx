// The top section of the Home page: headline, short pitch, the scan form, and an example finding.
import Container from "./Container";
import GridBackground from "./GridBackground";
import HeroPreview from "./HeroPreview";
import ScanForm from "./ScanForm";

const Hero = () => {
  return (
    // relative + isolate: the background layers below stay inside this section, behind the content
    <section className="relative isolate overflow-hidden">
      <GridBackground />

      {/* One column on phones and tablets; from 1024px (lg) the example card sits on the right */}
      <Container className="grid items-center gap-10 pt-10 pb-12 sm:pt-12 sm:pb-14 lg:grid-cols-[3fr_2fr]">
        {/* min-w-0 lets this grid column shrink instead of overflowing on narrow screens */}
        <div className="flex min-w-0 flex-col items-start gap-4">
          {/* Small pill that says which upgrade we support right now */}
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium text-muted">
            <span className="size-2 rounded-full bg-link" aria-hidden="true" />
            Now checking: Express 4 → 5
          </span>

          <h1 className="max-w-205 text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl">
            See what breaks before you upgrade.
          </h1>

          <p className="max-w-160 text-lg text-muted sm:text-[19px]">
            Paste a public GitHub repo. UpgradeLens reads your code the way a compiler does and lists
            every line that breaks in Express 5, with the exact fix.
          </p>

          {/* The form also has a "Try our example" button for visitors without an Express 4 repo at hand */}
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
