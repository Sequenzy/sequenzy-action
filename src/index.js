import { runAction } from "./core.js";

try {
  await runAction(process.env);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`::error::${message}`);
  process.exitCode = 1;
}
