import { useLocation } from "react-router-dom";
import AppShell, { isAuthPath } from "./AppShell";
import Footer from "./Footer";
import { BreadcrumbProvider } from "../context/BreadcrumbContext";
import { useSettings } from "../context/SettingsContext";

export default function Layout({ children }) {
  const { error: settingsError, refreshSettings } = useSettings();
  const { pathname } = useLocation();

  const banner = settingsError ? (
    <div role="alert" className="border-b border-amber-300/20 bg-amber-300/10 px-4 py-2 text-center text-xs text-amber-100">
      {settingsError}{" "}
      <button type="button" onClick={() => refreshSettings().catch(() => {})} className="ml-2 underline">Retry</button>
    </div>
  ) : null;

  // Log in / sign up / password pages are full-screen, without the app frame.
  if (isAuthPath(pathname)) {
    return (
      <div className="min-h-screen bg-mall-900">
        {banner}
        <main>{children}</main>
      </div>
    );
  }

  return (
    <BreadcrumbProvider>
      <AppShell footer={<Footer />}>
        {banner}
        <main className="flex-1">{children}</main>
      </AppShell>
    </BreadcrumbProvider>
  );
}
