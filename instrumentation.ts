export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Keep the Node-only validator in Next.js's instrumentation dependency trace.
  const { initSamlify } = await import("./lib/samlify");
  await initSamlify();
}
