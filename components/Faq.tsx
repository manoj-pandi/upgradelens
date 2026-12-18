import Container from "./Container";
import { GITHUB_URL } from "@/lib/site";

const FAQS = [
  {
    question: "Does UpgradeLens run my code?",
    answer: "No. Your files are turned into syntax trees and read like a compiler reads them. Nothing is installed or executed.",
  },
  {
    question: "Can I scan a private repo?",
    answer: "Not yet. It only reads public GitHub repos for now.",
  },
  {
    question: "Which files does it read?",
    answer: "JavaScript and TypeScript files at the latest commit. node_modules and build output like dist/ are skipped, and the optional folder field lets you scan just one part of the repo.",
  },
  {
    question: "Will it fix my code for me?",
    answer: "Yes, for safe changes. Simple, safe fixes are made automatically: you can review each one as a diff, download them all as one .patch file and apply it with git apply, or open a pull request with them in one click. Risky changes are never made for you. Each one explains why it breaks and suggests a fix.",
  },
  {
    question: "Does it write to my repo?",
    answer: "Only after the repo owner or an admin allows the UpgradeLens GitHub App on that repo. Scanning never needs any permission. The app only has the Contents and Pull requests permissions. It uses them in two ways: to open a pull request with the safe fixes on a new branch when you ask for one, and to push one commit with the safe fixes onto a pull request that upgrades Express. It never pushes to your default branch or to forks, and you always review and merge yourself. Add autofix: false to .github/upgradelens.yml and it will only comment.",
  },
  {
    question: "Does it run automatically?",
    answer: "Only on repos where the GitHub App is installed. When a pull request changes the root package.json from Express 4 to Express 5, UpgradeLens scans that commit and leaves one comment with the results, which it updates for each new commit. If the pull request comes from a branch in the same public repo, it also pushes one commit with the safe fixes onto that branch. Pull requests from forks and in private repos only get a comment.",
  },
  {
    question: "Why is a second scan instant?",
    answer: "Reports are saved per commit. Scan the same commit again and you get the same report straight away.",
  },
  {
    question: "Which upgrades does it check?",
    answer: "Express 4 to 5 today, using 13 rules from the official migration guide. More packages are planned.",
  },
];

// Uses the browser's built-in <details> element, so no JavaScript is needed.
// Giving every <details> the same name="faq" makes the browser keep only one open at a time.
const Faq = () => {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-4 border-t border-line bg-surface">
      <Container className="flex flex-wrap gap-10 py-20">
        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-2">
          <span className="font-mono text-[13px] tracking-wide text-link">FAQ</span>
          <h2 id="faq-title" className="text-3xl font-bold tracking-tight sm:text-4xl">
            Questions before you scan
          </h2>
          <p className="text-muted">
            Something else?{" "}
            <a href={`${GITHUB_URL}/issues`} className="text-link underline-offset-2 hover:underline">
              Open an issue on GitHub
            </a>
            .
          </p>
        </div>

        <div className="min-w-0 flex-[2_1_520px] border-t border-line">
          {FAQS.map((item, i) => (
            <details key={item.question} name="faq" open={i === 0} className="group border-b border-line">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-2 py-4.5 text-[17px] font-semibold transition-colors hover:bg-subtle [&::-webkit-details-marker]:hidden">
                {item.question}
                <span
                  aria-hidden="true"
                  className="inline-flex size-7 flex-none items-center justify-center rounded-lg bg-subtle text-lg text-muted transition-colors duration-300 group-open:bg-primary group-open:text-primary-foreground"
                >
                  <span className="inline-block transition-transform duration-300 group-open:rotate-45">+</span>
                </span>
              </summary>
              <p className="px-2 pb-4.5 text-[15px] leading-relaxed text-muted">{item.answer}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
};

export default Faq;
