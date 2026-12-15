import { Outlet } from "@tanstack/react-router";
import { SidebarNav } from "@/components/sidebar-nav";
import { Toaster } from "@/components/toast";

export function AppShell() {
  return (
    <div className="grid min-h-screen grid-cols-1 md:grid-cols-[208px_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <SidebarNav />
      <main id="main" className="min-w-0 px-4 pt-[26px] pb-[34px] md:px-[30px]">
        <Outlet />
      </main>
      <Toaster />
    </div>
  );
}
