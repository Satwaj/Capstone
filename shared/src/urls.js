const trim = (url) => url?.replace(/\/$/, "");

/** The address people open in the browser. Render sets RENDER_EXTERNAL_URL by itself. */
export const publicUrl = () => trim(process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL) || "http://localhost:8080";

/** Fills `{id}` or `{slug}` in an address. */
export const fillTemplate = (template, values) =>
  template.replace(/\{(\w+)\}/g, (_, key) => encodeURIComponent(values[key]));

/**
 * Where sandboxes are reached. With a workspace host (Render) everything hangs off its one
 * address. On Kubernetes each sandbox has its own subdomain. Any of them can be overridden.
 */
export function sandboxUrls() {
  const { env } = process;
  const internal = trim(env.WORKSPACE_HOST_URL);
  const external = trim(env.WORKSPACE_PUBLIC_URL) || internal;
  return {
    agentInternal: env.AGENT_URL_TEMPLATE || (internal ? `${internal}/s/{id}/agent` : "http://sandbox-service-{id}:3000"),
    agent: env.AGENT_PUBLIC_URL_TEMPLATE || (external ? `${external}/s/{id}/agent` : "http://{id}.agent.localhost"),
    preview: env.PREVIEW_URL_TEMPLATE || (external ? `${external}/s/{id}/preview/` : "http://{id}.preview.localhost/"),
    site: env.PUBLISH_URL_TEMPLATE || (external ? `${external}/p/{slug}/` : "http://{slug}.site.localhost/"),
  };
}

/** Another service's address. When all services share one process (Render), that is this process. */
export const serviceUrl = (name) =>
  trim(process.env[`${name.toUpperCase()}_API_URL`]) || `http://127.0.0.1:${process.env.PORT || 3000}`;
