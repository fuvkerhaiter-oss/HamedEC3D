/**
 * Vercel asks this before building (vercel.json "ignoreCommand"): exit 0 = skip the build, exit 1 = build.
 * Skips when everything that changed since the last successful deployment can't affect the website: documents, tests,
 * tools, database scripts, CI files. When in doubt (first deployment, unknown commit, git error) it builds.
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const NOT_THE_WEBSITE = [/^docs\//, /^tests\//, /^tools\//, /^supabase\//, /^assets-src\//, /^\.github\//, /^\.claude\//, /^[^/]+\.md$/, /^playwright\.config\.ts$/, /^eslint\.config\.mjs$/];

export const affectsWebsite = (file) => !NOT_THE_WEBSITE.some((re) => re.test(file));

export function decide(files) {
  return files === null || files.length === 0 || files.some(affectsWebsite) ? "build" : "skip";
}

function changedFiles(since) {
  if (!/^[0-9a-f]{40}$/.test(since ?? "")) return null;
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  try {
    return git("diff", "--name-only", since, "HEAD").split("\n").filter(Boolean);
  } catch {
    return null;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const answer = decide(changedFiles(process.env.VERCEL_GIT_PREVIOUS_SHA));
  console.log(answer === "skip" ? "Only documents, tests or tools changed: no new deployment needed." : "The website changed: deploying.");
  process.exit(answer === "skip" ? 0 : 1);
}
