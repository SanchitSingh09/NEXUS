"use client";

import { useState, useEffect, useCallback } from "react";
import { apiClient, ApiClientError, PaginationMeta } from "@/lib/api/client";

export type AsyncState<T> = {
  data: T | null;
  pagination?: PaginationMeta;
  loading: boolean;
  error: { message: string; requestId?: string; status?: number } | null;
  refetch: () => Promise<void>;
};

export function useApiQuery<T>(path: string | null): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [pagination, setPagination] = useState<PaginationMeta | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(Boolean(path));
  const [error, setError] = useState<AsyncState<T>["error"]>(null);

  const fetchData = useCallback(async () => {
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<T>(path);
      setData(res.data);
      setPagination(res.meta.pagination);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, requestId: err.requestId, status: err.status });
      } else {
        setError({ message: "Unable to load data. Please try again." });
      }
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (!path) return;
    let active = true;
    apiClient
      .get<T>(path)
      .then((res) => {
        if (!active) return;
        setData(res.data);
        setPagination(res.meta.pagination);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError) {
          setError({ message: err.message, requestId: err.requestId, status: err.status });
        } else {
          setError({ message: "Unable to load data. Please try again." });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path]);

  return { data, pagination, loading, error, refetch: fetchData };
}
