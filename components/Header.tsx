import Link from "next/link";
import Container from "./Container";
import HashCleaner from "./HashCleaner";
import { GitHubIcon, LogoIcon } from "./Icons";
import ThemeToggle from "./ThemeToggle";

const NAV_LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#rules", label: "What it checks" },
  { href: "/#faq", label: "FAQ" },
];

interface HeaderProps {
  githubUrl: string;
}

const Header = ({ githubUrl }: HeaderProps) => {
  return (
    <header className="border-b border-line bg-surface">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <HashCleaner />
      <Container className="flex items-center justify-between gap-4 py-3.5">

        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap text-foreground">
          <LogoIcon />
          <span className="text-lg font-bold tracking-tight">UpgradeLens</span>
        </Link>

        {/* One row at every width: links never wrap. Between md and lg they get less padding
            and the GitHub button shows only its icon, so everything fits. */}
        <nav aria-label="Main" className="flex shrink-0 items-center gap-1">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="hidden min-h-11 items-center px-2 font-medium whitespace-nowrap text-muted hover:text-foreground md:flex lg:px-3"
            >
              {link.label}
            </Link>
          ))}
          <a
            href={githubUrl}
            className="hidden min-h-11 items-center gap-2 rounded-lg border border-line px-3.5 font-medium whitespace-nowrap text-foreground hover:bg-subtle sm:flex"
          >
            <GitHubIcon />
            {/* Hidden visually between md and lg, but still read out by screen readers. */}
            <span className="md:sr-only lg:not-sr-only">GitHub</span>
          </a>

          <div className="ml-1">
            <ThemeToggle />
          </div>
        </nav>
      </Container>
    </header>
  );
};

export default Header;
