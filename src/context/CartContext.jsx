import React, { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from './AuthContext';
import { api } from '../services/api';
import { CheckCircle } from 'lucide-react';

const defaultCartContext = {
  cartItems: [],
  address: '',
  deliveryCoords: null,
  setAddress: () => {},
  addToCart: () => false,
  removeFromCart: () => {},
  updateQuantity: () => {},
  clearCart: () => {},
  getTotal: () => 0,
  placeOrder: async () => {}
};

const CartContext = createContext(defaultCartContext);

export const useCart = () => {
  const context = useContext(CartContext);
  return context || defaultCartContext;
};

export const CartProvider = ({ children }) => {
  const [cartItems, setCartItems] = useState([]);
  const [address, setAddress] = useState('');
  const [deliveryCoords, setDeliveryCoords] = useState(null);
  const [snackbarItem, setSnackbarItem] = useState(null);
  const { user, userProfile } = useAuth();

  useEffect(() => {
    if (user) {
      loadCartFromDB();
    } else {
      // Load guest cart from localStorage
      const localCart = localStorage.getItem('guest_cart');
      if (localCart) {
        try {
          setCartItems(JSON.parse(localCart));
        } catch (e) {
          console.error('Failed to parse guest cart:', e);
          setCartItems([]);
        }
      } else {
        setCartItems([]);
      }
      setAddress('');
      setDeliveryCoords(null);
    }
  }, [user]);

  const loadCartFromDB = async () => {
    if (!user) return;
    try {
      const data = await api.getCart(user.uid);
      const dbItems = data.items || [];
      const dbAddress = data.address || '';
      const dbCoords = data.deliveryCoords || null;

      // Sync guest cart if there are items in localStorage
      const localCart = localStorage.getItem('guest_cart');
      if (localCart) {
        try {
          const guestItems = JSON.parse(localCart);
          if (guestItems && guestItems.length > 0) {
            const mergedItems = [...dbItems];
            guestItems.forEach(gItem => {
              const existingIdx = mergedItems.findIndex(item => item.id === gItem.id);
              if (existingIdx > -1) {
                mergedItems[existingIdx].quantity += gItem.quantity;
              } else {
                mergedItems.push(gItem);
              }
            });
            await saveCartToDB(mergedItems, dbAddress, dbCoords);
            setCartItems(mergedItems);
            localStorage.removeItem('guest_cart');
          } else {
            setCartItems(dbItems);
          }
        } catch (e) {
          console.error('Error merging guest cart with database cart:', e);
          setCartItems(dbItems);
        }
      } else {
        setCartItems(dbItems);
      }
      setAddress(dbAddress);
      setDeliveryCoords(dbCoords);
    } catch (error) {
      console.error('Error loading cart from PostgreSQL:', error);
    }
  };

  const saveCartToDB = async (items, addr, coords = deliveryCoords) => {
    if (!user) return;
    try {
      await api.saveCart(user.uid, items, addr, coords);
    } catch (error) {
      console.error('Error saving cart to PostgreSQL:', error);
    }
  };

  const isProductOwnedByUser = (product) => {
    if (!user || !userProfile || !product) return false;
    if (userProfile.role !== 'vendor') return false;

    const matchesVendorId = Boolean(product.vendorId && String(product.vendorId) === String(user.uid));
    const matchesVendorEmail = Boolean(product.vendorEmail && user.email && product.vendorEmail.toLowerCase() === user.email.toLowerCase());
    const matchesVendorName = Boolean(product.vendor && userProfile.displayName && product.vendor.trim().toLowerCase() === userProfile.displayName.trim().toLowerCase());

    const userShops = userProfile.shops || [];
    const matchesShop = Boolean(userShops.some(s => s.shopName && product.vendor && s.shopName.trim().toLowerCase() === product.vendor.trim().toLowerCase()));

    return matchesVendorId || matchesVendorEmail || matchesVendorName || matchesShop;
  };

  const addToCart = (product) => {
    if (isProductOwnedByUser(product)) {
      alert("As the farm owner, you cannot order your own farm products.");
      return false;
    }

    if (product.isDeliverable === false || product.fulfillmentType === 'non_deliverable') {
      alert("🚜 Farm Pickup Only: This harvest product is non-deliverable. Please visit the farm in-person to purchase!");
      return false;
    }

    const minQty = Math.max(1, parseInt(product.minOrderQty || product.min_order_qty || 1, 10) || 1);

    if (product.stockQuantity !== undefined && product.stockQuantity <= 0) {
      alert("⚠️ Sorry, this product is currently out of stock.");
      return false;
    }

    const currentInCart = cartItems.find(item => item.id === product.id);
    if (!currentInCart && product.stockQuantity !== undefined && product.stockQuantity < minQty) {
      alert(`⚠️ Minimum order quantity is ${minQty} ${product.unit || 'units'}, but only ${product.stockQuantity} left in stock.`);
      return false;
    }
    if (product.stockQuantity !== undefined && currentInCart && currentInCart.quantity >= product.stockQuantity) {
      alert(`⚠️ You already have all ${product.stockQuantity} available ${product.unit || 'units'} in your cart.`);
      return false;
    }

    setCartItems(prev => {
      const existing = prev.find(item => item.id === product.id);
      let newItems;
      if (existing) {
        newItems = prev.map(item =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      } else {
        newItems = [...prev, { ...product, minOrderQty: minQty, quantity: minQty }];
      }
      
      if (user) {
        saveCartToDB(newItems, address);
      } else {
        localStorage.setItem('guest_cart', JSON.stringify(newItems));
      }
      return newItems;
    });
    
    setSnackbarItem(product);
    setTimeout(() => {
       setSnackbarItem(null);
    }, 3000);
    return true;
  };

  const removeFromCart = (id) => {
    const newItems = cartItems.filter(item => item.id !== id);
    setCartItems(newItems);
    if (user) {
      saveCartToDB(newItems, address);
    } else {
      localStorage.setItem('guest_cart', JSON.stringify(newItems));
    }
  };

  const updateQuantity = (id, quantity) => {
    const targetItem = cartItems.find(item => item.id === id);
    const minQty = Math.max(1, parseInt(targetItem?.minOrderQty || targetItem?.min_order_qty || 1, 10) || 1);
    if (quantity <= 0) {
      removeFromCart(id);
      return;
    }
    if (targetItem && quantity < minQty) {
      alert(`⚠️ Minimum order quantity for ${targetItem.name} is ${minQty} ${targetItem.unit || 'units'}. Remove the item if you no longer want it.`);
      quantity = minQty;
    }
    if (targetItem && targetItem.stockQuantity !== undefined && quantity > targetItem.stockQuantity) {
      alert(`⚠️ Only ${targetItem.stockQuantity} ${targetItem.unit || 'units'} available in stock.`);
      quantity = targetItem.stockQuantity;
    }
    const newItems = cartItems.map(item =>
      item.id === id ? { ...item, quantity } : item
    );
    setCartItems(newItems);
    if (user) {
      saveCartToDB(newItems, address);
    } else {
      localStorage.setItem('guest_cart', JSON.stringify(newItems));
    }
  };

  const clearCart = () => {
    setCartItems([]);
    if (user) {
      saveCartToDB([], address);
    } else {
      localStorage.removeItem('guest_cart');
    }
  };

  const updateAddress = (newAddress, coords = undefined) => {
    setAddress(newAddress);
    const nextCoords = coords === undefined ? deliveryCoords : coords;
    if (coords !== undefined) {
      setDeliveryCoords(coords);
    }
    if (user) {
      saveCartToDB(cartItems, newAddress, nextCoords);
    }
  };

  const placeOrder = async (paymentMethod = 'Cash on Delivery', paymentDetails = {}, paymentStatus) => {
    if (!user || cartItems.length === 0) {
      console.warn('PlaceOrder aborted: No user or empty cart');
      return;
    }

    for (const item of cartItems) {
      const minQty = Math.max(1, parseInt(item.minOrderQty || item.min_order_qty || 1, 10) || 1);
      if ((Number(item.quantity) || 0) < minQty) {
        const msg = `Minimum order quantity for "${item.name}" is ${minQty} ${item.unit || 'units'}.`;
        alert(`⚠️ ${msg}`);
        throw new Error(msg);
      }
    }
    
    try {
      const orderId = `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const customerPhone = user?.phoneNumber || user?.phone || '';
      const firstItem = cartItems[0] || {};
      const vendorPhone = firstItem.vendorPhone || firstItem.phone || '';
      const vendorCoords =
        firstItem.shopLat && firstItem.shopLng
          ? {
              lat: Number(firstItem.shopLat),
              lng: Number(firstItem.shopLng),
              shopName: firstItem.shop || firstItem.vendor || 'Vendor Shop',
              location: firstItem.shopLocation || ''
            }
          : null;

      const orderData = {
        orderId: orderId,
        customerId: user?.uid || user?.id || 'guest',
        customerName: user?.displayName || 'Customer',
        customerEmail: user?.email || '',
        customerPhone: customerPhone,
        vendorPhone: vendorPhone,
        items: cartItems,
        total: getTotal(),
        address: address,
        deliveryCoords: deliveryCoords,
        vendorCoords: vendorCoords,
        paymentMethod: paymentMethod,
        paymentDetails: paymentDetails,
        paymentStatus: paymentStatus || (String(paymentMethod).toLowerCase().includes('bank') ? 'pending_verification' : 'pending'),
        status: 'pending'
      };
      
      const res = await api.placeOrder(orderData);
      console.log('Order successfully placed in PostgreSQL database:', res?.orderId || orderId);
      
      clearCart();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fresveg_order_placed', { detail: { orderId } }));
      }
      return orderId;
    } catch (error) {
      console.error('CRITICAL: Error placing order in PostgreSQL:', error);
      throw error;
    }
  };

  const getTotal = () => {
    return cartItems.reduce((total, item) => total + item.price * item.quantity, 0);
  };

  return (
    <CartContext.Provider value={{
      cartItems,
      address,
      deliveryCoords,
      setAddress: updateAddress,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      getTotal,
      placeOrder
    }}>
      {children}
      
      {/* Global Snackbar */}
      <div 
         className={`fixed bottom-4 sm:bottom-10 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-sm flex justify-center transition-all duration-300 transform ${snackbarItem ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-8 opacity-0 scale-95 pointer-events-none'}`}
      >
         <div className="bg-gray-900 border border-gray-800 shadow-2xl rounded-full px-4 sm:px-5 py-2.5 sm:py-3 flex items-center gap-2.5 sm:gap-3 text-white max-w-full">
            <CheckCircle className="text-brand flex-shrink-0" size={20} />
            <span className="font-medium text-sm truncate">
               Added <span className="font-bold text-green-100">{snackbarItem?.name}</span> to Cart
            </span>
         </div>
      </div>
    </CartContext.Provider>
  );
};