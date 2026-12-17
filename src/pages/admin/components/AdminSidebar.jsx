import React, { useEffect } from 'react';
import {
  BarChart3,
  DollarSign,
  Layout,
  LogOut,
  Menu,
  Store,
  Tag,
  Users
} from 'lucide-react';

export const ADMIN_NAV_ITEMS = [
  { id: 'analytics', label: 'Analytics Board', icon: BarChart3 },
  { id: 'users', label: 'Users, Roles & Permissions', icon: Users },
  { id: 'directory', label: 'Shops & Farms Directory', icon: Store },
  { id: 'categories', label: 'Category Management', icon: Tag },
  { id: 'payouts', label: 'Commission & Payouts', icon: DollarSign },
  { id: 'home', label: 'Home Content Editor', icon: Layout }
];

export default function AdminSidebar({
  isOpen,
  isDesktop,
  activeTab,
  onSelectTab,
  onToggle,
  onClose,
  onLogout,
  userProfile,
  hamburgerRef
}) {
  const isMobileOverlayOpen = !isDesktop && isOpen;

  // Mark outside page workspace inert only while acting as a modal overlay drawer on mobile
  useEffect(() => {
    const mainContentEl = document.getElementById('admin-main-content');
    if (mainContentEl) {
      mainContentEl.inert = isMobileOverlayOpen;
    }

    return () => {
      if (mainContentEl) {
        mainContentEl.inert = false;
      }
    };
  }, [isMobileOverlayOpen]);

  // Dismiss mobile overlay drawer on Escape and keep focus on the sidebar hamburger
  useEffect(() => {
    if (!isMobileOverlayOpen) return;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        hamburgerRef?.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOverlayOpen, onClose, hamburgerRef]);

  const asideClasses = isMobileOverlayOpen
    ? 'fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-white shadow-2xl border-r border-slate-100 p-4 flex flex-col transition-all duration-300 motion-reduce:transition-none'
    : `sticky top-20 lg:top-24 self-start shrink-0 transition-all duration-300 motion-reduce:transition-none flex flex-col bg-white/95 backdrop-blur-md rounded-3xl border border-slate-200/80 shadow-xl shadow-slate-200/40 max-h-[calc(100vh-6rem)] lg:max-h-[calc(100vh-7.5rem)] ${
        isOpen ? 'w-72 p-4' : 'w-[68px] sm:w-[76px] p-3 items-center'
      }`;

  return (
    <>
      {isMobileOverlayOpen && (
        <>
          <div className="w-[68px] sm:w-[76px] shrink-0" aria-hidden="true" />
          <div
            aria-hidden="true"
            onClick={() => {
              onClose();
              hamburgerRef?.current?.focus({ preventScroll: true });
            }}
            className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-xs transition-opacity"
          />
        </>
      )}

      <aside
        id="admin-sidebar-nav"
        role={isMobileOverlayOpen ? 'dialog' : undefined}
        aria-modal={isMobileOverlayOpen ? 'true' : undefined}
        aria-label="Admin sidebar"
        className={asideClasses}
      >
        {/* Top Row: Hamburger Toggle Inside the Side Panel */}
        <div
          className={`flex items-center pb-3.5 mb-3.5 border-b border-slate-100 w-full ${
            isOpen ? 'justify-start gap-3' : 'justify-center'
          }`}
        >
          <button
            ref={hamburgerRef}
            type="button"
            onClick={onToggle}
            aria-label={isOpen ? 'Close navigation sidebar' : 'Open navigation sidebar'}
            aria-expanded={isOpen}
            aria-controls="admin-sidebar-nav"
            className="w-11 h-11 rounded-2xl bg-slate-50 hover:bg-brand/10 border border-slate-200/80 text-slate-700 hover:text-brand flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <Menu size={20} aria-hidden="true" />
          </button>

          {isOpen && (
            <div className="min-w-0">
              <p className="text-sm font-black text-slate-900 truncate">Admin Controls</p>
              <p className="text-[11px] font-semibold text-slate-400 truncate">
                {userProfile?.displayName || 'Administrator'}
              </p>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Admin sections" className="flex-1 overflow-y-auto space-y-1.5 w-full">
          {ADMIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={isOpen ? undefined : item.label}
                title={isOpen ? undefined : item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`min-h-[44px] flex items-center rounded-2xl text-xs font-bold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                  isOpen
                    ? 'w-full justify-start gap-3 px-4 py-3 text-left'
                    : 'w-11 h-11 mx-auto justify-center p-0'
                } ${
                  isActive
                    ? 'bg-brand text-white shadow-md shadow-brand/20'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon
                  size={18}
                  aria-hidden="true"
                  className={isActive ? 'text-white shrink-0' : 'text-slate-400 shrink-0'}
                />
                {isOpen && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Account & Logout Footer */}
        <div className="pt-3.5 mt-3.5 border-t border-slate-100 space-y-3 w-full">
          {isOpen && userProfile?.email && (
            <div className="px-3 py-2 rounded-2xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Signed In As
              </p>
              <p className="text-xs font-bold text-slate-700 truncate mt-0.5">
                {userProfile.email}
              </p>
            </div>
          )}

          <button
            type="button"
            aria-label={isOpen ? undefined : 'Logout'}
            title={isOpen ? undefined : 'Logout'}
            onClick={onLogout}
            className={`min-h-[44px] flex items-center rounded-2xl text-xs font-bold text-rose-600 bg-rose-50/80 hover:bg-rose-100 border border-rose-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 ${
              isOpen
                ? 'w-full justify-start gap-3 px-4 py-3'
                : 'w-11 h-11 mx-auto justify-center p-0'
            }`}
          >
            <LogOut size={18} aria-hidden="true" className="shrink-0" />
            {isOpen && <span>Logout</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
