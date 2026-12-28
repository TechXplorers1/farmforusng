import express from 'express';
import { query } from '../db/index.js';

const router = express.Router();

const mapProductRow = (row) => ({
  id: row.id,
  name: row.name,
  price: parseFloat(row.price),
  mrp: row.mrp ? parseFloat(row.mrp) : parseFloat((parseFloat(row.price) * 1.25).toFixed(2)),
  unit: row.unit,
  stockQuantity: row.stock_quantity !== null && row.stock_quantity !== undefined ? parseInt(row.stock_quantity) : 100,
  initialStock: row.initial_stock !== null && row.initial_stock !== undefined ? parseInt(row.initial_stock) : 100,
  minOrderQty: row.min_order_qty !== null && row.min_order_qty !== undefined ? Math.max(1, parseInt(row.min_order_qty)) : 1,
  category: row.category,
  subCategory: row.sub_category,
  image: row.image,
  vendor: row.vendor,
  shop: row.vendor,
  vendorId: row.vendor_id,
  vendorPhone: row.vendor_phone || row.resolved_vendor_phone || '',
  shopLocation: row.shop_location || row.resolved_shop_location || '',
  shopLat: row.resolved_shop_lat !== null && row.resolved_shop_lat !== undefined ? Number(row.resolved_shop_lat) : null,
  shopLng: row.resolved_shop_lng !== null && row.resolved_shop_lng !== undefined ? Number(row.resolved_shop_lng) : null,
  rating: parseFloat(row.rating || 5.0),
  isDeliverable: row.is_deliverable,
  fulfillmentType: row.fulfillment_type,
  createdAt: row.created_at
});

