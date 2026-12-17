import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  Landmark,
  Package,
  RefreshCw,
  Search,
  Sprout,
  Store
} from 'lucide-react';
import { formatCurrency } from '../adminConstants';

/**
 * Displays a searchable directory of registered vendor shops and farm estates for Admin review.
 */
export default function AdminDirectoryTab({
  analytics,
  loadingAnalytics,
  onRefresh,
  viewMode: controlledViewMode,
  onChangeViewMode
}) {
  const [internalViewMode, setInternalViewMode] = useState('both');
  const [searchQuery, setSearchQuery] = useState('');
  const [farmStatusFilter, setFarmStatusFilter] = useState('all'); // 'all' | 'published' | 'unlisted'

  const directoryView = controlledViewMode || internalViewMode;
  const setDirectoryView = (nextMode) => {
    if (onChangeViewMode) {
      onChangeViewMode(nextMode);
    } else {
      setInternalViewMode(nextMode);
    }
  };

  const overview = analytics?.overview || {
    totalShops: 0,
    totalFarms: 0,
    publishedFarms: 0,
    unpublishedFarms: 0,
    totalProducts: 0,
    totalBookings: 0,
    totalBookingGuests: 0,
    orderRevenue: 0,
    bookingRevenue: 0
  };

  const shopsList = analytics?.shopsList || [];
  const farmsList = analytics?.farmsList || [];

  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return shopsList;
    return shopsList.filter((shop) =>
      [shop.shopName, shop.location, shop.ownerName, shop.ownerEmail].some((val) =>
        String(val || '').toLowerCase().includes(q)
      )
    );
  }, [shopsList, searchQuery]);

  const filteredFarms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return farmsList.filter((farm) => {
      if (farmStatusFilter === 'published' && !farm.isPublished) return false;
      if (farmStatusFilter === 'unlisted' && farm.isPublished) return false;
      if (!q) return true;
      return [farm.farmName, farm.location, farm.vendorName, farm.vendorEmail].some((val) =>
        String(val || '').toLowerCase().includes(q)
      );
    });
  }, [farmsList, searchQuery, farmStatusFilter]);

  const shopsWithBankCount = useMemo(
    () => shopsList.filter((shop) => shop.hasBankDetails).length,
    [shopsList]
  );

  const totalShopOrders = useMemo(
    () => shopsList.reduce((acc, shop) => acc + Number(shop.orderCount || 0), 0),
    [shopsList]
  );

  const clearFilters = () => {
    setSearchQuery('');
    setFarmStatusFilter('all');
  };

  const hasActiveFilter = Boolean(searchQuery.trim()) || farmStatusFilter !== 'all';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-2xs font-black uppercase tracking-wider mb-2">
            <Store size={13} /> Marketplace Registry
          </div>
          <h2 className="text-xl font-black font-headings text-gray-900">
            Shops &amp; Farms Directory ({overview.totalShops} Shops · {overview.totalFarms} Farms)
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Inspect registered vendor shops, inventory counts, payout bank readiness, and farm tour estates.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loadingAnalytics}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loadingAnalytics ? 'animate-spin' : ''} />
          {loadingAnalytics ? 'Refreshing...' : 'Refresh Directory'}
        </button>
      </div>

      {/* Directory Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setDirectoryView('shops')}
          className={`text-left bg-white rounded-3xl p-5 shadow-sm border transition-all cursor-pointer ${
            directoryView === 'shops' ? 'border-emerald-400 ring-2 ring-emerald-100' : 'border-slate-100 hover:border-brand/40'
          }`}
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
          <p className="text-xs font-bold text-gray-600 mt-0.5">Registered Shops</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            {shopsWithBankCount} of {overview.totalShops} payout bank linked
          </p>
        </button>

        <button
          type="button"
          onClick={() => setDirectoryView('farms')}
          className={`text-left bg-white rounded-3xl p-5 shadow-sm border transition-all cursor-pointer ${
            directoryView === 'farms' ? 'border-lime-400 ring-2 ring-lime-100' : 'border-slate-100 hover:border-brand/40'
          }`}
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
          <p className="text-xs font-bold text-gray-600 mt-0.5">Registered Farms</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            {overview.publishedFarms} published · {overview.unpublishedFarms} unlisted
          </p>
        </button>

        <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <span className="p-2.5 rounded-2xl bg-sky-50 text-sky-600">
              <Package size={18} />
            </span>
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full">
              Catalog &amp; Orders
            </span>
          </div>
          <p className="text-2xl font-black text-gray-900">{overview.totalProducts}</p>
          <p className="text-xs font-bold text-gray-600 mt-0.5">Active Shop SKUs</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            {totalShopOrders} orders · {formatCurrency(overview.orderRevenue)} sales
          </p>
        </div>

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
          <p className="text-xs font-bold text-gray-600 mt-0.5">Total Farm Bookings</p>
          <p className="text-[11px] text-gray-400 mt-1.5">
            {formatCurrency(overview.bookingRevenue)} farm visit revenue
          </p>
        </div>
      </div>

      {/* Filter & Tables Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shops, farms, location, or owner..."
                aria-label="Search shops and farms directory"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-gray-700 focus:border-brand outline-none"
              />
            </div>

            {directoryView !== 'shops' && (
              <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
                {[
                  { id: 'all', label: 'All Status' },
                  { id: 'published', label: 'Published' },
                  { id: 'unlisted', label: 'Unlisted' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFarmStatusFilter(opt.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      farmStatusFilter === opt.id
                        ? 'bg-white text-emerald-700 shadow-sm'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-bold text-rose-600 hover:text-rose-700 px-2.5 py-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
              >
                Clear Filters
              </button>
            )}
          </div>

          <div className="flex bg-slate-100 p-1 rounded-xl gap-1 self-start lg:self-auto">
            {[
              { id: 'both', label: 'All' },
              { id: 'shops', label: `Shops (${overview.totalShops})` },
              { id: 'farms', label: `Farms (${overview.totalFarms})` }
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDirectoryView(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  directoryView === opt.id
                    ? 'bg-white text-brand shadow-sm'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {(directoryView === 'both' || directoryView === 'shops') && (
            <div className={directoryView === 'shops' ? 'xl:col-span-2' : ''}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black text-gray-800 flex items-center gap-2">
                  <Store size={16} className="text-emerald-600" /> Registered Shops ({filteredShops.length})
                </h3>
              </div>
              <div
                tabIndex={0}
                role="region"
                aria-label="Registered shops directory"
                className="border border-slate-100 rounded-2xl overflow-x-auto max-w-full"
              >
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                      <th className="py-3 px-4">Shop &amp; Location</th>
                      <th className="py-3 px-4">Owner</th>
                      <th className="py-3 px-4">Payout Setup</th>
                      <th className="py-3 px-4 text-right">SKUs / Orders</th>
                      <th className="py-3 px-4 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredShops.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-gray-400">
                          No matching shops found.
                        </td>
                      </tr>
                    ) : (
                      filteredShops.map((shop) => (
                        <tr key={shop.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-bold text-gray-900">{shop.shopName}</p>
                            <p className="text-[11px] text-gray-400">{shop.location}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-gray-700">{shop.ownerName}</p>
                            <p className="text-[11px] text-gray-400 truncate max-w-[170px]">{shop.ownerEmail || '—'}</p>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                shop.hasBankDetails
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              <Landmark size={10} />
                              {shop.hasBankDetails ? 'Bank Linked' : 'Pending'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <p className="font-bold text-gray-800">{shop.productCount} SKUs</p>
                            <p className="text-[11px] text-gray-400">{shop.orderCount || 0} orders</p>
                          </td>
                          <td className="py-3 px-4 text-right font-black text-emerald-700">
                            {formatCurrency(shop.revenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(directoryView === 'both' || directoryView === 'farms') && (
            <div className={directoryView === 'farms' ? 'xl:col-span-2' : ''}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black text-gray-800 flex items-center gap-2">
                  <Sprout size={16} className="text-lime-700" /> Registered Farms ({filteredFarms.length})
                </h3>
              </div>
              <div
                tabIndex={0}
                role="region"
                aria-label="Registered farms directory"
                className="border border-slate-100 rounded-2xl overflow-x-auto max-w-full"
              >
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                      <th className="py-3 px-4">Farm &amp; Location</th>
                      <th className="py-3 px-4">Host</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Entry Fee</th>
                      <th className="py-3 px-4 text-right">Bookings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredFarms.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-gray-400">
                          No matching farms found.
                        </td>
                      </tr>
                    ) : (
                      filteredFarms.map((farm) => (
                        <tr key={farm.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-bold text-gray-900">{farm.farmName}</p>
                            <p className="text-[11px] text-gray-400">{farm.location}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-gray-700">{farm.vendorName}</p>
                            <p className="text-[11px] text-gray-400 truncate max-w-[170px]">{farm.vendorEmail || '—'}</p>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                farm.isPublished
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-amber-100 text-amber-700'
                              }`}
                            >
                              {farm.isPublished ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                              {farm.isPublished ? 'Published' : 'Unlisted'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-gray-700">
                            {farm.costType === 'paid' && farm.costPerPerson > 0
                              ? formatCurrency(farm.costPerPerson)
                              : 'Free'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <p className="font-black text-gray-900">
                              {farm.bookingCount} ({farm.totalGuests || 0} guests)
                            </p>
                            <p className="text-[11px] text-emerald-700 font-semibold">
                              {formatCurrency(farm.bookingRevenue)}
                            </p>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
