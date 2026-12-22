import { Outlet } from "react-router-dom";
import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { useAuthStore } from "@/stores/auth-store";

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const activePropertyId = useAuthStore(
    (state) => state.activePropertyId ?? "1"
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="min-h-screen lg:pl-60">
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <main key={activePropertyId} className="p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
