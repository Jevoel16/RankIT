import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchRecoveryAccounts, promoteToAdmin, removeAdminLink, resetAdminPassword } from '../../api';
import { LinkedAccounts, PasswordModal } from '../../components/AdminUsers';
import { Button, DataTable, ErrorState, FormField, Skeleton, useToast } from '../../components/ui';
import { ROLE_LABELS, accountStatus } from '../../utils/roles';

// Superadmin's only job: get an admin back in. Promote someone to admin, or reset an admin's password.
export default function RecoveryPanel() {
  const toast = useToast();
  const [users, setUsers] = useState(null);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');
  const [resetting, setResetting] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    return fetchRecoveryAccounts()
      .then((data) => setUsers(data || []))
      .catch((err) => {
        setError(err.message);
        toast.error(err.message);
      });
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    // Admins first, then everyone else who could be promoted.
    return (users || [])
      .filter((user) => !keyword || user.username.toLowerCase().includes(keyword))
      .sort((a, b) => ((a.role === 'admin') === (b.role === 'admin') ? 0 : a.role === 'admin' ? -1 : 1));
  }, [users, search]);

  const run = async (user, action, successText) => {
    setBusyId(user._id);
    try {
      await action();
      toast.success(successText);
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusyId('');
    }
  };

  const promote = (user) => {
    if (!window.confirm(`Make ${user.username} an admin?`)) return;
    run(user, () => promoteToAdmin(user._id), `${user.username} is now an admin.`);
  };

  if (!users) return error ? <ErrorState message={error} onRetry={load} /> : <Skeleton lines={6} />;

  return (
    <div className="form-stack">
      <div className="filter-bar">
        <FormField label="Search">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Username" />
        </FormField>
      </div>

      <DataTable
        caption="Accounts"
        rows={rows}
        pageSize={15}
        emptyTitle="No accounts yet"
        emptyMessage="People appear here after they sign in with Google or GitHub."
        columns={[
          { key: 'username', header: 'Username', render: (user) => <strong>{user.username}</strong> },
          { key: 'role', header: 'Role', render: (user) => ROLE_LABELS[user.role] || user.role },
          {
            key: 'status',
            header: 'Status',
            render: (user) => (
              <span className={`status-badge status-badge--${accountStatus(user)}`}>{accountStatus(user)}</span>
            )
          },
          {
            key: 'providers',
            header: 'Linked',
            render: (user) => (
              <LinkedAccounts
                user={user}
                disabled={Boolean(busyId)}
                onRemove={
                  user.role === 'admin'
                    ? (id, message) => run(user, () => removeAdminLink(user._id, id), message)
                    : null
                }
              />
            )
          },
          {
            key: 'actions',
            header: 'Recovery',
            align: 'right',
            render: (user) =>
              user.role === 'admin' ? (
                <Button size="sm" variant="secondary" disabled={Boolean(busyId)} onClick={() => setResetting(user)}>
                  Reset password
                </Button>
              ) : user.hasPassword ? (
                <Button
                  size="sm"
                  variant="ghost"
                  loading={busyId === user._id}
                  disabled={Boolean(busyId)}
                  onClick={() => promote(user)}
                >
                  Make admin
                </Button>
              ) : (
                <span className="muted">Password not set yet</span>
              )
          }
        ]}
      />

      <PasswordModal
        user={resetting}
        onClose={() => setResetting(null)}
        description="The admin is signed out everywhere and re-enabled if they were disabled. Share the password privately."
        onSave={async (password) => {
          await resetAdminPassword(resetting._id, password);
          toast.success(`Password reset for ${resetting.username}.`);
          await load();
        }}
      />
    </div>
  );
}
