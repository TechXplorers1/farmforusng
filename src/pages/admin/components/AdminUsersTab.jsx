import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Lock,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Store,
  UserCheck,
  Users,
  X
} from 'lucide-react';

const USERS_PER_PAGE = 10;

function getPageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push('ellipsis-left');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < totalPages - 1) pages.push('ellipsis-right');
  pages.push(totalPages);
  return pages;
}

const ROLE_OPTIONS = [
  { value: 'customer', label: 'Customer', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  { value: 'vendor', label: 'Vendor', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'delivery_person', label: 'Delivery Partner', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'admin', label: 'Admin', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' }
];

const ROLE_BADGE_MAP = Object.fromEntries(ROLE_OPTIONS.map((r) => [r.value, r]));

export default function AdminUsersTab({
  usersList = [],
  loadingUsers = false,
  handleRoleChange,
  rolesPermissionsData,
  loadingRolesPermissions = false,
  handleUpdateUserPermissions,
  handleSaveRolePermissions,
  savingPermissions = false
}) {
  const [subView, setSubView] = useState('users'); // 'users' | 'matrix'
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [editingUser, setEditingUser] = useState(null);
  const [userDraftPerms, setUserDraftPerms] = useState([]);
  const [matrixDraft, setMatrixDraft] = useState({});

  const permissionsCatalog = useMemo(
    () => rolesPermissionsData?.permissionsCatalog || [],
    [rolesPermissionsData]
  );
  const savedRolePermissions = useMemo(
    () => rolesPermissionsData?.rolePermissions || {},
    [rolesPermissionsData]
  );
  const defaultRolePermissions = useMemo(
    () => rolesPermissionsData?.defaults || savedRolePermissions,
    [rolesPermissionsData, savedRolePermissions]
  );
  const rolesMeta = rolesPermissionsData?.roles || {};

  useEffect(() => {
    setMatrixDraft(savedRolePermissions);
  }, [savedRolePermissions]);

  const roleCounts = useMemo(() => {
    const counts = { all: usersList.length, customer: 0, vendor: 0, delivery_person: 0, admin: 0 };
    for (const u of usersList) {
      const r = u.role || 'customer';
      counts[r] = (counts[r] || 0) + 1;
    }
    return counts;
  }, [usersList]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return usersList.filter((u) => {
      const role = u.role || 'customer';
      if (roleFilter !== 'all' && role !== roleFilter) return false;
      if (!q) return true;
      const uid = u.uid || u.id || '';
      return [u.displayName, u.email, uid, role].some((val) =>
        String(val || '').toLowerCase().includes(q)
      );
    });
  }, [usersList, searchQuery, roleFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PER_PAGE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * USERS_PER_PAGE;
  const paginatedUsers = useMemo(
    () => filteredUsers.slice(startIndex, startIndex + USERS_PER_PAGE),
    [filteredUsers, startIndex]
  );
  const visiblePageNumbers = useMemo(
    () => getPageNumbers(safePage, totalPages),
    [safePage, totalPages]
  );

  const groupedCatalog = useMemo(() => {
    const groups = {};
    for (const item of permissionsCatalog) {
      const cat = item.category || 'General';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    }
    return Object.entries(groups);
  }, [permissionsCatalog]);

  const permissionLabelMap = useMemo(
    () => Object.fromEntries(permissionsCatalog.map((p) => [p.key, p.label])),
    [permissionsCatalog]
  );

  const matrixHasChanges = useMemo(
    () => JSON.stringify(matrixDraft) !== JSON.stringify(savedRolePermissions),
    [matrixDraft, savedRolePermissions]
  );

  const openUserPermissionsModal = (userItem) => {
    const role = userItem.role || 'customer';
    const inherited = savedRolePermissions[role] || [];
    const current = Array.isArray(userItem.permissions) ? userItem.permissions : inherited;
    setEditingUser(userItem);
    setUserDraftPerms([...current]);
  };

  const toggleDraftUserPerm = (permKey) => {
    setUserDraftPerms((prev) =>
      prev.includes(permKey) ? prev.filter((k) => k !== permKey) : [...prev, permKey]
    );
  };

  const handleSaveUserModal = async () => {
    if (!editingUser || !handleUpdateUserPermissions) return;
    const uid = editingUser.uid || editingUser.id;
    await handleUpdateUserPermissions(uid, userDraftPerms);
    setEditingUser(null);
  };

  const handleResetUserToDefault = async () => {
    if (!editingUser || !handleUpdateUserPermissions) return;
    const uid = editingUser.uid || editingUser.id;
    await handleUpdateUserPermissions(uid, null);
    setEditingUser(null);
  };

  const toggleMatrixPermission = (roleKey, permKey) => {
    // Protect admin access to user/RBAC management so admins cannot lock themselves out
    if (roleKey === 'admin' && (permKey === 'admin:users' || permKey === 'admin:analytics')) {
      return;
    }
    setMatrixDraft((prev) => {
      const current = prev[roleKey] || [];
      const nextList = current.includes(permKey)
        ? current.filter((p) => p !== permKey)
        : [...current, permKey];
      return { ...prev, [roleKey]: nextList };
    });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & View Switcher */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-black font-headings text-gray-900 flex items-center gap-2">
              <ShieldCheck size={20} className="text-brand" /> Users, Roles & Permissions
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Assign user roles, configure default role permissions, and override access per user.
            </p>
          </div>

          <div className="flex bg-slate-100 p-1 rounded-2xl gap-1 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setSubView('users')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                subView === 'users'
                  ? 'bg-white text-brand shadow-sm'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <Users size={14} /> Users Directory ({usersList.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('matrix')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                subView === 'matrix'
                  ? 'bg-white text-brand shadow-sm'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <KeyRound size={14} /> Roles & Permissions Matrix
            </button>
          </div>
        </div>

        {/* Role Quick Filter Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-5">
          {[
            { id: 'all', label: 'All Accounts' },
            ...ROLE_OPTIONS.map((r) => ({ id: r.value, label: r.label }))
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setRoleFilter(item.id);
                setSubView('users');
              }}
              className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                roleFilter === item.id && subView === 'users'
                  ? 'bg-brand/5 border-brand/40 shadow-xs'
                  : 'bg-slate-50/70 border-slate-100 hover:border-slate-200'
              }`}
            >
              <p className="text-[11px] font-bold text-gray-500">{item.label}</p>
              <p className="text-lg font-black text-gray-900 mt-0.5">{roleCounts[item.id] || 0}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Sub-view 1: Users & Individual Access */}
      {subView === 'users' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="text-base font-black font-headings text-gray-900">
                Registered Accounts ({filteredUsers.length})
              </h3>
              <p className="text-xs text-gray-400">
                Change any user&apos;s role or customize individual feature permissions.
              </p>
            </div>

            <div className="relative">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, email, or UID..."
                className="pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-gray-700 focus:border-brand outline-none w-full sm:w-64"
              />
            </div>
          </div>

          {loadingUsers ? (
            <div className="py-12 flex justify-center">
              <div className="w-8 h-8 border-3 border-brand/30 border-t-brand rounded-full animate-spin" />
            </div>
          ) : (
            <div tabIndex={0} role="region" aria-label="Users and role management table" className="overflow-x-auto max-w-full">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                    <th className="pb-3 px-4">User Details</th>
                    <th className="pb-3 px-4">Assigned Role</th>
                    <th className="pb-3 px-4">Effective Permissions</th>
                    <th className="pb-3 px-4 text-right">Role & Access Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {paginatedUsers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-gray-400">
                        No users match your filter criteria.
                      </td>
                    </tr>
                  ) : (
                    paginatedUsers.map((userItem) => {
                      const uid = userItem.uid || userItem.id;
                      const role = userItem.role || 'customer';
                      const roleBadge = ROLE_BADGE_MAP[role] || ROLE_BADGE_MAP.customer;
                      const isCustom = Array.isArray(userItem.permissions);
                      const effectivePerms = isCustom
                        ? userItem.permissions
                        : savedRolePermissions[role] || [];
                      const shopsCount = Array.isArray(userItem.shops) ? userItem.shops.length : 0;

                      return (
                        <tr key={uid} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3.5 px-4">
                            <p className="font-bold text-gray-900 text-sm">
                              {userItem.displayName || 'Unnamed User'}
                            </p>
                            <p className="text-gray-400 text-[11px]">{userItem.email}</p>
                            {shopsCount > 0 && (
                              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                <Store size={10} /> {shopsCount} {shopsCount === 1 ? 'Shop' : 'Shops'}
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${roleBadge.badge}`}
                            >
                              {roleBadge.label}
                            </span>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                                    isCustom
                                      ? 'bg-indigo-100 text-indigo-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {isCustom ? 'Custom Override' : 'Role Default'}
                                </span>
                                <span className="text-[11px] font-bold text-gray-500">
                                  {effectivePerms.length} enabled
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1 max-w-xs">
                                {effectivePerms.slice(0, 3).map((permKey) => (
                                  <span
                                    key={permKey}
                                    className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[10px] font-semibold text-gray-600"
                                  >
                                    {permissionLabelMap[permKey] || permKey}
                                  </span>
                                ))}
                                {effectivePerms.length > 3 && (
                                  <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-gray-500">
                                    +{effectivePerms.length - 3} more
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              <select
                                value={role}
                                onChange={(e) => handleRoleChange(uid, e.target.value)}
                                className="bg-white border border-slate-200 text-gray-700 font-bold px-3 py-1.5 rounded-xl text-xs focus:border-brand outline-none cursor-pointer"
                              >
                                {ROLE_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={() => openUserPermissionsModal(userItem)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <KeyRound size={13} /> Permissions
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>

              {/* Pagination Footer (10 users per page) */}
              {filteredUsers.length > 0 && (
                <div className="pt-5 mt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-gray-500">
                    Showing <span className="font-black text-gray-900">{startIndex + 1}</span>
                    –
                    <span className="font-black text-gray-900">
                      {Math.min(startIndex + USERS_PER_PAGE, filteredUsers.length)}
                    </span>{' '}
                    of <span className="font-black text-gray-900">{filteredUsers.length}</span> users
                  </p>

                  <nav aria-label="Users pagination" className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={safePage === 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-gray-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <ChevronLeft size={14} aria-hidden="true" /> Prev
                    </button>

                    {visiblePageNumbers.map((pageToken) =>
                      typeof pageToken === 'string' ? (
                        <span
                          key={pageToken}
                          className="px-2 text-xs font-bold text-gray-400 select-none"
                          aria-hidden="true"
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          key={pageToken}
                          type="button"
                          aria-label={`Page ${pageToken}`}
                          aria-current={pageToken === safePage ? 'page' : undefined}
                          onClick={() => setCurrentPage(pageToken)}
                          className={`min-w-[36px] min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            pageToken === safePage
                              ? 'bg-brand text-white shadow-xs'
                              : 'border border-slate-200 text-gray-600 hover:bg-slate-50'
                          }`}
                        >
                          {pageToken}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={safePage === totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      aria-label="Next page"
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-gray-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      Next <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </nav>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sub-view 2: Role-Based Permissions Matrix */}
      {subView === 'matrix' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-black font-headings text-gray-900 flex items-center gap-2">
                <Shield size={17} className="text-brand" /> Role-Permission Matrix
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Configure default capabilities inherited by every account unless a user has a custom override.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMatrixDraft(defaultRolePermissions)}
                disabled={savingPermissions}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-gray-600 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw size={13} /> Restore Defaults
              </button>
              <button
                type="button"
                onClick={() => handleSaveRolePermissions?.(matrixDraft)}
                disabled={savingPermissions || !matrixHasChanges}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand-hover transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save size={14} />
                {savingPermissions
                  ? 'Saving Matrix...'
                  : matrixHasChanges
                  ? 'Save Role Permissions'
                  : 'All Saved'}
              </button>
            </div>
          </div>

          {loadingRolesPermissions ? (
            <div className="py-12 flex justify-center">
              <div className="w-8 h-8 border-3 border-brand/30 border-t-brand rounded-full animate-spin" />
            </div>
          ) : (
            <div tabIndex={0} role="region" aria-label="Role permissions capability matrix" className="overflow-x-auto max-w-full border border-slate-100 rounded-2xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-black text-gray-600">
                    <th className="py-3.5 px-4 min-w-[260px]">Permission Capability</th>
                    {ROLE_OPTIONS.map((roleOpt) => (
                      <th key={roleOpt.value} className="py-3.5 px-4 text-center min-w-[125px]">
                        <div className="flex flex-col items-center gap-1">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] border ${roleOpt.badge}`}>
                            {rolesMeta[roleOpt.value]?.label || roleOpt.label}
                          </span>
                          <span className="text-[10px] font-semibold text-gray-400">
                            {(matrixDraft[roleOpt.value] || []).length} / {permissionsCatalog.length}
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {groupedCatalog.map(([category, items]) => (
                    <React.Fragment key={category}>
                      <tr className="bg-slate-50/60">
                        <td
                          colSpan={1 + ROLE_OPTIONS.length}
                          className="py-2 px-4 text-[10px] font-black uppercase tracking-wider text-gray-400"
                        >
                          {category}
                        </td>
                      </tr>
                      {items.map((perm) => (
                        <tr key={perm.key} className="hover:bg-slate-50/40 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-bold text-gray-800">{perm.label}</p>
                            <p className="text-[11px] text-gray-400">{perm.description}</p>
                          </td>
                          {ROLE_OPTIONS.map((roleOpt) => {
                            const checked = (matrixDraft[roleOpt.value] || []).includes(perm.key);
                            const isProtected =
                              roleOpt.value === 'admin' &&
                              (perm.key === 'admin:users' || perm.key === 'admin:analytics');

                            return (
                              <td key={`${perm.key}-${roleOpt.value}`} className="py-3 px-4 text-center">
                                <button
                                  type="button"
                                  disabled={isProtected}
                                  onClick={() => toggleMatrixPermission(roleOpt.value, perm.key)}
                                  title={
                                    isProtected
                                      ? 'Locked for Admin safety'
                                      : `Toggle ${perm.label} for ${roleOpt.label}`
                                  }
                                  className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-all ${
                                    checked
                                      ? isProtected
                                        ? 'bg-indigo-100 text-indigo-700 cursor-not-allowed'
                                        : 'bg-emerald-500 text-white hover:bg-emerald-600 cursor-pointer shadow-xs'
                                      : 'bg-slate-100 text-slate-400 hover:bg-slate-200 cursor-pointer'
                                  }`}
                                >
                                  {isProtected ? <Lock size={13} /> : checked ? <Check size={14} /> : null}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>

              {/* Pagination Footer (10 users per page) */}
              {filteredUsers.length > 0 && (
                <div className="pt-5 mt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-gray-500">
                    Showing <span className="font-black text-gray-900">{startIndex + 1}</span>
                    –
                    <span className="font-black text-gray-900">
                      {Math.min(startIndex + USERS_PER_PAGE, filteredUsers.length)}
                    </span>{' '}
                    of <span className="font-black text-gray-900">{filteredUsers.length}</span> users
                  </p>

                  <nav aria-label="Users pagination" className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={safePage === 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-gray-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <ChevronLeft size={14} aria-hidden="true" /> Prev
                    </button>

                    {visiblePageNumbers.map((pageToken) =>
                      typeof pageToken === 'string' ? (
                        <span
                          key={pageToken}
                          className="px-2 text-xs font-bold text-gray-400 select-none"
                          aria-hidden="true"
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          key={pageToken}
                          type="button"
                          aria-label={`Page ${pageToken}`}
                          aria-current={pageToken === safePage ? 'page' : undefined}
                          onClick={() => setCurrentPage(pageToken)}
                          className={`min-w-[36px] min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            pageToken === safePage
                              ? 'bg-brand text-white shadow-xs'
                              : 'border border-slate-200 text-gray-600 hover:bg-slate-50'
                          }`}
                        >
                          {pageToken}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={safePage === totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      aria-label="Next page"
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-gray-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      Next <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </nav>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* User Custom Permissions Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl border border-slate-100 overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-black uppercase mb-1.5">
                  <UserCheck size={11} /> Individual Access Override
                </div>
                <h3 className="text-lg font-black font-headings text-gray-900">
                  {editingUser.displayName || editingUser.email}
                </h3>
                <p className="text-xs text-gray-500">
                  {editingUser.email} · Role:{' '}
                  <strong className="text-gray-800">
                    {ROLE_BADGE_MAP[editingUser.role || 'customer']?.label || editingUser.role}
                  </strong>
                  {' · '}
                  {Array.isArray(editingUser.permissions)
                    ? 'Currently using custom permissions'
                    : 'Currently inheriting role defaults'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {groupedCatalog.map(([category, items]) => (
                <div key={category} className="space-y-2.5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                    {category}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {items.map((perm) => {
                      const active = userDraftPerms.includes(perm.key);
                      return (
                        <button
                          key={perm.key}
                          type="button"
                          onClick={() => toggleDraftUserPerm(perm.key)}
                          className={`text-left p-3 rounded-2xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                            active
                              ? 'bg-emerald-50/70 border-emerald-300'
                              : 'bg-slate-50/60 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              active ? 'bg-emerald-500 text-white' : 'bg-white border border-slate-300'
                            }`}
                          >
                            {active && <Check size={12} />}
                          </span>
                          <div>
                            <p className="text-xs font-bold text-gray-900">{perm.label}</p>
                            <p className="text-[11px] text-gray-500 leading-snug mt-0.5">
                              {perm.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-5 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <button
                type="button"
                disabled={savingPermissions}
                onClick={handleResetUserToDefault}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-gray-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw size={13} /> Reset to Role Default
              </button>

              <div className="flex items-center gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingPermissions}
                  onClick={handleSaveUserModal}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand-hover transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save size={14} /> {savingPermissions ? 'Saving...' : 'Save Custom Access'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
