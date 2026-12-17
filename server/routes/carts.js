import express from 'express';
import { query } from '../db/index.js';

const router = express.Router();

// Get Cart by User ID
router.get('/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const result = await query('SELECT * FROM carts WHERE user_id = $1', [userId]);
    if (result.rows.length === 0) {
      return res.json({ items: [], address: '', deliveryCoords: null });
    }
    const row = result.rows[0];
    const coords = typeof row.delivery_coords === 'string' ? JSON.parse(row.delivery_coords) : (row.delivery_coords || null);
    res.json({
      items: row.items || [],
      address: row.address || '',
      deliveryCoords: coords
    });
  } catch (err) {
    console.error('Error fetching cart:', err);
    res.status(500).json({ error: 'Failed to fetch cart' });
  }
});

// Save / Update Cart for User
router.post('/:userId', async (req, res) => {
  const { userId } = req.params;
  const { items, address, deliveryCoords } = req.body;
  const coordsJson = deliveryCoords && typeof deliveryCoords === 'object' ? JSON.stringify(deliveryCoords) : null;

  try {
    await query(
      `INSERT INTO carts (user_id, items, address, delivery_coords, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE
       SET items = EXCLUDED.items,
           address = EXCLUDED.address,
           delivery_coords = COALESCE(EXCLUDED.delivery_coords, carts.delivery_coords),
           updated_at = CURRENT_TIMESTAMP`,
      [userId, JSON.stringify(items || []), address || '', coordsJson]
    );
    res.json({
      success: true,
      items: items || [],
      address: address || '',
      deliveryCoords: deliveryCoords || null
    });
  } catch (err) {
    console.error('Error saving cart:', err);
    res.status(500).json({ error: 'Failed to save cart' });
  }
});

export default router;
