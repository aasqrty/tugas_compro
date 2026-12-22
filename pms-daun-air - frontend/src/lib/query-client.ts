
import { QueryClient } from "@tanstack/react-query";
import axios from "axios";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 menit
      gcTime: 1000 * 60 * 10, // 10 menit
      retry: (failureCount, error: unknown) => {
        const status = axios.isAxiosError(error)
          ? error.response?.status
          : undefined;

        // Jangan mengulang request jika akses ditolak
        if (status === 401 || status === 403) {
          return false;
        }

        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
    },

    mutations: {
      retry: false,
    },
  },
});

