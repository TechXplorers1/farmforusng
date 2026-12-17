import React from 'react';
import {
  Activity,
  BarChart3,
  CalendarCheck,
  DollarSign,
  Package,
  RefreshCw,
  ShoppingBag,
  Sprout,
  Store,
  TrendingUp,
  Users
} from 'lucide-react';
import { formatCurrency } from '../adminConstants';

const formatShortDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-NG', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
};

const ROLE_BAR_STYLES = {
  customer: { label: 'Customers', color: 'bg-sky-500', badge: 'bg-sky-50 text-sky-700' },
  vendor: { label: 'Vendors', color: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700' },
  delivery_person: { label: 'Delivery Partners', color: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700' },
  admin: { label: 'Admins', color: 'bg-indigo-600', badge: 'bg-indigo-50 text-indigo-700' }
};

const STATUS_BADGE_MAP = {
  delivered: 'bg-emerald-100 text-emerald-700',
  confirmed: 'bg-blue-100 text-blue-700',
  preparing: 'bg-amber-100 text-amber-700',
  out_for_delivery: 'bg-purple-100 text-purple-700',
  pending: 'bg-slate-100 text-slate-600',
  cancelled: 'bg-rose-100 text-rose-700'
};

export default function AdminAnalyticsTab({
  analytics,
  loadingAnalytics,
  onRefresh,
  onNavigateTab
}) {
  const overview = analytics?.overview || {
    totalUsers: 0,
    customPermissionsCount: 0,
    totalShops: 0,
    totalFarms: 0,
    publishedFarms: 0,
    unpublishedFarms: 0,
    totalProducts: 0,
    lowStockProducts: 0,
    outOfStockProducts: 0,
    totalCategories: 0,
    totalOrders: 0,
    deliveredOrders: 0,
    averageOrderValue: 0,
    totalBookings: 0,
    confirmedBookings: 0,
    totalBookingGuests: 0,
    orderRevenue: 0,
    bookingRevenue: 0,
    subscriptionRevenue: 0,
    totalGrossRevenue: 0,
    commissionRate: 10,
    totalCommission: 0,
    disbursedPayouts: 0,
    pendingPayouts: 0,
    activeSubscriptions: 0
  };

  const roleCounts = analytics?.roleCounts || {};
  const orderStatusBreakdown = analytics?.orderStatusBreakdown || [];
  const paymentMethodBreakdown = analytics?.paymentMethodBreakdown || [];
  const categoryBreakdown = analytics?.categoryBreakdown || [];
  const recentOrders = analytics?.recentOrders || [];
  const recentBookings = analytics?.recentBookings || [];

  const revenueDenominator = Math.max(
    overview.orderRevenue + overview.bookingRevenue + overview.subscriptionRevenue,
    1
  );
  const orderSharePct = Math.round((overview.orderRevenue / revenueDenominator) * 100);
  const bookingSharePct = Math.round((overview.bookingRevenue / revenueDenominator) * 100);
  const subSharePct = Math.max(0, 100 - orderSharePct - bookingSharePct);
  const maxCategoryCount = Math.max(...categoryBreakdown.map((c) => c.count), 1);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-2xs font-black uppercase tracking-wider mb-2">
            <Activity size={13} /> Live Platform Telemetry
          </div>
          <h2 className="text-xl font-black font-headings text-gray-900">
            Analytics & Ecosystem Board
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Track registered users, active storefronts, farm listings, catalog inventory, orders, and revenue.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loadingAnalytics}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loadingAnalytics ? 'animate-spin' : ''} />
          {loadingAnalytics ? 'Refreshing...' : 'Refresh Board'}
        </button>
      </div>

      {/* Primary KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Users */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('users')}
          className="text-left bg-white rounded-3xl p-5 shadow-sm border border-slate-100 hover:border-brand/40 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600">
              <Users size={18} />
            </span>
            <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-full">
              Accounts
            </span>
          </div>
          <p className="text-2xl font-black text-gray-900">{overview.totalUsers}</p>
          <p className="text-xs font-bold text-gray-600 mt-0.5">Total Users</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            {roleCounts.vendor || 0} vendors · {roleCounts.delivery_person || 0} couriers
          </p>
        </button>

        {/* Number of Shops */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('directory', 'shops')}
          className="text-left bg-white rounded-3xl p-5 shadow-sm border border-slate-100 hover:border-brand/40 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600">
              <Store size={18} />
            </span>
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
              Storefronts
            </span>
          </div>
          <p className="text-2xl font-black text-gray-900">{overview.totalShops}</p>
          <p className="text-xs font-bold text-gray-600 mt-0.5">Number of Shops</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            {overview.totalProducts} products in {overview.totalCategories} categories
          </p>
        </button>

        {/* Number of Farms */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('directory', 'farms')}
          className="text-left bg-white rounded-3xl p-5 shadow-sm border border-slate-100 hover:border-brand/40 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="p-2.5 rounded-2xl bg-lime-50 text-lime-700">
              <Sprout size={18} />
            </span>
            <span className="text-[10px] font-black uppercase tracking-wider text-lime-700 bg-lime-50 px-2.5 py-0.5 rounded-full">
              {overview.publishedFarms} Live
            </span>
          </div>
          <p className="text-2xl font-black text-gray-900">{overview.totalFarms}</p>
          <p className="text-xs font-bold text-gray-600 mt-0.5">Number of Farms</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            {overview.activeSubscriptions} active plans · {overview.unpublishedFarms} unlisted
          </p>
        </button>

        {/* Marketplace Orders */}
        <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <span className="p-2.5 rounded-2xl bg-sky-50 text-sky-600">
              <ShoppingBag size={18} />
            </span>
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full">
              {overview.deliveredOrders} Done
            </span>
          </div>
          <p className="text-2xl font-black text-gray-900">{overview.totalOrders}</p>
          <p className="text-xs font-bold text-gray-600 mt-0.5">Marketplace Orders</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            Avg {formatCurrency(overview.averageOrderValue)} / order
          </p>
        </div>

        {/* Farm Bookings */}
        <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <span className="p-2.5 rounded-2xl bg-amber-50 text-amber-600">
              <CalendarCheck size={18} />
            </span>
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
              {overview.totalBookingGuests} Guests
            </span>
          </div>
          <p className="text-2xl font-black text-gray-900">{overview.totalBookings}</p>
          <p className="text-xs font-bold text-gray-600 mt-0.5">Farm Bookings</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            {overview.confirmedBookings} confirmed visits
          </p>
        </div>

        {/* Gross Revenue */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('payouts')}
          className="text-left bg-slate-900 text-white rounded-3xl p-5 shadow-sm border border-slate-800 hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="p-2.5 rounded-2xl bg-white/10 text-emerald-400">
              <DollarSign size={18} />
            </span>
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 bg-white/10 px-2.5 py-0.5 rounded-full">
              {overview.commissionRate}% Fee
            </span>
          </div>
          <p className="text-xl font-black truncate">{formatCurrency(overview.totalGrossRevenue)}</p>
          <p className="text-xs font-bold text-slate-300 mt-0.5">Gross Platform Volume</p>
          <p className="text-[11px] text-emerald-400 mt-1.5">
            Commission: {formatCurrency(overview.totalCommission)}
          </p>
        </button>
      </div>

      {/* Visual Breakdown Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Revenue Streams & Payout Health */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black font-headings text-gray-900 flex items-center gap-2">
                <TrendingUp size={18} className="text-brand" /> Revenue Mix & Settlements
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Orders, farm visit reservations, and vendor farm plans
              </p>
            </div>
            <span className="text-xs font-black text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
              {formatCurrency(overview.totalGrossRevenue)}
            </span>
          </div>

          {/* Stacked Bar */}
          <div className="w-full h-4 rounded-full bg-slate-100 overflow-hidden flex">
            {orderSharePct > 0 && (
              <div
                style={{ width: `${orderSharePct}%` }}
                className="bg-emerald-500 h-full transition-all duration-500"
                title={`Marketplace Orders (${orderSharePct}%)`}
              />
            )}
            {bookingSharePct > 0 && (
              <div
                style={{ width: `${bookingSharePct}%` }}
                className="bg-amber-400 h-full transition-all duration-500"
                title={`Farm Bookings (${bookingSharePct}%)`}
              />
            )}
            {subSharePct > 0 && (
              <div
                style={{ width: `${subSharePct}%` }}
                className="bg-indigo-500 h-full transition-all duration-500"
                title={`Farm Subscriptions (${subSharePct}%)`}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-600">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Orders ({orderSharePct}%)
              </div>
              <p className="text-sm font-black text-gray-900 mt-1">
                {formatCurrency(overview.orderRevenue)}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-600">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                Bookings ({bookingSharePct}%)
              </div>
              <p className="text-sm font-black text-gray-900 mt-1">
                {formatCurrency(overview.bookingRevenue)}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-600">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                Farm Plans ({subSharePct}%)
              </div>
              <p className="text-sm font-black text-gray-900 mt-1">
                {formatCurrency(overview.subscriptionRevenue)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-500 font-semibold">Disbursed Payouts</span>
              <span className="font-black text-emerald-600">{formatCurrency(overview.disbursedPayouts)}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-500 font-semibold">Pending Payouts</span>
              <span className="font-black text-amber-600">{formatCurrency(overview.pendingPayouts)}</span>
            </div>
          </div>
        </div>

        {/* User Roles & RBAC Breakdown */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black font-headings text-gray-900 flex items-center gap-2">
                <Users size={18} className="text-brand" /> Users by Role & Access
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Distribution across platform roles and custom RBAC overrides
              </p>
            </div>
            <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full">
              {overview.customPermissionsCount} Custom RBAC
            </span>
          </div>

          <div className="space-y-3.5">
            {Object.entries(ROLE_BAR_STYLES).map(([roleKey, meta]) => {
              const count = roleCounts[roleKey] || 0;
              const pct = overview.totalUsers > 0 ? Math.round((count / overview.totalUsers) * 100) : 0;
              return (
                <div key={roleKey} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-gray-700">{meta.label}</span>
                    <span className="font-bold text-gray-500">
                      {count} users ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-500 ${meta.color}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Order Status & Payment Channels */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black font-headings text-gray-900 flex items-center gap-2">
                <BarChart3 size={18} className="text-brand" /> Orders & Payment Split
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Current order fulfillment pipeline and checkout preferences
              </p>
            </div>
            <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full">
              {overview.totalOrders} Orders
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                Fulfillment Stages
              </p>
              {orderStatusBreakdown.length === 0 ? (
                <p className="text-xs text-gray-400">No orders recorded yet.</p>
              ) : (
                orderStatusBreakdown.map((item) => (
                  <div
                    key={item.status}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                        STATUS_BADGE_MAP[item.status] || 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.status.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs font-black text-gray-800">{item.count}</span>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                Payment Methods
              </p>
              {paymentMethodBreakdown.length === 0 ? (
                <p className="text-xs text-gray-400">No payment data yet.</p>
              ) : (
                paymentMethodBreakdown.map((pm) => (
                  <div
                    key={pm.method}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <span className="text-xs font-bold text-gray-700 truncate pr-2">{pm.method}</span>
                    <span className="text-xs font-black text-emerald-700 shrink-0">{pm.count}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {(overview.lowStockProducts > 0 || overview.outOfStockProducts > 0) && (
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
              <span className="font-bold text-gray-500">Inventory Alerts:</span>
              {overview.lowStockProducts > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-bold">
                  {overview.lowStockProducts} Low Stock (&le;10)
                </span>
              )}
              {overview.outOfStockProducts > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-bold">
                  {overview.outOfStockProducts} Out of Stock
                </span>
              )}
            </div>
          )}
        </div>

        {/* Category Catalog Distribution */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black font-headings text-gray-900 flex items-center gap-2">
                <Package size={18} className="text-brand" /> Catalog by Category
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Active SKUs grouped across marketplace categories
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('categories')}
              className="text-xs font-bold text-brand hover:underline cursor-pointer"
            >
              Manage Categories
            </button>
          </div>

          {categoryBreakdown.length === 0 ? (
            <p className="text-xs text-gray-400 py-8 text-center">No catalog products available yet.</p>
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {categoryBreakdown.map((cat) => {
                const widthPct = Math.max(8, Math.round((cat.count / maxCategoryCount) * 100));
                return (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-gray-700 truncate pr-2">{cat.name}</span>
                      <span className="font-black text-gray-900 shrink-0">{cat.count} SKUs</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className="h-full rounded-full bg-brand transition-all duration-500"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders & Recent Farm Bookings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-100">
          <h3 className="text-base font-black font-headings text-gray-900 mb-4 flex items-center gap-2">
            <ShoppingBag size={17} className="text-brand" /> Recent Marketplace Orders
          </h3>
          {recentOrders.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">No recent orders recorded.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentOrders.map((order) => (
                <div key={order.orderId} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-gray-900 truncate">{order.customerName}</p>
                    <p className="text-[11px] text-gray-400 truncate">
                      {order.orderId} · {order.paymentMethod} · {formatShortDate(order.timestamp)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-black text-gray-900">{formatCurrency(order.total)}</p>
                    <span
                      className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                        STATUS_BADGE_MAP[String(order.status).toLowerCase()] || 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {String(order.status || 'pending').replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-100">
          <h3 className="text-base font-black font-headings text-gray-900 mb-4 flex items-center gap-2">
            <CalendarCheck size={17} className="text-brand" /> Recent Farm Visit Bookings
          </h3>
          {recentBookings.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">No farm bookings recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentBookings.map((booking) => (
                <div key={booking.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-gray-900 truncate">{booking.farmName}</p>
                    <p className="text-[11px] text-gray-400 truncate">
                      {booking.visitorName} · {booking.guests} guests · Visit {booking.visitDate || 'TBD'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-black text-gray-900">
                      {booking.totalPrice > 0 ? formatCurrency(booking.totalPrice) : 'Free Entry'}
                    </p>
                    <span
                      className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                        STATUS_BADGE_MAP[String(booking.status).toLowerCase()] || 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {booking.status || 'confirmed'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
