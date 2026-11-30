/**
 * Links from the HTML report to the repository on GitHub: the commit the run
 * was for, the run itself, and the file of each test.
 *
 * Every part of a link comes from the environment that GitHub sets or from a
 * test report, so each one is checked before it goes into a URL. A link that
 * cannot be made safely is left out, not guessed.
 */

/** Where the run happened, from the variables GitHub sets in every workflow. */
export interface Source {
  /** "https://github.com", or the address of a GitHub Enterprise server. */
  serverUrl: string;
  /** "owner/name". */
  repository: string;
  /** The commit the run was for: 40 hexadecimal digits (64 in a SHA-256 repository). */
  sha: string;
  /** The workflow run's number, when known. */
  runId?: string | undefined;
}

const SERVER_URL = /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?$/;
const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
/** A commit id: 40 lowercase hexadecimal digits, or 64 in a SHA-256 repository. */
export const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const RUN_ID = /^[0-9]+$/;

/**
 * The source from GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_SHA and
 * GITHUB_RUN_ID. Undefined outside a workflow, or if any of the first three is
 * missing or not what GitHub would set: then the report has no links.
 */
export function sourceFromEnv(getEnv: (name: string) => string | undefined): Source | undefined {
  const serverUrl = getEnv("GITHUB_SERVER_URL")?.replace(/\/+$/, "") ?? "";
  const repository = getEnv("GITHUB_REPOSITORY") ?? "";
  const sha = getEnv("GITHUB_SHA") ?? "";
  const runId = getEnv("GITHUB_RUN_ID");
  if (!SERVER_URL.test(serverUrl) || !REPOSITORY.test(repository) || !SHA.test(sha)) {
    return undefined;
  }
  // "." and ".." match the pattern but are not repository names.
  if (repository.split("/").some((part) => part === "." || part === "..")) return undefined;
  return {
    serverUrl,
    repository,
    sha,
    runId: runId !== undefined && RUN_ID.test(runId) ? runId : undefined,
  };
}

export function repositoryUrl(source: Source): string {
  return `${source.serverUrl}/${source.repository}`;
}

export function commitUrl(source: Source): string {
  return `${repositoryUrl(source)}/commit/${source.sha}`;
}

export function runUrl(source: Source): string | undefined {
  return source.runId === undefined
    ? undefined
    : `${repositoryUrl(source)}/actions/runs/${source.runId}`;
}

/**
 * The path of a test's file, if its classname is one: Vitest and Pester write
 * the test file's path, relative to where they ran, as the classname. Only a
 * plain relative path counts: forward slashes, no empty, "." or ".." parts, no
 * drive letter and no control characters. Whether the file exists is checked
 * by the caller, because a classname such as "tests.test_demo" (pytest) looks
 * like a file name too.
 */
export function relativeFilePath(classname: string): string | undefined {
  if (classname === "" || classname.length > 500) return undefined;
  // eslint-disable-next-line no-control-regex -- matching control characters is the point
  if (/[\\\u{0}-\u{1F}\u{7F}]/u.test(classname) || /^[A-Za-z]:/.test(classname)) return undefined;
  const parts = classname.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return undefined;
  return classname;
}

/** A link to a file at the run's commit, with each part of the path encoded. */
export function fileUrl(source: Source, path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${repositoryUrl(source)}/blob/${source.sha}/${encoded}`;
}
