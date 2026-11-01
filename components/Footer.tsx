// The bottom bar on every page: what's coming next, where the idea came from, and the source code.
import Container from "./Container";
import { GITHUB_URL } from "@/lib/site";

const linkStyle = "text-link underline-offset-2 hover:underline";

const Footer = () => {
  return (
    <footer className="border-t border-line bg-surface">
      <Container className="flex flex-wrap justify-between gap-3 py-7 text-sm text-muted">
        <span>Coming next: fix diffs, pull requests, and more packages.</span>
        <span>
          Inspired by Y Combinator&apos;s{" "}
          <a href="https://www.ycombinator.com/rfs" className={linkStyle}>
            Self-Maintaining APIs
          </a>{" "}
          request ·{" "}
          {/* Also in the header, but hidden there on phones */}
          <a href={GITHUB_URL} className={linkStyle}>
            Source on GitHub
          </a>
        </span>
      </Container>
    </footer>
  );
};

export default Footer;
