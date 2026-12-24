import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { agentApi } from "../lib/api.js";

/** Open files, unsaved edits and the file list. */
export function useFiles(sandbox) {
  const agent = useMemo(() => agentApi(sandbox), [sandbox]);
  const [paths, setPaths] = useState([]);
  const [tabs, setTabs] = useState([]);
  const [active, setActive] = useState(null);
  const [files, setFiles] = useState({}); // path -> { saved, draft, binary, version }
  const [error, setError] = useState(null);
  const filesRef = useRef(files);
  useEffect(() => { filesRef.current = files; }, [files]);

  const guard = useCallback(async (task) => {
    try {
      setError(null);
      return await task();
    } catch (failure) {
      setError(failure.message);
      return undefined;
    }
  }, []);

  const refresh = useCallback(() => guard(async () => setPaths(await agent.list())), [agent, guard]);

  const load = useCallback(async (path) => {
    const file = await agent.read(path);
    setFiles((current) => ({
      ...current,
      [path]: { saved: file.content ?? "", draft: file.content ?? "", binary: Boolean(file.binary), version: (current[path]?.version || 0) + 1 },
    }));
  }, [agent]);

  const open = useCallback((path) => guard(async () => {
    setTabs((current) => (current.includes(path) ? current : [...current, path]));
    setActive(path);
    if (!filesRef.current[path]) await load(path);
  }), [guard, load]);

  const forget = useCallback((path) => {
    setTabs((current) => {
      const next = current.filter((tab) => tab !== path);
      setActive((selected) => (selected === path ? next[Math.min(current.indexOf(path), next.length - 1)] || null : selected));
      return next;
    });
    setFiles((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== path)));
  }, []);

  const edit = useCallback((path, draft) => {
    setFiles((current) => (current[path] ? { ...current, [path]: { ...current[path], draft } } : current));
  }, []);

  const save = useCallback((path) => guard(async () => {
    const file = filesRef.current[path];
    if (!file || file.draft === file.saved) return;
    await agent.write(path, file.draft);
    setFiles((current) => (current[path] ? { ...current, [path]: { ...current[path], saved: file.draft } } : current));
  }), [agent, guard]);

  const saveAll = useCallback(
    () => Promise.all(Object.keys(filesRef.current).filter((path) => filesRef.current[path].draft !== filesRef.current[path].saved).map(save)),
    [save],
  );

  const create = useCallback((path) => guard(async () => {
    if ((await agent.list()).includes(path)) throw new Error("A file with that name already exists");
    await agent.write(path, "");
    await refresh();
    await open(path);
  }), [agent, guard, open, refresh]);

  const rename = useCallback((from, to) => guard(async () => {
    await agent.rename(from, to);
    const affected = Object.keys(filesRef.current).filter((path) => path === from || path.startsWith(`${from}/`));
    affected.forEach(forget);
    await refresh();
    if (affected.includes(from)) await open(to);
  }), [agent, forget, guard, open, refresh]);

  const remove = useCallback((path) => guard(async () => {
    await agent.remove(path);
    Object.keys(filesRef.current).filter((key) => key === path || key.startsWith(`${path}/`)).forEach(forget);
    await refresh();
  }), [agent, forget, guard, refresh]);

  /** After the AI or a restore changed files, reload every open tab from disk. */
  const reload = useCallback(() => guard(async () => {
    const list = await agent.list();
    setPaths(list);
    for (const path of Object.keys(filesRef.current)) {
      if (list.includes(path)) await load(path);
      else forget(path);
    }
  }), [agent, forget, guard, load]);

  useEffect(() => {
    let cancelled = false;
    agent.list().then((list) => {
      if (cancelled) return;
      setPaths(list);
      if (list.includes("src/App.jsx")) open("src/App.jsx");
    }, (failure) => { if (!cancelled) setError(failure.message); });
    return () => { cancelled = true; };
  }, [agent, open]);

  const isDirty = (path) => Boolean(files[path]) && files[path].draft !== files[path].saved;

  return { agent, paths, tabs, active, files, error, isDirty, setActive, setError, open, close: forget, edit, save, saveAll, create, rename, remove, refresh, reload };
}
