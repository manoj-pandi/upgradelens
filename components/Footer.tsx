import Container from "./Container";
import { GITHUB_URL } from "@/lib/site";

const linkStyle = "text-link underline-offset-2 hover:underline";

const Footer = () => {
  return (
    <footer className="border-t border-line bg-surface">
      {/* Two items side by side on wide screens; flex-wrap puts them on two lines on a phone. */}
      <Container className="flex flex-wrap justify-between gap-3 py-7 text-sm text-muted">
        <span>Safe fixes are automatic. Everything else is explained.</span>
        <span>
          Built in response to Y Combinator&apos;s{" "}
          <a href="https://www.ycombinator.com/rfs" target="_blank" rel="noopener noreferrer" className={linkStyle}>
            Self-Maintaining APIs
            <span className="sr-only"> (opens in a new tab)</span>
          </a>{" "}
          request ·{" "}
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={linkStyle}>
            Source on GitHub
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </span>
      </Container>
    </footer>
  );
};

export default Footer;
