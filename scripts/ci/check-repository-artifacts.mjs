import { execFileSync } from "node:child_process";

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);

const prohibited = tracked.filter((file) =>
  /\.(?:db|sqlite|sqlite3|dump|backup|bak)$/i.test(file) ||
  /\.(?:sqlite|db)-(?:wal|shm)$/i.test(file) ||
  /\.(?:sqlite|db)[.-](?:wal|shm)$/i.test(file),
);

if (prohibited.length) {
  console.error("Tracked database or backup artifacts detected:");
  for (const file of prohibited) console.error(`- ${file}`);
  process.exit(1);
}

console.log("Repository artifact check passed.");
