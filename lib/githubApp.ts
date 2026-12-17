import { App, RequestError } from "octokit";

// Our GitHub App. Reading public code never needs it; it is only used to open
// pull requests (and later to react to webhooks) on repos whose owner installed it.

export const GITHUB_APP_NOT_CONFIGURED = "The GitHub App isn't set up on this server yet.";

// Env files can't hold real line breaks easily, so the private key is stored
// with "\n" written out. We turn those back into real line breaks here.
export const readPrivateKey = (value: string): string => {
  return value.replace(/\\n/g, "\n");
};

export const isGitHubAppConfigured = (): boolean => {
  return Boolean(process.env.GH_APP_ID && process.env.GH_PRIVATE_KEY && process.env.GH_APP_SLUG);
};

// Created on first use, not at import time, so pages and tests that never
// touch the app don't need the env vars.
let cachedApp: App | null = null;

export const getGitHubApp = (): App => {
  if (cachedApp) {
    return cachedApp;
  }
  if (!isGitHubAppConfigured()) {
    throw new Error(GITHUB_APP_NOT_CONFIGURED);
  }

  cachedApp = new App({
    appId: process.env.GH_APP_ID as string,
    privateKey: readPrivateKey(process.env.GH_PRIVATE_KEY as string),
  });
  return cachedApp;
};

// Asks GitHub (as the app itself) whether the app is installed on this repo.
// The installation id always comes from GitHub, never from the browser or a URL.
export const getInstallationId = async (owner: string, repo: string): Promise<number | null> => {
  try {
    const { data } = await getGitHubApp().octokit.rest.apps.getRepoInstallation({ owner, repo });
    return data.id;
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) {
      return null; // not installed on this repo
    }
    throw error;
  }
};

// An Octokit that acts with the installation's permissions (contents + pull requests).
export const getInstallationOctokit = async (installationId: number) => {
  return getGitHubApp().getInstallationOctokit(installationId);
};

// GitHub sends the visitor back to our Setup URL with this `state`, so they land on their report again.
export const getInstallUrl = (returnPath: string): string => {
  const slug = process.env.GH_APP_SLUG ?? "";
  return `https://github.com/apps/${encodeURIComponent(slug)}/installations/new?state=${encodeURIComponent(returnPath)}`;
};

// Only our own report pages are allowed as a return path. Anything else
// (another site, a strange path) becomes "/", so the redirect can't be abused.
export const toSafeReturnPath = (value: string | null): string => {
  if (value && /^\/report\/[a-f0-9]{24}$/i.test(value)) {
    return value;
  }
  return "/";
};
