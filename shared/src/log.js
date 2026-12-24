// One JSON object per line: readable by Render, CloudWatch and `kubectl logs` alike.
function write(level, message, fields = {}) {
  const entry = { time: new Date().toISOString(), level, message, ...fields };
  if (fields.error instanceof Error) {
    entry.error = fields.error.message;
    entry.stack = fields.error.stack;
  }
  (level === "error" ? console.error : console.log)(JSON.stringify(entry));
}

export const log = {
  info: (message, fields) => write("info", message, fields),
  warn: (message, fields) => write("warn", message, fields),
  error: (message, fields) => write("error", message, fields),
};
