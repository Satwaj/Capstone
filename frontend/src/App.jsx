import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { FullPageMessage, Spinner } from "./components/ui.jsx";
import { useSession } from "./hooks/useSession.js";
import HomePage from "./pages/HomePage.jsx";
import ProjectsPage from "./pages/ProjectsPage.jsx";

// The editor is by far the largest part, so visitors to the home page do not download it.
const loadEditor = () => import("./pages/EditorPage.jsx");
const EditorPage = lazy(loadEditor);
const AdminPage = lazy(() => import("./pages/AdminPage.jsx"));

export default function App() {
  const session = useSession();
  const signedIn = Boolean(session.user);

  // Once the projects page has settled, fetch the editor in the background so projects open at once.
  useEffect(() => {
    if (!signedIn) return undefined;
    const timer = setTimeout(() => { loadEditor().catch(() => {}); }, 1200);
    return () => clearTimeout(timer);
  }, [signedIn]);

  const loading = <FullPageMessage><Spinner /> Loading</FullPageMessage>;
  if (session.loading) return loading;

  return (
    <BrowserRouter>
      <Suspense fallback={loading}>
        <Routes>
          <Route path="/" element={session.user ? <ProjectsPage session={session} /> : <HomePage session={session} />} />
          <Route path="/project/:projectId" element={session.user ? <EditorPage session={session} /> : <Navigate to="/" replace />} />
          {session.user?.isAdmin && <Route path="/admin" element={<AdminPage />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
