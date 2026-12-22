
import { useEffect, useState } from "react";
import { RouterProvider } from "react-router-dom";

import router from "@/app/router";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { useAuthStore } from "@/stores/auth-store";

export default function App() {
  const { restoreSession } = useAuth();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      if (!useAuthStore.persist.hasHydrated()) {
        await new Promise<void>((resolve) => {
          const unsub = useAuthStore.persist.onFinishHydration(() => {
            unsub();
            resolve();
          });
        });
      }

      await restoreSession();

      if (mounted) {
        setIsReady(true);
      }
    }

    initialize();

    return () => {
      mounted = false;
    };
  }, [restoreSession]);

  if (!isReady) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground">
          Memeriksa sesi pengguna...
        </p>
      </main>
    );
  }

  return <RouterProvider router={router} />;
}
