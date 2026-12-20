export interface PasswordResetRequest {
  id: string;
  email: string;
  requestedAt: number;
  status: 'pending' | 'resolved';
  mode?: 'auto_email' | 'admin_fallback';
  resolvedAt?: number;
  resolvedBy?: string;
}

/**
 * Pluggable notifier interface so real email delivery (Resend, Supabase, EmailJS)
 * can be added without modifying any UI component.
 */
export interface ResetRequestNotifier {
  notify(request: PasswordResetRequest): Promise<void>;
}

const RESET_REQUESTS_KEY = 'vozbridge_reset_requests_v1';
const USED_RESET_HASHES_KEY = 'vozbridge_used_reset_hashes_v1';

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

  async createRequest(
    email: string,
    mode: 'auto_email' | 'admin_fallback' = 'admin_fallback'
  ): Promise<PasswordResetRequest> {
    const normalized = email.trim().toLowerCase();
    const existing = this.getRequests();
    const request: PasswordResetRequest = {
      id: `rst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      email: normalized,
      requestedAt: Date.now(),
      status: 'pending',
      mode,
    };
    const updated = [request, ...existing].slice(0, 100);
    this.saveRequests(updated);
    await this.notifier.notify(request).catch(() => undefined);
    return request;
  }

  markAutoResetCompleted(email: string): PasswordResetRequest[] {
    const normalized = email.trim().toLowerCase();
    const existing = this.getRequests();
    let matched = false;
    const updated = existing.map((r) => {
      if (!matched && r.email.toLowerCase() === normalized && r.status === 'pending') {
        matched = true;
        return {
          ...r,
          mode: r.mode ?? ('auto_email' as const),
          status: 'resolved' as const,
          resolvedAt: Date.now(),
          resolvedBy: 'Auto-Reset',
        };
      }
      return r;
    });
    if (!matched) {
      updated.unshift({
        id: `rst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        email: normalized,
        requestedAt: Date.now(),
        status: 'resolved',
        mode: 'auto_email',
        resolvedAt: Date.now(),
        resolvedBy: 'Auto-Reset',
      });
    }
    const bounded = updated.slice(0, 100);
    this.saveRequests(bounded);
    return bounded;
  }

  isTokenHashUsed(tokenHash: string): boolean {
    try {
      const raw = window.localStorage.getItem(USED_RESET_HASHES_KEY);
      if (!raw) return false;
      const list = JSON.parse(raw) as unknown;
      return Array.isArray(list) && list.includes(tokenHash);
    } catch {
      return false;
    }
  }

  markTokenHashUsed(tokenHash: string): void {
    try {
      const raw = window.localStorage.getItem(USED_RESET_HASHES_KEY);
      const list = raw ? (JSON.parse(raw) as string[]) : [];
      const next = Array.isArray(list) ? [tokenHash, ...list.filter((h) => h !== tokenHash)].slice(0, 50) : [tokenHash];
      window.localStorage.setItem(USED_RESET_HASHES_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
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
