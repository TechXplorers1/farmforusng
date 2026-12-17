export const PERMISSION_CATALOG = [
  {
    key: 'marketplace:browse',
    label: 'Browse Marketplace',
    category: 'Marketplace',
    description: 'Browse catalog items, storefronts, and farm listings'
  },
  {
    key: 'orders:place',
    label: 'Place Orders',
    category: 'Marketplace',
    description: 'Add items to cart and complete order checkout'
  },
  {
    key: 'farms:book',
    label: 'Book Farm Visits',
    category: 'Marketplace',
    description: 'Reserve farm visits and submit visitor reviews'
  },
  {
    key: 'shop:manage',
    label: 'Manage Shops',
    category: 'Vendor Operations',
    description: 'Create and update storefronts, locations, and bank details'
  },
  {
    key: 'catalog:manage',
    label: 'Manage Products',
    category: 'Vendor Operations',
    description: 'Add, edit, price, and control catalog stock quantities'
  },
  {
    key: 'farms:manage',
    label: 'Manage Farms',
    category: 'Vendor Operations',
    description: 'Register farm listings, visit pricing, and listing plans'
  },
  {
    key: 'payouts:view',
    label: 'View Vendor Payouts',
    category: 'Vendor Operations',
    description: 'Monitor shop revenue, deductions, and settlement history'
  },
  {
    key: 'delivery:fulfill',
    label: 'Fulfill Deliveries',
    category: 'Logistics',
    description: 'Accept dispatches, share live GPS, and mark orders delivered'
  },
  {
    key: 'admin:analytics',
    label: 'View Analytics Board',
    category: 'Administration',
    description: 'Access platform KPIs, revenue, shops, and farms board'
  },
  {
    key: 'admin:users',
    label: 'Manage Users & RBAC',
    category: 'Administration',
    description: 'Assign user roles and customize role or user permissions'
  },
  {
    key: 'admin:categories',
    label: 'Manage Categories',
    category: 'Administration',
    description: 'Create, update, and remove product categories'
  },
  {
    key: 'admin:content',
    label: 'Edit Home Content',
    category: 'Administration',
    description: 'Update storefront homepage sections, banners, and copy'
  },
  {
    key: 'admin:payouts',
    label: 'Manage Commissions & Payouts',
    category: 'Administration',
    description: 'Adjust platform commission rate and disburse vendor payouts'
  }
];

export const ROLE_METADATA = {
  customer: {
    label: 'Customer',
    description: 'Browse marketplace, place orders, and book farm visits'
  },
  vendor: {
    label: 'Vendor',
    description: 'Operate storefronts, manage catalog products, farms, and payouts'
  },
  delivery_person: {
    label: 'Delivery Partner',
    description: 'Fulfill customer orders and update live delivery tracking'
  },
  admin: {
    label: 'Admin',
    description: 'Full administrative access to analytics, RBAC, catalog, and payouts'
  }
};

export const VALID_ROLES = Object.keys(ROLE_METADATA);
export const VALID_PERMISSION_KEYS = new Set(PERMISSION_CATALOG.map((p) => p.key));

export const DEFAULT_ROLE_PERMISSIONS = {
  customer: ['marketplace:browse', 'orders:place', 'farms:book'],
  vendor: [
    'marketplace:browse',
    'orders:place',
    'farms:book',
    'shop:manage',
    'catalog:manage',
    'farms:manage',
    'payouts:view'
  ],
  delivery_person: ['marketplace:browse', 'delivery:fulfill'],
  admin: PERMISSION_CATALOG.map((p) => p.key)
};

export function sanitizePermissionList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const cleaned = [];
  for (const item of list) {
    if (typeof item === 'string' && VALID_PERMISSION_KEYS.has(item) && !seen.has(item)) {
      seen.add(item);
      cleaned.push(item);
    }
  }
  return cleaned;
}

export function sanitizeRolePermissions(input, fallback = DEFAULT_ROLE_PERMISSIONS) {
  const source = input && typeof input === 'object' ? input : {};
  const result = {};
  for (const role of VALID_ROLES) {
    if (Array.isArray(source[role])) {
      result[role] = sanitizePermissionList(source[role]);
    } else {
      result[role] = sanitizePermissionList(fallback[role] || DEFAULT_ROLE_PERMISSIONS[role] || []);
    }
  }
  return result;
}
