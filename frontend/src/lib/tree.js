/** Turns flat paths into a sorted tree: folders first, then files, each by name. */
export function buildTree(paths) {
  const root = { children: new Map() };
  for (const path of paths) {
    let node = root;
    const parts = path.split("/");
    parts.forEach((name, index) => {
      const isFile = index === parts.length - 1;
      if (!node.children.has(name)) {
        node.children.set(name, { name, path: parts.slice(0, index + 1).join("/"), children: isFile ? null : new Map() });
      }
      node = node.children.get(name);
    });
  }
  const sort = (node) =>
    [...node.children.values()]
      .sort((a, b) => Boolean(b.children) - Boolean(a.children) || a.name.localeCompare(b.name))
      .map((child) => (child.children ? { ...child, children: sort(child) } : child));
  return sort(root);
}
