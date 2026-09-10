import { useQuery } from "@tanstack/react-query";

import { fetchSession, type SessionInfo } from "@/services/api/auth";

export const sessionQueryKey = ["auth", "session"];

export function useSession() {
    return useQuery<SessionInfo>({
        queryKey: sessionQueryKey,
        queryFn: fetchSession,
        staleTime: Infinity,
    });
}
