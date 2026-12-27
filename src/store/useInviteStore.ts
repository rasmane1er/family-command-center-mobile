import { create } from 'zustand';

// The code from an invite link opened in the app. Not saved to disk: the web
// page behind the link also shows the code, to copy or type.
export const useInviteStore = create<{ code: string | null }>(() => ({ code: null }));

// familycommandcenter://invite?code=AB12CD34
export function inviteCodeFromUrl(url: string | null | undefined): string | null {
  const match = url?.match(/:\/\/invite\/?\?(?:[^#]*&)?code=([A-Za-z0-9]{8})(?![A-Za-z0-9])/);
  return match ? match[1].toUpperCase() : null;
}
