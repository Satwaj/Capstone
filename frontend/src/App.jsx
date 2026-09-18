import { BrowserRouter } from "react-router-dom";
import { useEffect } from "react";
import AppRoutes from "./routes";

function AuthTokenHandler() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (token) {
      localStorage.setItem("token", token);
      const url = new URL(window.location.href);
      url.searchParams.delete("token");
      window.history.replaceState({}, document.title, url.pathname + url.search);
    }
  }, []);

  return null;
}

function App() {
  return (
    <BrowserRouter>
      <AuthTokenHandler />
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;
