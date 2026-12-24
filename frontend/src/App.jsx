import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { FullPageMessage, Spinner } from "./components/ui.jsx";
import { useSession } from "./hooks/useSession.js";
import HomePage from "./pages/HomePage.jsx";
import ProjectsPage from "./pages/ProjectsPage.jsx";

// The editor is by far the largest part, so visitors to the home page do not download it.
const EditorPage = lazy(() => import("./pages/EditorPage.jsx"));

export default function App() {
  const session = useSession();
  const loading = <FullPageMessage><Spinner /> Loading</FullPageMessage>;
  if (session.loading) return loading;

  return (
    <BrowserRouter>
      <Suspense fallback={loading}>
        <Routes>
          <Route path="/" element={session.user ? <ProjectsPage session={session} /> : <HomePage session={session} />} />
          <Route path="/project/:projectId" element={session.user ? <EditorPage /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
