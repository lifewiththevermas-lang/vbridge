export interface PasswordResetRequest {
  id: string;
  email: string;
  requestedAt: number;
  status: 'pending' | 'resolved';
  resolvedAt?: number;
  resolvedBy?: string;
}

/**
 * Pluggable notifier interface so real email delivery (Supabase, EmailJS, Firebase)
 * can be added later without modifying any UI component.
 */
export interface ResetRequestNotifier {
  notify(request: PasswordResetRequest): Promise<void>;
}

const RESET_REQUESTS_KEY = 'vozbridge_reset_requests_v1';

const localOnlyNotifier: ResetRequestNotifier = {
  async notify() {
    // Local-only mode: request is persisted in localStorage for the Master Admin console.
  },
};

class ResetRequestService {
  private notifier: ResetRequestNotifier = localOnlyNotifier;

  setNotifier(notifier: ResetRequestNotifier): void {
    this.notifier = notifier;
  }

  getRequests(): PasswordResetRequest[] {
    try {
      const raw = window.localStorage.getItem(RESET_REQUESTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as PasswordResetRequest[]) : [];
    } catch {
      return [];
    }
  }

  saveRequests(requests: PasswordResetRequest[]): void {
    try {
      window.localStorage.setItem(RESET_REQUESTS_KEY, JSON.stringify(requests));
    } catch {
      // Storage unavailable
    }
  }

  getPendingCount(): number {
    return this.getRequests().filter((r) => r.status === 'pending').length;
  }

  async createRequest(email: string): Promise<PasswordResetRequest> {
    const normalized = email.trim().toLowerCase();
    const existing = this.getRequests();
    const request: PasswordResetRequest = {
      id: `rst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      email: normalized,
      requestedAt: Date.now(),
      status: 'pending',
    };
    const updated = [request, ...existing].slice(0, 100);
    this.saveRequests(updated);
    await this.notifier.notify(request).catch(() => undefined);
    return request;
  }

  resolveForEmail(email: string, resolvedBy = 'SUM&SUN'): PasswordResetRequest[] {
    const normalized = email.trim().toLowerCase();
    const updated = this.getRequests().map((r) =>
      r.email.toLowerCase() === normalized && r.status === 'pending'
        ? { ...r, status: 'resolved' as const, resolvedAt: Date.now(), resolvedBy }
        : r
    );
    this.saveRequests(updated);
    return updated;
  }

  markResolved(requestId: string, resolvedBy = 'SUM&SUN'): PasswordResetRequest[] {
    const updated = this.getRequests().map((r) =>
      r.id === requestId
        ? { ...r, status: 'resolved' as const, resolvedAt: Date.now(), resolvedBy }
        : r
    );
    this.saveRequests(updated);
    return updated;
  }

  deleteRequest(requestId: string): PasswordResetRequest[] {
    const updated = this.getRequests().filter((r) => r.id !== requestId);
    this.saveRequests(updated);
    return updated;
  }
}

export const resetRequestService = new ResetRequestService();
