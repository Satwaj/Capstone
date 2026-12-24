import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Trash2 } from "lucide-react";

const columns = ["To do", "In progress", "Done"];
const starter = [
  { id: 1, title: "Write the project brief", column: 0 },
  { id: 2, title: "Sketch the home screen", column: 1 },
  { id: 3, title: "Pick a name", column: 2 },
];

function load() {
  try {
    return JSON.parse(localStorage.getItem("tasks")) || starter;
  } catch {
    return starter;
  }
}

export default function App() {
  const [tasks, setTasks] = useState(load);
  const [title, setTitle] = useState("");

  useEffect(() => {
    try { localStorage.setItem("tasks", JSON.stringify(tasks)); } catch { /* storage is blocked */ }
  }, [tasks]);

  const add = (event) => {
    event.preventDefault();
    if (!title.trim()) return;
    setTasks([...tasks, { id: Date.now(), title: title.trim(), column: 0 }]);
    setTitle("");
  };
  const move = (id, step) => setTasks(tasks.map((task) => (task.id === id ? { ...task, column: task.column + step } : task)));
  const button = "rounded p-1.5 text-muted hover:bg-line disabled:opacity-30";

  return (
    <main className="min-h-screen px-5 py-10">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-3xl font-semibold tracking-tight">Tasks</h1>
        <form onSubmit={add} className="mt-6 flex max-w-md gap-2">
          <label htmlFor="title" className="sr-only">New task</label>
          <input id="title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What needs doing?" className="min-w-0 flex-1 rounded-md border border-muted bg-surface px-3 py-2" />
          <button type="submit" className="rounded-md bg-accent px-4 py-2 font-medium text-on-accent hover:opacity-85">Add</button>
        </form>

        <div className="mt-10 grid gap-8 md:grid-cols-3">
          {columns.map((name, index) => {
            const items = tasks.filter((task) => task.column === index);
            return (
              <section key={name} aria-label={name}>
                <h2 className="border-b-2 border-ink pb-2 font-medium">{name} <span className="text-muted">{items.length}</span></h2>
                <ul>
                  {items.map((task) => (
                    <li key={task.id} className="flex items-center gap-1 border-b border-line py-2">
                      <span className="min-w-0 flex-1 break-words">{task.title}</span>
                      <button type="button" className={button} disabled={index === 0} onClick={() => move(task.id, -1)} aria-label={`Move ${task.title} back`}><ArrowLeft className="size-4" /></button>
                      <button type="button" className={button} disabled={index === 2} onClick={() => move(task.id, 1)} aria-label={`Move ${task.title} forward`}><ArrowRight className="size-4" /></button>
                      <button type="button" className={button} onClick={() => setTasks(tasks.filter((item) => item.id !== task.id))} aria-label={`Delete ${task.title}`}><Trash2 className="size-4" /></button>
                    </li>
                  ))}
                  {items.length === 0 && <li className="py-3 text-muted">Nothing here yet</li>}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
