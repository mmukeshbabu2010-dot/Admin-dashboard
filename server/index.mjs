import { createDashboardRuntime } from "./runtime.mjs";

let runtime;
try {
  runtime = await createDashboardRuntime();
  const address = await runtime.start();
  const displayAddress = typeof address === "object" && address ? address.address + ":" + address.port : String(address);
  process.stdout.write("Dashboard API listening on " + displayAddress + "\n");
} catch {
  if (runtime) {
    try { await runtime.close(); } catch { /* keep startup failure generic */ }
    runtime = null;
  }
  process.stderr.write("Dashboard server failed to start. Check server configuration, installed dependencies and database connectivity.\n");
  process.exitCode = 1;
}

if (runtime) {
  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    try { await runtime.close(); process.exitCode = 0; }
    catch { process.exitCode = 1; }
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
