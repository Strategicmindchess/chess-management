import useSWR, { mutate } from "swr";

export const STUDENT_MY_CLASSES_KEY = "/api/student/my-classes";

export type StudentDashboardResponse = {
  todayInstances: any[];
  upcomingInstances: any[];
  assignments: any[];
};

export function useStudentMyClasses() {
  const { data, error, isLoading } = useSWR<StudentDashboardResponse>(STUDENT_MY_CLASSES_KEY, async (url: string) => {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error("Failed to load classes");
    return response.json();
  }, {
    dedupingInterval: 0,
    refreshInterval: 15_000,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    shouldRetryOnError: true,
  });

  return {
    data,
    isLoading,
    error,
  };
}

export function invalidateStudentMyClasses() {
  return mutate(STUDENT_MY_CLASSES_KEY);
}

