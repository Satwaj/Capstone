import * as kubernetes from "./kubernetes.js";
import * as workspace from "./workspace.js";

/**
 * Where sandboxes run. Both runtimes expose the same three functions
 * (create, destroy, list), and may offer more (reserve, remember, wake), so nothing else in the service knows which one is active.
 */
const runtimes = { kubernetes, workspace };
const name = process.env.SANDBOX_RUNTIME || "kubernetes";

if (!runtimes[name]) throw new Error(`SANDBOX_RUNTIME must be one of: ${Object.keys(runtimes).join(", ")}`);

export default runtimes[name];
