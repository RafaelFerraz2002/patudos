import { type LoginBody, type RegisterBody, type ResetPasswordBody } from '@patudos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type AuthResponse, authApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { meQueryKey } from '@/auth/use-me';

/** Persists the session and seeds the `me` cache so the profile renders without a refetch. */
export function useStartSession() {
  const queryClient = useQueryClient();
  return async (res: AuthResponse) => {
    await useSession.getState().signIn(res);
    queryClient.setQueryData(meQueryKey, res.user);
    return res;
  };
}

export function useLogin() {
  const start = useStartSession();
  return useMutation({
    mutationFn: async (body: LoginBody) => start(await authApi.login(body)),
  });
}

export function useRegister() {
  const start = useStartSession();
  return useMutation({
    mutationFn: async (body: RegisterBody) => start(await authApi.register(body)),
  });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: (email: string) => authApi.forgotPassword(email) });
}

export function useResetPassword() {
  return useMutation({ mutationFn: (body: ResetPasswordBody) => authApi.resetPassword(body) });
}
