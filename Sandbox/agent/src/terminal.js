import pty from "@lydell/node-pty";

const MAX_TERMINALS = 5;

/** One shell per browser tab that opens a terminal. A dead shell is replaced on the next key press. */
export function attachTerminals(io, root) {
  let open = 0;

  io.on("connection", (socket) => {
    if (open >= MAX_TERMINALS) {
      socket.emit("terminal-output", "\r\nToo many terminals are open for this sandbox.\r\n");
      return socket.disconnect(true);
    }
    open += 1;

    let shell;
    let size = { cols: 80, rows: 24 };

    const start = () => {
      shell = pty.spawn("bash", ["--norc"], {
        name: "xterm-256color",
        ...size,
        cwd: root,
        env: { ...process.env, TERM: "xterm-256color", PS1: "\\[\\e[32m\\]\\w\\[\\e[0m\\] $ " },
      });
      shell.onData((data) => {
        socket.emit("terminal-output", data);
      });
      shell.onExit(() => {
        shell = undefined;
        socket.emit("terminal-output", "\r\n[shell closed: press any key to restart]\r\n");
      });
    };

    socket.on("terminal-input", (data) => {
      if (typeof data !== "string" || data.length > 100_000) return;
      if (!shell) return start();
      shell.write(data);
    });

    socket.on("terminal-resize", ({ cols, rows } = {}) => {
      if (!Number.isInteger(cols) || !Number.isInteger(rows)) return;
      size = { cols: Math.min(Math.max(cols, 2), 500), rows: Math.min(Math.max(rows, 2), 200) };
      shell?.resize(size.cols, size.rows);
    });

    socket.on("disconnect", () => {
      open -= 1;
      shell?.kill();
    });

    start();
  });
}
