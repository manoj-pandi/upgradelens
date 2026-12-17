import type { SVGProps } from "react";
import type { IconBaseProps } from "react-icons";
import {
  LuArrowLeft,
  LuArrowRight,
  LuCheck,
  LuCircleCheck,
  LuClock,
  LuCopy,
  LuDownload,
  LuExternalLink,
  LuFileCode,
  LuFolder,
  LuGitBranch,
  LuGitCommitHorizontal,
  LuGitPullRequest,
  LuGithub,
  LuInfo,
  LuLoaderCircle,
  LuLock,
  LuMonitor,
  LuMoon,
  LuSun,
} from "react-icons/lu";

const base: IconBaseProps = { size: 16, "aria-hidden": true };

export const LockIcon = (props: IconBaseProps) => <LuLock {...base} {...props} />;

export const ArrowRightIcon = (props: IconBaseProps) => <LuArrowRight {...base} {...props} />;

export const GitHubIcon = (props: IconBaseProps) => <LuGithub {...base} {...props} />;

export const SpinnerIcon = (props: IconBaseProps) => (
  <LuLoaderCircle {...base} className="animate-spin" {...props} />
);

export const SunIcon = (props: IconBaseProps) => <LuSun {...base} {...props} />;

export const MonitorIcon = (props: IconBaseProps) => <LuMonitor {...base} {...props} />;

export const MoonIcon = (props: IconBaseProps) => <LuMoon {...base} {...props} />;

export const ArrowLeftIcon = (props: IconBaseProps) => <LuArrowLeft {...base} {...props} />;

export const BranchIcon = (props: IconBaseProps) => <LuGitBranch {...base} {...props} />;

export const CommitIcon = (props: IconBaseProps) => <LuGitCommitHorizontal {...base} {...props} />;

export const FolderIcon = (props: IconBaseProps) => <LuFolder {...base} {...props} />;

export const ClockIcon = (props: IconBaseProps) => <LuClock {...base} {...props} />;

export const FileCodeIcon = (props: IconBaseProps) => <LuFileCode {...base} {...props} />;

export const ExternalLinkIcon = (props: IconBaseProps) => <LuExternalLink {...base} {...props} />;

export const CopyIcon = (props: IconBaseProps) => <LuCopy {...base} {...props} />;

export const CheckIcon = (props: IconBaseProps) => <LuCheck {...base} {...props} />;

export const CircleCheckIcon = (props: IconBaseProps) => <LuCircleCheck {...base} {...props} />;

export const InfoIcon = (props: IconBaseProps) => <LuInfo {...base} {...props} />;

export const LogoIcon = ({ size = 26, ...props }: SVGProps<SVGSVGElement> & { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  >
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5L21 21" />
    <path d="M10.5 13.5v-6" />
    <path d="M8 10l2.5-2.5L13 10" />
  </svg>
);

export const DownloadIcon = (props: IconBaseProps) => <LuDownload {...base} {...props} />;

export const PullRequestIcon = (props: IconBaseProps) => <LuGitPullRequest {...base} {...props} />;
