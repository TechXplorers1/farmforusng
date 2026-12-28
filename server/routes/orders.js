import express from 'express';
import { query } from '../db/index.js';
import { recordOrderPayouts } from './payouts.js';

const router = express.Router();

const parseJsonField = (val, fallback) => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
};

const normalizeCoords = (val) => {
  const obj = parseJsonField(val, null);
  if (!obj || typeof obj !== 'object') return null;
  const lat = Number(obj.lat ?? obj.latitude);
  const lng = Number(obj.lng ?? obj.lon ?? obj.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return {
    ...obj,
    lat,
    lng
  };
};

const haversineKm = (a, b) => {
  if (!a || !b) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
};

const calculateServerRiderEarning = (orderTotal, vendorCoords, deliveryCoords) => {
  const start = normalizeCoords(vendorCoords);
  const end = normalizeCoords(deliveryCoords);
  if (start && end) {
    const straightKm = haversineKm(start, end) || 0;
    const roadEstKm = Math.max(0.5, straightKm * 1.25);
    const fee = 500 + roadEstKm * 150;
    return Math.round(fee / 10) * 10;
  }
  const valueBased = Math.max(500, Math.round((parseFloat(orderTotal || 0) * 0.08) / 10) * 10);
  return valueBased;
};

// Helper to format order row into JSON object
const formatOrder = (row) => {
  const vendorCoords = normalizeCoords(row.vendor_coords) || parseJsonField(row.vendor_coords, null);
  const deliveryCoords = normalizeCoords(row.delivery_coords) || parseJsonField(row.delivery_coords, null);
  const totalNum = parseFloat(row.total || 0);
  const storedEarning =
    row.rider_earning !== null && row.rider_earning !== undefined && Number.isFinite(Number(row.rider_earning))
      ? parseFloat(row.rider_earning)
      : null;

  return {
    id: row.order_id,
    orderId: row.order_id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone || '',
    vendorPhone: row.vendor_phone || '',
    items: parseJsonField(row.items, []),
    total: totalNum,
    riderEarning: storedEarning,
    address: row.address,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status || 'pending',
    paymentDetails: parseJsonField(row.payment_details, {}),
    status: row.status,
    deliveryStatus: row.delivery_status || null,
    deliveryBoyId: row.delivery_boy_id || null,
    deliveryBoyName: row.delivery_boy_name || null,
    deliveryBoyPhone: row.delivery_boy_phone || null,
    deliveryBoyLocation: normalizeCoords(row.delivery_boy_location) || {},
    vendorCoords,
    deliveryCoords,
    timestamp: row.timestamp
  };
};

const enrichOrdersWithShopInfo = async (orders) => {
  if (!Array.isArray(orders) || orders.length === 0) return orders;
  try {
    const shopsRes = await query(
      `SELECT s.id, s.vendor_id, s.shop_name, s.location, s.lat, s.lng, u.phone AS owner_phone
       FROM shops s
       LEFT JOIN users u ON u.id = s.vendor_id`
    );
    const shops = shopsRes.rows;

    return orders.map((order) => {
      const items = Array.isArray(order.items) ? order.items : [];
      const firstItem = items[0] || {};
      const itemShopName = String(firstItem.shop || firstItem.vendor || firstItem.shopName || '').trim().toLowerCase();
      const itemVendorId = String(firstItem.vendorId || firstItem.vendor_id || '').trim();

      const matchedShop = shops.find((s) => {
        const sName = String(s.shop_name || '').trim().toLowerCase();
        const sameVendor = itemVendorId && s.vendor_id && String(s.vendor_id) === itemVendorId;
        if (sameVendor && itemShopName && sName === itemShopName) return true;
        if (itemShopName && sName === itemShopName) return true;
        return sameVendor;
      });

      const resolvedVendorPhone =
        order.vendorPhone ||
        firstItem.vendorPhone ||
        matchedShop?.owner_phone ||
        '';

      const resolvedLocation =
        order.vendorCoords?.location ||
        firstItem.shopLocation ||
        matchedShop?.location ||
        '';

      const existingCoords = normalizeCoords(order.vendorCoords) || normalizeCoords({
        lat: firstItem.shopLat ?? firstItem.lat,
        lng: firstItem.shopLng ?? firstItem.lng
      });

      const resolvedCoords = existingCoords || (matchedShop && Number.isFinite(Number(matchedShop.lat)) && Number.isFinite(Number(matchedShop.lng))
        ? { lat: Number(matchedShop.lat), lng: Number(matchedShop.lng) }
        : null);

      const updatedItems = items.length > 0
        ? items.map((it, idx) =>
            idx === 0
              ? {
                  ...it,
                  vendorPhone: it.vendorPhone || resolvedVendorPhone,
                  shopLocation: it.shopLocation || resolvedLocation,
                  shopLat: it.shopLat ?? resolvedCoords?.lat ?? null,
                  shopLng: it.shopLng ?? resolvedCoords?.lng ?? null
                }
              : it
          )
        : items;

      const resolvedRiderEarning =
        order.riderEarning !== null && order.riderEarning !== undefined
          ? order.riderEarning
          : calculateServerRiderEarning(order.total, resolvedCoords, order.deliveryCoords);

      return {
        ...order,
        vendorPhone: resolvedVendorPhone,
        riderEarning: resolvedRiderEarning,
        items: updatedItems,
        vendorCoords: resolvedCoords
          ? {
              ...resolvedCoords,
              shopName: firstItem.vendor || matchedShop?.shop_name || 'Vendor Shop',
              location: resolvedLocation
            }
          : resolvedLocation
          ? { shopName: firstItem.vendor || matchedShop?.shop_name || 'Vendor Shop', location: resolvedLocation }
          : order.vendorCoords
      };
    });
  } catch (err) {
    console.warn('Notice enriching orders with shop coords:', err.message);
    return orders;
  }
};

// 1. Get All Orders (for Admin or Vendor)
router.get('/', async (req, res) => {
  try {
    const result = await query('SELECT * FROM orders ORDER BY timestamp DESC');
    const enriched = await enrichOrdersWithShopInfo(result.rows.map(formatOrder));
    res.json(enriched);
  } catch (err) {
    console.error('Error fetching all orders:', err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// 2. Get User Orders (Customer)
router.get('/user/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const result = await query('SELECT * FROM orders WHERE customer_id = $1 OR LOWER(customer_id) = LOWER($1) ORDER BY timestamp DESC', [userId]);
    const enriched = await enrichOrdersWithShopInfo(result.rows.map(formatOrder));
    res.json(enriched);
  } catch (err) {
    console.error('Error fetching user orders:', err);
    res.status(500).json({ error: 'Failed to fetch user orders' });
  }
});

// 3. Get Single Order by Order ID
router.get('/:orderId', async (req, res) => {
  const { orderId } = req.params;
  try {
    const result = await query('SELECT * FROM orders WHERE order_id = $1 OR LOWER(order_id) = LOWER($1)', [orderId]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const [enriched] = await enrichOrdersWithShopInfo([formatOrder(result.rows[0])]);
    res.json(enriched);
  } catch (err) {
    console.error('Error fetching single order:', err);
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// 4. Place New Order
router.post('/', async (req, res) => {
  const { orderId, customerId, customerName, customerEmail, customerPhone, vendorPhone, items, total, address, paymentMethod, status, paymentDetails, paymentStatus, vendorCoords, deliveryCoords } = req.body;

  const resolvedCustomerId = customerId || req.body.userId || (req.body.user && (req.body.user.uid || req.body.user.id));
  if (!resolvedCustomerId || !items || (Array.isArray(items) && items.length === 0)) {
    return res.status(400).json({ error: 'Customer ID and items are required' });
  }

  const generatedId = orderId || `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const parsedItems = Array.isArray(items) ? items : parseJsonField(items, []);
  const itemsJson = JSON.stringify(parsedItems);
  const numTotal = parseFloat(total || 0);
  const initialPaymentStatus = paymentStatus || (paymentMethod?.includes('Bank') ? 'pending_verification' : 'pending');

  const safeDeliveryCoords = normalizeCoords(deliveryCoords);
  let safeVendorCoords = normalizeCoords(vendorCoords);
  if (!safeVendorCoords && parsedItems[0]) {
    safeVendorCoords = normalizeCoords({
      lat: parsedItems[0].shopLat ?? parsedItems[0].lat,
      lng: parsedItems[0].shopLng ?? parsedItems[0].lng
    });
  }

  try {
    // Enforce minimum purchase quantity per product from the authoritative products table
    for (const item of parsedItems) {
      const prodId = item.id || item.productId;
      const qtyOrdered = parseInt(item.quantity || 1, 10);
      if (!prodId) continue;
      const prodRes = await query(
        `SELECT name, unit, COALESCE(min_order_qty, 1) AS min_order_qty
         FROM products
         WHERE id = $1 OR LOWER(id) = LOWER($1)
         LIMIT 1`,
        [String(prodId)]
      );
      if (prodRes.rows.length > 0) {
        const minQty = Math.max(1, parseInt(prodRes.rows[0].min_order_qty, 10) || 1);
        if (qtyOrdered < minQty) {
          return res.status(400).json({
            error: `Minimum order quantity for "${prodRes.rows[0].name}" is ${minQty} ${prodRes.rows[0].unit || 'unit(s)'}. You selected ${qtyOrdered}.`
          });
        }
      }
    }

    if (!safeVendorCoords && parsedItems[0]) {
      const sName = String(parsedItems[0].shop || parsedItems[0].vendor || '').trim();
      const vId = parsedItems[0].vendorId || parsedItems[0].vendor_id || null;
      const shopLookup = await query(
        `SELECT shop_name, location, lat, lng FROM shops
         WHERE ($1::varchar IS NOT NULL AND vendor_id = $1 AND LOWER(shop_name) = LOWER($2))
            OR LOWER(shop_name) = LOWER($2)
         LIMIT 1`,
        [vId, sName]
      );
      if (shopLookup.rows[0]) {
        const s = shopLookup.rows[0];
        if (Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng))) {
          safeVendorCoords = { lat: Number(s.lat), lng: Number(s.lng), shopName: s.shop_name, location: s.location || '' };
        }
      }
    }

    const initialRiderEarning = calculateServerRiderEarning(numTotal, safeVendorCoords, safeDeliveryCoords);

    const result = await query(
      `INSERT INTO orders (order_id, customer_id, customer_name, customer_email, customer_phone, vendor_phone, items, total, address, payment_method, status, payment_details, payment_status, vendor_coords, delivery_coords, rider_earning)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb, $16)
       RETURNING *`,
      [
        generatedId,
        resolvedCustomerId,
        customerName || 'Customer',
        customerEmail || '',
        customerPhone || '',
        vendorPhone || '',
        itemsJson,
        numTotal,
        address || '',
        paymentMethod || 'Cash on Delivery',
        status || 'pending',
        JSON.stringify(paymentDetails || {}),
        initialPaymentStatus,
        safeVendorCoords ? JSON.stringify(safeVendorCoords) : null,
        safeDeliveryCoords ? JSON.stringify(safeDeliveryCoords) : null,
        initialRiderEarning
      ]
    );

    const orderRow = result.rows[0];

    // Deduct inventory stock for purchased products
    try {
      const orderItems = Array.isArray(items) ? items : (typeof items === 'string' ? JSON.parse(items) : []);
      for (const item of orderItems) {
        const prodId = item.id || item.productId;
        const qtyOrdered = parseInt(item.quantity || 1);
        if (prodId && qtyOrdered > 0) {
          await query(
            `UPDATE products
             SET stock_quantity = GREATEST(0, COALESCE(stock_quantity, 100) - $1)
             WHERE id = $2 OR LOWER(id) = LOWER($2)`,
            [qtyOrdered, String(prodId)]
          );
        }
      }
    } catch (stockErr) {
      console.warn('Notice deducting inventory stock for order:', stockErr.message);
    }

    // Real Notification for Customer
    try {
      await query(
        `INSERT INTO notifications (id, user_id, title, message, type, read, link)
         VALUES ($1, $2, $3, $4, $5, false, $6)`,
        [
          `notif_${Date.now()}_oc`,
          resolvedCustomerId,
          '📦 Order Placed Successfully',
          `Your order #${generatedId} for ₦${parseFloat(total || 0).toFixed(2)} has been placed successfully.`,
          'order',
          '/profile?tab=orders'
        ]
      );
    } catch (notifErr) {
      console.warn('Failed to insert order customer notification:', notifErr);
    }

    // Real Notification for Vendor if Direct Bank Transfer
    try {
      const isBank = String(paymentMethod || '').toLowerCase().includes('bank');
      const firstItem = Array.isArray(items) && items[0];
      const targetVendorId = (firstItem && (firstItem.vendorId || firstItem.vendor_id)) || null;
      if (isBank && targetVendorId) {
        const utr = (paymentDetails && (paymentDetails.utrNumber || paymentDetails.referenceId)) || 'Pending';
        await query(
          `INSERT INTO notifications (id, user_id, title, message, type, read, link)
           VALUES ($1, $2, $3, $4, $5, false, $6)`,
          [
            `notif_${Date.now()}_vb`,
            targetVendorId,
            '💳 New Bank Transfer Order Received',
            `Order #${generatedId} of ₦${numTotal.toFixed(2)} received with UTR: ${utr}. Please check your bank account and verify payment.`,
            'order',
            '/profile?tab=orders'
          ]
        );
      }
    } catch (vErr) {
      console.warn('Notice sending vendor bank order notification:', vErr.message);
    }

    res.status(201).json(formatOrder(orderRow));
  } catch (err) {
    console.error('Error placing order:', err);
    res.status(500).json({ error: 'Failed to place order' });
  }
});

// 5. Update Order Status & Delivery Fields
router.put('/:orderId/status', async (req, res) => {
  const targetId = decodeURIComponent(req.params.orderId);
  const { status, deliveryStatus, deliveryBoyId, deliveryBoyName, deliveryBoyPhone, riderEarning } = req.body;

  try {
    const existingRes = await query(
      'SELECT * FROM orders WHERE order_id = $1 OR LOWER(order_id) = LOWER($1)',
      [targetId]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const existing = existingRes.rows[0];
    const [enrichedExisting] = await enrichOrdersWithShopInfo([formatOrder(existing)]);

    let computedRiderEarning =
      riderEarning !== undefined && riderEarning !== null && Number.isFinite(Number(riderEarning))
        ? Number(riderEarning)
        : existing.rider_earning !== null && existing.rider_earning !== undefined
        ? Number(existing.rider_earning)
        : null;

    if (
      computedRiderEarning === null &&
      ['dispatched', 'picked_up', 'out_for_delivery', 'delivered'].includes(String(deliveryStatus || status || '').toLowerCase())
    ) {
      computedRiderEarning = calculateServerRiderEarning(
        existing.total,
        enrichedExisting?.vendorCoords || existing.vendor_coords,
        enrichedExisting?.deliveryCoords || existing.delivery_coords
      );
    }

    const result = await query(
      `UPDATE orders 
       SET status = COALESCE($1, status),
           delivery_status = COALESCE($2, delivery_status),
           delivery_boy_id = COALESCE($3, delivery_boy_id),
           delivery_boy_name = COALESCE($4, delivery_boy_name),
           delivery_boy_phone = COALESCE($5, delivery_boy_phone),
           rider_earning = COALESCE($6, rider_earning)
       WHERE order_id = $7 OR LOWER(order_id) = LOWER($7)
       RETURNING *`,
      [
        status || null,
        deliveryStatus || null,
        deliveryBoyId || null,
        deliveryBoyName || null,
        deliveryBoyPhone || null,
        computedRiderEarning,
        targetId
      ]
    );

    const updatedRow = result.rows[0];

    // Real Notification for Status Update
    try {
      if (updatedRow && updatedRow.customer_id) {
        const isDelivered = (deliveryStatus === 'delivered' || status === 'delivered');
        const isPickedUp = (deliveryStatus === 'picked_up' || deliveryStatus === 'out_for_delivery' || status === 'out_for_delivery');
        if (isDelivered || isPickedUp) {
          await query(
            `INSERT INTO notifications (id, user_id, title, message, type, read, link)
             VALUES ($1, $2, $3, $4, $5, false, $6)`,
            [
              `notif_${Date.now()}_st`,
              updatedRow.customer_id,
              isDelivered ? '✅ Order Delivered!' : '🛵 Order Picked Up & On the Way',
              isDelivered
                ? `Your order #${targetId} has been delivered. Thank you for choosing FresVeg!`
                : `Your order #${targetId} has been picked up from the shop${deliveryBoyName ? ` by ${deliveryBoyName}` : ''} and is heading to your address!`,
              'order',
              `/order/${targetId}`
            ]
          );
        }
      }
    } catch (notifErr) {
      console.warn('Failed to insert order status update notification:', notifErr);
    }

    const [enrichedUpdated] = await enrichOrdersWithShopInfo([formatOrder(updatedRow)]);
    res.json(enrichedUpdated);
  } catch (err) {
    console.error('Error updating order status:', err);
    res.status(500).json({ error: 'Failed to update order status' });
  }
});

// 6. Update Delivery Partner Live Location
router.put('/:orderId/location', async (req, res) => {
  const { orderId } = req.params;
  const { lat, lng, accuracy, heading, speed } = req.body;

  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng) || Math.abs(numLat) > 90 || Math.abs(numLng) > 180) {
    return res.status(400).json({ error: 'Valid finite lat and lng coordinates are required' });
  }

  try {
    const locObj = {
      lat: numLat,
      lng: numLng,
      accuracy: Number.isFinite(Number(accuracy)) ? Math.round(Number(accuracy)) : null,
      heading: Number.isFinite(Number(heading)) ? Number(heading) : null,
      speed: Number.isFinite(Number(speed)) ? Number(speed) : null,
      updatedAt: new Date().toISOString()
    };
    await query(
      `UPDATE orders SET delivery_boy_location = $1::jsonb WHERE order_id = $2 OR LOWER(order_id) = LOWER($2)`,
      [JSON.stringify(locObj), orderId]
    );
    res.json({ success: true, location: locObj });
  } catch (err) {
    console.error('Error updating delivery location:', err);
    res.status(500).json({ error: 'Failed to update delivery location' });
  }
});

// 7. Delete Order
router.delete('/:orderId', async (req, res) => {
  const { orderId } = req.params;
  try {
    await query('DELETE FROM orders WHERE order_id = $1 OR LOWER(order_id) = LOWER($1)', [orderId]);
    res.json({ success: true, message: `Order ${orderId} deleted successfully` });
  } catch (err) {
    console.error('Error deleting order:', err);
    res.status(500).json({ error: 'Failed to delete order' });
  }
});

// 8. Verify Vendor Bank Payment
router.put('/:orderId/verify-payment', async (req, res) => {
  const targetId = decodeURIComponent(req.params.orderId);
  const { paymentStatus = 'verified', status = 'confirmed' } = req.body;

  try {
    const result = await query(
      `UPDATE orders 
       SET payment_status = $1,
           status = COALESCE($2, status)
       WHERE order_id = $3 OR LOWER(order_id) = LOWER($3)
       RETURNING *`,
      [paymentStatus, status, targetId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const updatedRow = result.rows[0];

    // Notification for Customer
    try {
      if (updatedRow.customer_id) {
        await query(
          `INSERT INTO notifications (id, user_id, title, message, type, read, link)
           VALUES ($1, $2, $3, $4, $5, false, $6)`,
          [
            `notif_${Date.now()}_pv`,
            updatedRow.customer_id,
            '✅ Bank Payment Verified by Vendor!',
            `The vendor has confirmed receipt of your direct bank transfer for order #${targetId}. Your order is now confirmed and packed!`,
            'order',
            '/profile?tab=orders'
          ]
        );
      }
    } catch (notifErr) {
      console.warn('Failed to insert payment verification notification:', notifErr);
    }
    // Record commission & vendor payout
    try {
      await recordOrderPayouts(targetId);
    } catch (pErr) {
      console.warn('Notice recording order payout on payment verify:', pErr.message);
    }

    res.json(formatOrder(updatedRow));
  } catch (err) {
    console.error('Error verifying order payment:', err);
    res.status(500).json({ error: 'Failed to verify payment' });
  }
});

export default router;

