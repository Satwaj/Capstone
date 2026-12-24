// Runs once while the image is built, so Node can store compiled code for every service.
process.env.JWT_SECRET ||= "build";
process.env.SANDBOX_RUNTIME ||= "workspace";
await Promise.all([
  "../Auth/src/index.js", "../Sandbox/server/src/index.js", "../notification/src/index.js",
  "../Ai-orchestration/src/index.js", "../Ai-orchestration/src/agents/code.agent.js", "../Ai-orchestration/src/config/providers.js",
].map((file) => import(file)));
process.exit(0);
