import "dotenv/config";
import { Conseiller } from "./conseiller.js";

const DEFAULT_TASK =
  "Build a concurrent worker pool in Go with graceful shutdown. Show the code and explain the shutdown sequence.";

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("Missing ANTHROPIC_API_KEY. Copy .env.example to .env and set it.");
    process.exit(1);
  }

  const task = process.argv.slice(2).join(" ").trim() || DEFAULT_TASK;

  const agent = new Conseiller({
    executor: process.env.CONSEILLER_EXECUTOR ?? "claude-sonnet-4-6",
    advisor: process.env.CONSEILLER_ADVISOR ?? "claude-opus-4-7",
    cacheAdvisor: true,
  });

  console.log(`▌ task: ${task}\n`);
  console.log(`▌ executor: ${process.env.CONSEILLER_EXECUTOR ?? "claude-sonnet-4-6"}`);
  console.log(`▌ advisor:  ${process.env.CONSEILLER_ADVISOR ?? "claude-opus-4-7"}\n`);

  const start = Date.now();
  const result = await agent.send(task);
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);

  console.log("─── response ─────────────────────────────────────────");
  console.log(result.text);
  console.log("─── advisor activity ─────────────────────────────────");
  console.log(`advisor calls: ${result.advisorCalls}`);
  console.log(`elapsed:       ${elapsed}s`);
  console.log("─── usage ────────────────────────────────────────────");
  const c = result.cost;
  console.log(
    `executor  in=${c.executorInputTokens}  out=${c.executorOutputTokens}  cache_read=${c.executorCacheReadTokens}`,
  );
  console.log(
    `advisor   in=${c.advisorInputTokens}  out=${c.advisorOutputTokens}  cache_read=${c.advisorCacheReadTokens}`,
  );
  console.log("──────────────────────────────────────────────────────");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
