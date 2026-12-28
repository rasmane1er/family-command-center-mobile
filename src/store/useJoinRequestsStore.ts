import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { mmkvStorage } from '../storage/mmkvStorage';
import { apiRequest } from '../api/client';
import { useFamilyStore } from './useFamilyStore';

export interface JoinRequest {
  id: string;
  familyId: string;
  familyName: string;
  requesterName: string;
  requesterEmail?: string;
  requesterRole: 'parent' | 'child' | 'guardian' | 'grandparent' | 'caregiver';
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

interface JoinRequestsState {
  requests: JoinRequest[];
  // Answered requests cleared from the history on this phone.
  hidden: string[];
  /** When this account last asked to join a family, until it is let in. */
  askedAt: number | null;
  /** Asks the family whose invite code was scanned. Throws if it did not get there. */
  sendRequest: (familyId: string, requesterName: string, requesterRole: JoinRequest['requesterRole']) => Promise<void>;
  /** The requests sent to my family. */
  fetchFromServer: () => Promise<void>;
  /** Resolves once the server has moved them in. Throws if it did not. */
  approveRequest: (id: string) => Promise<void>;
  rejectRequest: (id: string) => void;
  clearRequests: () => void;
  clearHistory: () => void;
}

export const useJoinRequestsStore = create<JoinRequestsState>()(
  persist(
    (set, get) => {
      const answer = (id: string, status: 'rejected') => {
        const setStatus = (value: JoinRequest['status']) =>
          set((state) => ({ requests: state.requests.map((r) => (r.id === id ? { ...r, status: value } : r)) }));
        setStatus(status);
        // Back to waiting if the server did not hear the answer.
        apiRequest(`/join-requests/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
          .catch(() => setStatus('pending'));
      };

      return {
        requests: [],
        hidden: [],
        askedAt: null,

        sendRequest: async (familyId, requesterName, requesterRole) => {
          await apiRequest('/join-requests', {
            method: 'POST',
            body: JSON.stringify({ familyId, requesterName, requesterRole }),
          });
          set({ askedAt: Date.now() });
        },

        fetchFromServer: async () => {
          try {
            const { requests } = await apiRequest<{ requests: Omit<JoinRequest, 'familyName'>[] }>('/join-requests');
            const familyName = useFamilyStore.getState().family?.name ?? '';
            const { hidden } = get();
            set({ requests: requests.filter((r) => !hidden.includes(r.id)).map((r) => ({ ...r, familyName })) });
          } catch {
            // Offline: keep what is already here.
          }
        },

        approveRequest: async (id) => {
          await apiRequest(`/join-requests/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) });
          set((state) => ({ requests: state.requests.map((r) => (r.id === id ? { ...r, status: 'approved' } : r)) }));
        },
        rejectRequest: (id) => answer(id, 'rejected'),

        clearHistory: () =>
          set((state) => ({
            hidden: [...state.hidden, ...state.requests.filter((r) => r.status !== 'pending').map((r) => r.id)].slice(-200),
            requests: state.requests.filter((r) => r.status === 'pending'),
          })),

        clearRequests: () => set({ requests: [], hidden: [] }),
      };
    },
    {
      name: 'join-requests-store',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({
        requests: state.requests,
        hidden: state.hidden,
        askedAt: state.askedAt,
      }),
    }
  )
);