// 1. Get All Products
router.get('/', async (req, res) => {
  try {
    const result = await query(
      `SELECT p.*,
              shop.location AS resolved_shop_location,
              shop.lat AS resolved_shop_lat,
              shop.lng AS resolved_shop_lng,
              u.phone AS resolved_vendor_phone
       FROM products p
       LEFT JOIN LATERAL (
         SELECT s.location, s.lat, s.lng, s.vendor_id
         FROM shops s
         WHERE (p.vendor_id IS NOT NULL AND s.vendor_id = p.vendor_id AND LOWER(s.shop_name) = LOWER(p.vendor))
            OR LOWER(s.shop_name) = LOWER(p.vendor)
         ORDER BY CASE WHEN s.vendor_id = p.vendor_id THEN 0 ELSE 1 END,
                  (s.lat IS NOT NULL AND s.lng IS NOT NULL) DESC
         LIMIT 1
       ) shop ON true
       LEFT JOIN users u ON u.id = COALESCE(p.vendor_id, shop.vendor_id)
       ORDER BY p.created_at DESC`
    );
    res.json(result.rows.map(mapProductRow));
  } catch (err) {
    console.error('Error fetching products:', err);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// 2. Add New Product
router.post('/', async (req, res) => {
  const { name, price, mrp, unit, stockQuantity, initialStock, minOrderQty, category, subCategory, image, vendor, vendorId, vendorPhone, shopLocation, rating, isDeliverable, fulfillmentType } = req.body;
  if (!name || price === undefined) {
    return res.status(400).json({ error: 'Name and price are required' });
  }

  const id = `prod_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const parsedStock = stockQuantity !== undefined && stockQuantity !== '' ? parseInt(stockQuantity) : 100;
  const parsedInitial = initialStock !== undefined && initialStock !== '' ? parseInt(initialStock) : parsedStock;
  const parsedMinOrderQty = minOrderQty !== undefined && minOrderQty !== '' ? Math.max(1, parseInt(minOrderQty)) : 1;

  try {
    const result = await query(
      `INSERT INTO products (id, name, price, mrp, unit, stock_quantity, initial_stock, min_order_qty, category, sub_category, image, vendor, vendor_id, vendor_phone, shop_location, rating, is_deliverable, fulfillment_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING *`,
      [
        id,
        name,
        price,
        mrp || parseFloat((price * 1.25).toFixed(2)),
        unit || 'kg',
        parsedStock,
        parsedInitial,
        parsedMinOrderQty,
        category || 'General',
        subCategory || '',
        image || 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=500&q=80',
        vendor || 'Local Vendor',
        vendorId || null,
        vendorPhone || null,
        shopLocation || '',
        rating || 5.0,
        isDeliverable !== false,
        fulfillmentType || 'deliverable'
      ]
    );

    const row = result.rows[0];
    res.status(201).json({
      ...req.body,
      id: row.id,
      name: row.name,
      price: parseFloat(row.price),
      mrp: parseFloat(row.mrp),
      unit: row.unit,
      stockQuantity: row.stock_quantity !== null ? parseInt(row.stock_quantity) : parsedStock,
      initialStock: row.initial_stock !== null ? parseInt(row.initial_stock) : parsedInitial,
      minOrderQty: row.min_order_qty !== null ? Math.max(1, parseInt(row.min_order_qty)) : parsedMinOrderQty,
      category: row.category,
      subCategory: row.sub_category,
      image: row.image,
      vendor: row.vendor,
      shop: req.body.shop || row.vendor,
      vendorId: row.vendor_id,
      vendorPhone: row.vendor_phone,
      shopLocation: row.shop_location,
      rating: parseFloat(row.rating),
      isDeliverable: row.is_deliverable,
      fulfillmentType: row.fulfillment_type
    });
  } catch (err) {
    console.error('Error adding product:', err);
    res.status(500).json({ error: 'Failed to add product' });
  }
});

// 3. Update Product
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const fields = req.body;

  try {
    const existing = await query('SELECT * FROM products WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const current = existing.rows[0];
    const newStock = fields.stockQuantity !== undefined && fields.stockQuantity !== '' ? parseInt(fields.stockQuantity) : current.stock_quantity;
    let newInitial = fields.initialStock !== undefined && fields.initialStock !== '' ? parseInt(fields.initialStock) : current.initial_stock;
    if (newStock > (newInitial || 0)) {
      newInitial = newStock;
    }
    const newMinOrderQty = fields.minOrderQty !== undefined && fields.minOrderQty !== ''
      ? Math.max(1, parseInt(fields.minOrderQty, 10) || 1)
      : (current.min_order_qty || 1);

    const updated = await query(
      `UPDATE products
       SET name = COALESCE($1, name),
           price = COALESCE($2, price),
           mrp = COALESCE($3, mrp),
           unit = COALESCE($4, unit),
           category = COALESCE($5, category),
           sub_category = COALESCE($6, sub_category),
           image = COALESCE($7, image),
           vendor = COALESCE($8, vendor),
           shop_location = COALESCE($9, shop_location),
           rating = COALESCE($10, rating),
           is_deliverable = COALESCE($11, is_deliverable),
           fulfillment_type = COALESCE($12, fulfillment_type),
           stock_quantity = COALESCE($13, stock_quantity),
           initial_stock = COALESCE($14, initial_stock),
           min_order_qty = COALESCE($15, min_order_qty)
       WHERE id = $16
       RETURNING *`,
      [
        fields.name !== undefined ? fields.name : current.name,
        fields.price !== undefined ? fields.price : current.price,
        fields.mrp !== undefined ? fields.mrp : current.mrp,
        fields.unit !== undefined ? fields.unit : current.unit,
        fields.category !== undefined ? fields.category : current.category,
        fields.subCategory !== undefined ? fields.subCategory : current.sub_category,
        fields.image !== undefined ? fields.image : current.image,
        fields.vendor !== undefined ? fields.vendor : current.vendor,
        fields.shopLocation !== undefined ? fields.shopLocation : current.shop_location,
        fields.rating !== undefined ? fields.rating : current.rating,
        fields.isDeliverable !== undefined ? fields.isDeliverable : current.is_deliverable,
        fields.fulfillmentType !== undefined ? fields.fulfillmentType : current.fulfillment_type,
        newStock,
        newInitial,
        newMinOrderQty,
        id
      ]
    );

    const row = updated.rows[0];
    res.json({
      id: row.id,
      name: row.name,
      price: parseFloat(row.price),
      mrp: parseFloat(row.mrp),
      unit: row.unit,
      stockQuantity: row.stock_quantity !== null ? parseInt(row.stock_quantity) : 100,
      minOrderQty: row.min_order_qty !== null ? Math.max(1, parseInt(row.min_order_qty)) : 1,
      initialStock: row.initial_stock !== null ? parseInt(row.initial_stock) : 100,
      category: row.category,
      subCategory: row.sub_category,
      image: row.image,
      vendor: row.vendor,
      shop: row.vendor,
      vendorId: row.vendor_id,
      shopLocation: row.shop_location,
      rating: parseFloat(row.rating),
      isDeliverable: row.is_deliverable,
      fulfillmentType: row.fulfillment_type
    });
  } catch (err) {
    console.error('Error updating product:', err);
    res.status(500).json({ error: 'Failed to update product' });
  }
});

// 4. Delete Product
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await query('DELETE FROM products WHERE id = $1', [id]);
    res.json({ success: true, message: `Product ${id} deleted successfully` });
  } catch (err) {
    console.error('Error deleting product:', err);
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

// 5. Get Categories
router.get('/categories', async (req, res) => {
  try {
    const result = await query('SELECT * FROM categories ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching categories:', err);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// 6. Add Category
router.post('/categories', async (req, res) => {
  const { name, image } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Category name is required' });
  }

  try {
    const result = await query(
      `INSERT INTO categories (name, image) VALUES ($1, $2) RETURNING *`,
      [name, image || 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=200&q=80']
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error adding category:', err);
    res.status(500).json({ error: 'Failed to add category' });
  }
});

// 7. Update Category
router.put('/categories/:oldName', async (req, res) => {
  const { oldName } = req.params;
  const { name, image } = req.body;

  try {
    await query(
      `UPDATE categories SET name = COALESCE($1, name), image = COALESCE($2, image) WHERE LOWER(name) = LOWER($3)`,
      [name, image, oldName]
    );

    if (name && name !== oldName) {
      await query(
        `UPDATE products SET category = $1 WHERE LOWER(category) = LOWER($2)`,
        [name, oldName]
      );
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Error updating category:', err);
    res.status(500).json({ error: 'Failed to update category' });
  }
});

// 8. Delete Category
router.delete('/categories/:name', async (req, res) => {
  const { name } = req.params;
  try {
    await query('DELETE FROM categories WHERE LOWER(name) = LOWER($1)', [name]);
    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting category:', err);
    res.status(500).json({ error: 'Failed to delete category' });
  }
});

// 9. Get Product by ID
router.get('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await query(
      `SELECT p.*,
              shop.location AS resolved_shop_location,
              shop.lat AS resolved_shop_lat,
              shop.lng AS resolved_shop_lng
       FROM products p
       LEFT JOIN LATERAL (
         SELECT s.location, s.lat, s.lng
         FROM shops s
         WHERE (p.vendor_id IS NOT NULL AND s.vendor_id = p.vendor_id AND LOWER(s.shop_name) = LOWER(p.vendor))
            OR LOWER(s.shop_name) = LOWER(p.vendor)
         ORDER BY CASE WHEN s.vendor_id = p.vendor_id THEN 0 ELSE 1 END,
                  (s.lat IS NOT NULL AND s.lng IS NOT NULL) DESC
         LIMIT 1
       ) shop ON true
       WHERE p.id = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(mapProductRow(result.rows[0]));
  } catch (err) {
    console.error('Error fetching product by ID:', err);
    res.status(500).json({ error: 'Failed to fetch product' });
  }
});

// 10. Quick Stock Update / Restock
router.patch('/:id/stock', async (req, res) => {
  const { id } = req.params;
  const { stockQuantity, delta, initialStock } = req.body;

  try {
    const existing = await query('SELECT * FROM products WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const current = existing.rows[0];
    let newStock = current.stock_quantity !== null ? parseInt(current.stock_quantity) : 100;
    if (stockQuantity !== undefined && stockQuantity !== '') {
      newStock = Math.max(0, parseInt(stockQuantity));
    } else if (delta !== undefined && delta !== '') {
      newStock = Math.max(0, newStock + parseInt(delta));
    }

    let newInitial = current.initial_stock !== null ? parseInt(current.initial_stock) : 100;
    if (initialStock !== undefined && initialStock !== '') {
      newInitial = Math.max(newStock, parseInt(initialStock));
    } else if (newStock > newInitial) {
      newInitial = newStock;
    }

    const updated = await query(
      `UPDATE products
       SET stock_quantity = $1,
           initial_stock = $2
       WHERE id = $3
       RETURNING *`,
      [newStock, newInitial, id]
    );

    const row = updated.rows[0];
    res.json({
      id: row.id,
      name: row.name,
      stockQuantity: parseInt(row.stock_quantity),
      initialStock: parseInt(row.initial_stock)
    });
  } catch (err) {
    console.error('Error updating product stock:', err);
    res.status(500).json({ error: 'Failed to update stock' });
  }
});

export default router;

