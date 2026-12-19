import React, { useState } from 'react';
import { LogOut, Shield, Trash2, UserCheck } from 'lucide-react';
import {
  AuthUser,
  authService,
  evaluatePasswordStrength,
} from '../services/authService';
import { PrivacyVoiceConsentNote } from './AppDisclaimer';

interface AccountSecurityPanelProps {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
}

export const AccountSecurityPanel: React.FC<AccountSecurityPanelProps> = ({
  user,
  onUserUpdated,
  onLogout,
}) => {
  // Change Password
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passMsg, setPassMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Guest Upgrade
  const [upName, setUpName] = useState('');
  const [upEmail, setUpEmail] = useState('');
  const [upPass, setUpPass] = useState('');
  const [upConfirm, setUpConfirm] = useState('');
  const [upMsg, setUpMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isGuest = user.role === 'guest';
  const strength = evaluatePasswordStrength(newPass || upPass);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    const res = await authService.changeUserPassword(user.id, curPass, newPass, confirmPass);
    if (!res.ok) {
      setPassMsg({ ok: false, text: res.error });
      return;
    }
    setCurPass('');
    setNewPass('');
    setConfirmPass('');
    setPassMsg({ ok: true, text: 'Password updated successfully.' });
  };

  const handleUpgradeGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpMsg(null);
    const res = await authService.upgradeGuestAccount(user.id, {
      fullName: upName,
      email: upEmail,
      password: upPass,
      confirmPassword: upConfirm,
    });
    if (!res.ok) {
      setUpMsg({ ok: false, text: res.error });
      return;
    }
    onUserUpdated(res.user);
    setUpMsg({ ok: true, text: 'Account upgraded! Your history is preserved.' });
  };

  const handleDeleteAccount = () => {
    authService.deleteUser(user.id);
    onLogout();
  };

  return (
    <div className="space-y-3 border-t border-slate-700/70 pt-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider vb-text-muted">
          <Shield className="w-3.5 h-3.5 text-teal-400" />
          Account &amp; Security
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white text-xs font-bold px-3 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Log Out
        </button>
      </div>

      {/* Signed-In Profile Card */}
      <div className="vb-subtle rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <div className="font-bold truncate">{user.fullName}</div>
          <div className="vb-text-muted truncate">{user.email}</div>
        </div>
        <span className="shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-400/40">
          {isGuest ? 'Guest' : 'Account'}
        </span>
      </div>

      {/* Upgrade Guest Account Notice & Form */}
      {isGuest ? (
        <form
          onSubmit={(e) => void handleUpgradeGuest(e)}
          className="vb-subtle rounded-xl p-3 space-y-2 border border-amber-500/35"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <UserCheck className="w-4 h-4 shrink-0" />
            Upgrade to a Full Account (keep all history)
          </div>
          {upMsg && (
            <p className={`text-xs font-semibold ${upMsg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
              {upMsg.text}
            </p>
          )}
          <input
            type="text"
            required
            value={upName}
            onChange={(e) => setUpName(e.target.value)}
            placeholder="Full Name"
            className="w-full min-h-[42px] rounded-lg vb-card px-3 text-xs outline-none focus:border-teal-500"
          />
          <input
            type="email"
            required
            value={upEmail}
            onChange={(e) => setUpEmail(e.target.value)}
            placeholder="Email address"
            className="w-full min-h-[42px] rounded-lg vb-card px-3 text-xs outline-none focus:border-teal-500"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="password"
              required
              minLength={8}
              value={upPass}
              onChange={(e) => setUpPass(e.target.value)}
              placeholder="Password (8+)"
              className="w-full min-h-[42px] rounded-lg vb-card px-3 text-xs outline-none focus:border-teal-500"
            />
            <input
              type="password"
              required
              value={upConfirm}
              onChange={(e) => setUpConfirm(e.target.value)}
              placeholder="Confirm"
              className="w-full min-h-[42px] rounded-lg vb-card px-3 text-xs outline-none focus:border-teal-500"
            />
          </div>
          {upPass && (
            <div className="text-[11px] vb-text-muted">
              Strength: <strong>{strength.label}</strong>
            </div>
          )}
          <button
            type="submit"
            className="w-full min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs cursor-pointer"
          >
            Save &amp; Upgrade Account
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void handleChangePassword(e)} className="vb-subtle rounded-xl p-3 space-y-2">
          <div className="text-xs font-bold">Change Password</div>
          {passMsg && (
            <p className={`text-xs font-semibold ${passMsg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
              {passMsg.text}
            </p>
          )}
          <input
            type="password"
            required
            value={curPass}
            onChange={(e) => setCurPass(e.target.value)}
            placeholder="Current Password"
            className="w-full min-h-[42px] rounded-lg vb-card px-3 text-xs outline-none focus:border-teal-500"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="password"
              required
              minLength={8}
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="New Password (8+)"
              className="w-full min-h-[42px] rounded-lg vb-card px-3 text-xs outline-none focus:border-teal-500"
            />
            <input
              type="password"
              required
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              placeholder="Confirm New"
              className="w-full min-h-[42px] rounded-lg vb-card px-3 text-xs outline-none focus:border-teal-500"
            />
          </div>
          {newPass && (
            <div className="text-[11px] vb-text-muted">
              Strength: <strong>{strength.label}</strong>
            </div>
          )}
          <button
            type="submit"
            className="w-full min-h-[42px] rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-xs cursor-pointer"
          >
            Update Password
          </button>
        </form>
      )}

      <PrivacyVoiceConsentNote />

      {/* Delete My Account */}
      {!confirmDelete ? (
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="w-full min-h-[40px] rounded-xl vb-subtle hover:bg-rose-500/15 hover:text-rose-300 text-xs font-semibold vb-text-muted inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete My Account
        </button>
      ) : (
        <div className="rounded-xl border border-rose-500/45 bg-rose-500/12 p-3 space-y-2 text-xs">
          <p className="text-rose-200 font-semibold">
            Permanently delete your local account and sign out?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="flex-1 min-h-[40px] rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
            >
              Confirm Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="flex-1 min-h-[40px] rounded-lg vb-card font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
