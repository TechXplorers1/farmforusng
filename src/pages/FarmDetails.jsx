import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  Instagram, Facebook, Youtube, Globe, MessageCircle,
  MapPin, Calendar, Users, Compass, ArrowLeft, ArrowRight, Sparkles, CheckCircle,
  Clock, ShieldCheck, Store, ShoppingCart, Info, Star, Navigation, Home as HomeIcon,
  Tent, Sun, Sprout, Heart, Check, Plus, Minus, Tag, Zap, Pencil, Trash2, Save, X, Edit3, Image as ImageIcon, Maximize2, ChevronDown, DollarSign, Loader2,
  Camera, ShoppingBag, Smile, PawPrint, Trees, Ticket, Footprints, Feather, Truck
} from 'lucide-react';
import ModernDatePicker from '../components/common/ModernDatePicker';
import ImageUploadField from '../components/common/ImageUploadField';
import FruitIcon from '../components/common/FruitIcon';
import LivestockIcon from '../components/common/LivestockIcon';
import { getProductSlug } from './ProductDetails';
import { useImageModal } from '../context/ImageModalContext';
import EditPhotoModal from './Profile/modals/EditPhotoModal';
import { getPreciseCurrentPosition, reverseGeocodePrecise, forwardGeocodeAddress } from '../services/locationService';

// Modular FarmDetails Sub-components & Helpers
import {
  SUB_CATEGORIES_MAP
} from './farmDetails/farmDetailsConstants';

import {
  sanitizePayload,
  getFarmSlug,
  formatUpdatedTime
} from './farmDetails/farmDetailsHelpers';

import FarmBookingModal from './farmDetails/components/FarmBookingModal';
import FarmReviewModal from './farmDetails/components/FarmReviewModal';

export { SUB_CATEGORIES_MAP, getFarmSlug };

export default function FarmDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isEditParam = searchParams.get('edit') === 'true';

  const { user, userProfile } = useAuth();
  const { addToCart, cartItems, updateQuantity } = useCart();
  const { openImageModal } = useImageModal();

  const [farm, setFarm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(isEditParam);
  const [savingChanges, setSavingChanges] = useState(false);
  const [showSaveSuccessModal, setShowSaveSuccessModal] = useState(false);

  // Editable Form State
  const [editForm, setEditForm] = useState(null);
  const [detectingFarmLocation, setDetectingFarmLocation] = useState(false);
  const [farmMapCoords, setFarmMapCoords] = useState(null);

  // Inputs for adding items in Edit mode
  const [newCrop, setNewCrop] = useState('');
  const [newFruit, setNewFruit] = useState('');
  const [newAnimal, setNewAnimal] = useState('');
  const [newKidsActivity, setNewKidsActivity] = useState('');

  // Add/Edit Product Modal in Edit Mode
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);
  const [newProduct, setNewProduct] = useState({ name: '', category: 'Vegetables', subCategory: 'Fresh Spinach', price: '', quantity: '1', unit: 'kg', image: '', isDeliverable: true, fulfillmentType: 'deliverable' });

  // Add Accommodation Modal in Edit Mode
  const [showAddAccModal, setShowAddAccModal] = useState(false);
  const [editingAccId, setEditingAccId] = useState(null);
  const [newAcc, setNewAcc] = useState({ title: '', price: '', desc: '', icon: 'house', roomQuantity: '1 Room', roomCapacity: '2 Persons' });
  const [manualStayTitleInput, setManualStayTitleInput] = useState('');

  // Add Photo Modal in Edit Mode
  const [showAddPhotoModal, setShowAddPhotoModal] = useState(false);
  const [photoSectionTarget, setPhotoSectionTarget] = useState('gallery'); // 'gallery' | 'crops' | 'livestock' | 'kids'
  const [newPhoto, setNewPhoto] = useState({ url: '', caption: '' });

  // Edit Photo Modal State
  const [showEditPhotoModal, setShowEditPhotoModal] = useState(false);
  const [photoToEdit, setPhotoToEdit] = useState(null);
  const [editSectionTarget, setEditSectionTarget] = useState('gallery');

  const handleOpenEditPhotoModal = (photo, sectionKey) => {
    setPhotoToEdit(photo);
    setEditSectionTarget(sectionKey);
    setShowEditPhotoModal(true);
  };

  const handleSaveEditedPhoto = async (updatedPhoto) => {
    const targetKey = editSectionTarget === 'crops' ? 'cropPhotos'
      : editSectionTarget === 'livestock' ? 'livestockPhotos'
        : editSectionTarget === 'kids' ? 'kidsPhotos'
          : editSectionTarget === 'stay' || editSectionTarget === 'accommodation' ? 'accommodationPhotos'
            : 'gallery';

    const currentList = editForm?.[targetKey] || farm?.[targetKey] || [];
    const updatedList = currentList.map((item, idx) => {
      if ((item.id && item.id === updatedPhoto.id) || idx === updatedPhoto.id || item.url === photoToEdit?.url) {
        return {
          ...item,
          url: updatedPhoto.url,
          caption: updatedPhoto.caption
        };
      }
      return item;
    });

    setEditForm(prev => ({ ...prev, [targetKey]: updatedList }));
    setFarm(prev => prev ? ({ ...prev, [targetKey]: updatedList }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, [targetKey]: updatedList });
      } catch (err) {
        console.error(`Failed to save edited ${targetKey} photo:`, err);
      }
    }

    setShowEditPhotoModal(false);
    setPhotoToEdit(null);
  };

  // Lightbox Viewer Index
  const openLocationInMaps = (locationStr, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!locationStr) return;
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationStr)}`;
    window.open(url, '_blank');
  };

  const [lightboxIndex, setLightboxIndex] = useState(null);

  // Booking Modal State
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [bookingDate, setBookingDate] = useState('');
  const [visitorsCount, setVisitorsCount] = useState(1);
  const [includeStay, setIncludeStay] = useState(false);
  const [selectedAccommodation, setSelectedAccommodation] = useState('');
  const [selectedRoomsCount, setSelectedRoomsCount] = useState(1);
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);

  // Live Slot Availability State
  const [existingFarmBookings, setExistingFarmBookings] = useState([]);
  const DAILY_MAX_CAPACITY = 30;

  // Verified Customer Reviews State
  const [reviewsList, setReviewsList] = useState([]);
  const [showAddReviewModal, setShowAddReviewModal] = useState(false);
  const [newReviewForm, setNewReviewForm] = useState({ rating: 5, comment: '', photoUrl: '' });

  const leafletMapContainerRef = useRef(null);
  const leafletMapInstanceRef = useRef(null);
  const farmMarkerRef = useRef(null);

  const isFarmOwner = Boolean(
    user && farm && userProfile?.role === 'vendor' && (
      (farm.vendorId && String(farm.vendorId) === String(user.uid)) ||
      (farm.vendorEmail && user.email && farm.vendorEmail.toLowerCase() === user.email.toLowerCase()) ||
      (farm.vendorName && userProfile?.displayName && farm.vendorName.trim().toLowerCase() === userProfile.displayName.trim().toLowerCase()) ||
      (userProfile?.shops && userProfile.shops.some(s => s.shopName && farm.farmName && s.shopName.trim().toLowerCase() === farm.farmName.trim().toLowerCase()))
    )
  );

  const isOwner = isFarmOwner;

  // Fetch Farm data from PostgreSQL API
  useEffect(() => {
    window.scrollTo(0, 0);
    const fetchFarm = async () => {
      try {
        const data = await api.getFarms();
        let matchedFarm = null;
        let matchedId = id;

        if (Array.isArray(data)) {
          const farmKey = data.find(item => {
            const slug = getFarmSlug(item);
            return item.id === id || slug === id || id.includes(slug) || slug.includes(id);
          });
          if (farmKey) {
            matchedFarm = farmKey;
            matchedId = farmKey.id;
          }
        }

        if (matchedFarm) {
          const rawCrops = matchedFarm.crops || [];
          const rawFruits = matchedFarm.fruits || [];
          const cleanedCrops = rawCrops.filter(c => !/strawberr/i.test(c));
          const cleanedFruits = [
            ...rawFruits,
            ...rawCrops.filter(c => /strawberr/i.test(c))
          ].filter((v, i, a) => a.indexOf(v) === i);

          const fullFarm = {
            ...matchedFarm,
            farmName: matchedFarm.name || matchedFarm.farmName,
            costPerPerson: matchedFarm.pricePerPerson || matchedFarm.costPerPerson || 0,
            crops: cleanedCrops,
            cropPhotos: matchedFarm.cropPhotos || [],
            fruits: cleanedFruits,
            livestock: matchedFarm.livestock || [],
            livestockPhotos: matchedFarm.livestockPhotos || [],
            accommodations: matchedFarm.accommodations || [],
            accommodationPhotos: matchedFarm.accommodationPhotos || [],
            kidsActivities: matchedFarm.kidsActivities || [],
            farmProducts: matchedFarm.farmProducts || [],
            gallery: matchedFarm.gallery || [],
            amenities: matchedFarm.amenities || []
          };
          setFarm(fullFarm);
          setEditForm({
            farmName: fullFarm.farmName || '',
            location: fullFarm.location || '',
            description: fullFarm.description || '',
            socialLinks: fullFarm.socialLinks || { instagram: '', facebook: '', youtube: '', whatsapp: '', website: '' },
            costPerPerson: fullFarm.costPerPerson || 0,
            costType: (!fullFarm.costPerPerson || Number(fullFarm.costPerPerson) === 0) ? 'free' : 'payable',
            image: fullFarm.image || '',
            crops: [...fullFarm.crops],
            cropPhotos: [...fullFarm.cropPhotos],
            fruits: [...fullFarm.fruits],
            livestock: [...fullFarm.livestock],
            livestockPhotos: [...fullFarm.livestockPhotos],
            accommodations: [...(fullFarm.accommodations || [])],
            accommodationPhotos: [...(fullFarm.accommodationPhotos || [])],
            kidsActivities: [...(fullFarm.kidsActivities || [])],
            farmProducts: [...fullFarm.farmProducts],
            gallery: [...fullFarm.gallery],
            amenities: [...fullFarm.amenities]
          });
        }
      } catch (err) {
        console.error('Failed to load farm details:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchFarm();
  }, [id]);

  // Fetch Existing Bookings for Live Slot Availability
  useEffect(() => {
    if (!farm?.id) return;
    const fetchBookings = async () => {
      try {
        const data = await api.getFarmBookings();
        if (Array.isArray(data)) {
          const farmBookings = data.filter(b => 
            (b.farmId && farm.id && String(b.farmId) === String(farm.id)) ||
            (b.farm_id && farm.id && String(b.farm_id) === String(farm.id)) ||
            (b.farmName && farm.farmName && b.farmName.trim().toLowerCase() === farm.farmName.trim().toLowerCase()) ||
            (b.farmName && farm.name && b.farmName.trim().toLowerCase() === farm.name.trim().toLowerCase())
          );
          setExistingFarmBookings(farmBookings);
        }
      } catch (err) {
        console.error('Error fetching farm bookings:', err);
      }
    };
    fetchBookings();
  }, [farm?.id, farm?.farmName]);

  // Fetch Customer Reviews for this Farm
  const fetchReviews = async () => {
    if (!farm?.id) return;
    try {
      const data = await api.getFarmReviews(farm.id);
      setReviewsList(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching farm reviews:', err);
    }
  };

  useEffect(() => {
    fetchReviews();
  }, [farm?.id]);

  // Live Slot Availability Calculation
  const getBookedSlotsForDate = (dateStr) => {
    if (!dateStr) return 0;
    return existingFarmBookings
      .filter(b => b.date === dateStr && b.status !== 'cancelled')
      .reduce((sum, b) => sum + (Number(b.visitorsCount) || 1), 0);
  };

  const bookedCountForDate = bookingDate ? getBookedSlotsForDate(bookingDate) : 0;
  const availableSlotsForDate = DAILY_MAX_CAPACITY - bookedCountForDate;
  const isFullyBooked = bookingDate ? availableSlotsForDate <= 0 : false;

  // Aggregate Customer Star Rating Calculation
  const getAverageStarRating = () => {
    if (reviewsList.length === 0) return farm?.rating || 4.9;
    const total = reviewsList.reduce((sum, r) => sum + (Number(r.rating) || 5), 0);
    return (total / reviewsList.length).toFixed(1);
  };

  const displayRating = getAverageStarRating();

  // Submit Verified Customer Review
  const handleSaveCustomerReview = async (e) => {
    if (e) e.preventDefault();
    if (!user) {
      navigate('/auth?redirect=visit-farms');
      return;
    }
    if (isFarmOwner) {
      alert("As the farm owner, you cannot review your own farm.");
      setShowAddReviewModal(false);
      return;
    }
    if (!newReviewForm.comment.trim()) {
      alert("Please write a review comment.");
      return;
    }
    try {
      const reviewData = {
        farmId: farm.id,
        userId: user.uid,
        userName: userProfile?.displayName || user.displayName || 'Verified Visitor',
        userPhoto: user.photoURL || '',
        rating: Number(newReviewForm.rating) || 5,
        comment: newReviewForm.comment.trim(),
        photoUrl: newReviewForm.photoUrl.trim()
      };
      await api.createFarmReview(reviewData);
      setShowAddReviewModal(false);
      setNewReviewForm({ rating: 5, comment: '', photoUrl: '' });
      fetchReviews();
    } catch (err) {
      console.error('Failed to submit customer review:', err);
      alert('Failed to submit review: ' + err.message);
    }
  };

  // Vendor / Owner / Admin delete customer review
  const handleDeleteReview = async (reviewId) => {
    if (!farm?.id || !reviewId) return;
    const confirmDelete = window.confirm("Are you sure you want to delete this customer review?");
    if (!confirmDelete) return;

    try {
      await api.deleteFarmReview(reviewId);
      fetchReviews();
    } catch (err) {
      console.error("Failed to delete customer review:", err);
      alert("Error deleting review: " + err.message);
    }
  };

  // Leaflet Interactive Pin Map Initialization
  useEffect(() => {
    if (!farm || !leafletMapContainerRef.current) return;

    if (leafletMapInstanceRef.current) {
      leafletMapInstanceRef.current.remove();
      leafletMapInstanceRef.current = null;
    }

    if (window.L) {
      const defaultLat = 17.9237;
      const defaultLng = 73.6586;
      const currentCoords = farmMapCoords || { lat: defaultLat, lng: defaultLng };

      const map = window.L.map(leafletMapContainerRef.current, {
        center: [currentCoords.lat, currentCoords.lng],
        zoom: 13,
        zoomControl: true
      });

      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);

      const pinHtml = `
        <div class="instamart-marker-container">
          <div class="instamart-marker-shadow"></div>
          <div class="instamart-marker-ground-dot"></div>
          <div class="instamart-marker-pin">
            <div class="instamart-marker-inner-dot"></div>
          </div>
        </div>
      `;
      const customIcon = window.L.divIcon({
        html: pinHtml,
        className: 'custom-leaflet-marker',
        iconSize: [40, 40],
        iconAnchor: [20, 20]
      });

      const marker = window.L.marker([currentCoords.lat, currentCoords.lng], {
        icon: customIcon,
        draggable: isEditing
      }).addTo(map);

      if (isEditing) {
        marker.on('dragend', async (e) => {
          const { lat, lng } = e.target.getLatLng();
          setFarmMapCoords({ lat, lng });
          handleReverseGeocode(lat, lng);
        });

        map.on('click', async (e) => {
          const { lat, lng } = e.latlng;
          marker.setLatLng([lat, lng]);
          setFarmMapCoords({ lat, lng });
          handleReverseGeocode(lat, lng);
        });
      } else {
        marker.bindPopup(`<b>${farm.farmName}</b><br/>${farm.location}`).openPopup();
      }

      leafletMapInstanceRef.current = map;
      farmMarkerRef.current = marker;
    }
  }, [farm, isEditing, farmMapCoords]);

  // Geocoding Helpers for Location Pinning in Edit Mode
  const handleReverseGeocode = async (lat, lng) => {
    try {
      const geo = await reverseGeocodePrecise(lat, lng);
      if (geo && geo.street) {
        const fullAddr = [geo.street, geo.city, geo.state].filter(Boolean).join(', ');
        setEditForm(prev => ({ ...prev, location: fullAddr }));
      }
    } catch (err) {
      console.error('Reverse geocode error:', err);
    }
  };

  const handleDetectFarmLocation = async () => {
    setDetectingFarmLocation(true);
    try {
      const pos = await getPreciseCurrentPosition({ targetAccuracyMeters: 40, maxWaitMs: 6500 });
      const { latitude, longitude } = pos;
      setFarmMapCoords({ lat: latitude, lng: longitude });
      if (leafletMapInstanceRef.current && farmMarkerRef.current) {
        leafletMapInstanceRef.current.setView([latitude, longitude], 16);
        farmMarkerRef.current.setLatLng([latitude, longitude]);
      }
      await handleReverseGeocode(latitude, longitude);
    } catch (err) {
      alert('Could not get GPS location: ' + err.message);
    } finally {
      setDetectingFarmLocation(false);
    }
  };

  const handleLocateFarmAddress = async () => {
    if (!editForm.location || !editForm.location.trim()) {
      alert('Please enter a location address first.');
      return;
    }
    try {
      const results = await forwardGeocodeAddress(editForm.location);
      if (results && results.length > 0) {
        const lat = results[0].lat;
        const lng = results[0].lng;
        setFarmMapCoords({ lat, lng });
        if (leafletMapInstanceRef.current && farmMarkerRef.current) {
          leafletMapInstanceRef.current.setView([lat, lng], 15);
          farmMarkerRef.current.setLatLng([lat, lng]);
        }
      } else {
        alert('Could not locate address on map.');
      }
    } catch (err) {
      console.error('Geocode search error:', err);
    }
  };

  // Save All Farm Live Changes to PostgreSQL
  const handleSaveAllFarmChanges = async () => {
    if (!farm || !editForm) return;
    setSavingChanges(true);
    try {
      const isFree = editForm.costType === 'free';
      const finalCost = isFree ? 0 : (Number(editForm.costPerPerson) || 0);

      const updatedFarmData = {
        ...farm,
        id: farm.id,
        name: editForm.farmName.trim(),
        farmName: editForm.farmName.trim(),
        location: editForm.location.trim(),
        description: editForm.description.trim(),
        costPerPerson: finalCost,
        pricePerPerson: finalCost,
        costType: isFree ? 'free' : 'payable',
        image: editForm.image.trim() || farm.image,
        vendorId: farm.vendorId || farm.ownerId || user?.uid || 'vendor-1',
        vendorName: farm.vendorName || userProfile?.displayName || user?.displayName || 'Vendor',
        vendorEmail: farm.vendorEmail || user?.email || '',
        socialLinks: editForm.socialLinks || { instagram: '', facebook: '', youtube: '', whatsapp: '', website: '' },
        crops: editForm.crops || [],
        fruits: editForm.fruits || [],
        livestock: editForm.livestock || [],
        kidsActivities: editForm.kidsActivities || [],
        accommodations: editForm.accommodations || [],
        cropPhotos: editForm.cropPhotos || [],
        livestockPhotos: editForm.livestockPhotos || [],
        kidsPhotos: editForm.kidsPhotos || [],
        accommodationPhotos: editForm.accommodationPhotos || [],
        farmProducts: editForm.farmProducts || [],
        gallery: editForm.gallery || [],
        amenities: editForm.amenities || [],
        updatedAt: new Date().toISOString()
      };

      await api.saveFarm(updatedFarmData);
      setFarm(updatedFarmData);
      setIsEditing(false);
      setShowSaveSuccessModal(true);
    } catch (err) {
      console.error('Failed to save farm changes:', err);
      alert('Error saving farm changes: ' + err.message);
    } finally {
      setSavingChanges(false);
    }
  };

  // Add Photo to specific section / gallery with immediate backend persistence
  const handleSaveNewPhoto = async (e) => {
    e.preventDefault();
    if (!newPhoto.url.trim()) {
      alert('Please enter or upload a photo URL.');
      return;
    }
    const targetKey = photoSectionTarget === 'crops' ? 'cropPhotos'
      : photoSectionTarget === 'livestock' ? 'livestockPhotos'
        : photoSectionTarget === 'kids' ? 'kidsPhotos'
          : photoSectionTarget === 'stay' || photoSectionTarget === 'accommodation' ? 'accommodationPhotos'
            : 'gallery';

    const defaultCap = photoSectionTarget === 'crops' ? 'Fresh Crop Harvest'
      : photoSectionTarget === 'livestock' ? 'Farm Animal'
        : photoSectionTarget === 'kids' ? 'Kids Activity'
          : photoSectionTarget === 'stay' || photoSectionTarget === 'accommodation' ? 'Eco Farm Stay'
            : 'Farm View';

    const photoObj = {
      id: `${photoSectionTarget[0]}-${Date.now()}`,
      url: newPhoto.url.trim(),
      caption: newPhoto.caption.trim() || defaultCap
    };

    const currentList = editForm?.[targetKey] || farm?.[targetKey] || [];
    const updatedList = [...currentList, photoObj];

    setEditForm(prev => ({ ...prev, [targetKey]: updatedList }));
    setFarm(prev => prev ? ({ ...prev, [targetKey]: updatedList }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, [targetKey]: updatedList });
      } catch (err) {
        console.error(`Failed to save ${targetKey} photo:`, err);
      }
    }

    setShowAddPhotoModal(false);
    setNewPhoto({ url: '', caption: '' });
  };

  const handleRemoveCropPhoto = async (photoId) => {
    const current = editForm?.cropPhotos || farm?.cropPhotos || [];
    const updated = current.filter((p, i) => p.id !== photoId && i !== photoId && p.url !== photoId);
    setEditForm(prev => ({ ...prev, cropPhotos: updated }));
    setFarm(prev => prev ? ({ ...prev, cropPhotos: updated }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, cropPhotos: updated });
      } catch (err) {
        console.error('Failed to remove crop photo:', err);
      }
    }
  };

  const handleRemoveLivestockPhoto = async (photoId) => {
    const current = editForm?.livestockPhotos || farm?.livestockPhotos || [];
    const updated = current.filter((p, i) => p.id !== photoId && i !== photoId && p.url !== photoId);
    setEditForm(prev => ({ ...prev, livestockPhotos: updated }));
    setFarm(prev => prev ? ({ ...prev, livestockPhotos: updated }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, livestockPhotos: updated });
      } catch (err) {
        console.error('Failed to remove livestock photo:', err);
      }
    }
  };

  const handleRemoveKidsPhoto = async (photoId) => {
    const current = editForm?.kidsPhotos || farm?.kidsPhotos || [];
    const updated = current.filter((p, i) => p.id !== photoId && i !== photoId && p.url !== photoId);
    setEditForm(prev => ({ ...prev, kidsPhotos: updated }));
    setFarm(prev => prev ? ({ ...prev, kidsPhotos: updated }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, kidsPhotos: updated });
      } catch (err) {
        console.error('Failed to remove kids photo:', err);
      }
    }
  };

  const handleRemoveAccommodationPhoto = async (photoId) => {
    const current = editForm?.accommodationPhotos || farm?.accommodationPhotos || [];
    const updated = current.filter((p, i) => p.id !== photoId && i !== photoId && p.url !== photoId);
    setEditForm(prev => ({ ...prev, accommodationPhotos: updated }));
    setFarm(prev => prev ? ({ ...prev, accommodationPhotos: updated }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, accommodationPhotos: updated });
      } catch (err) {
        console.error('Failed to remove accommodation photo:', err);
      }
    }
  };

  const handleRemoveGalleryPhoto = async (photoId) => {
    const currentGallery = editForm?.gallery || farm?.gallery || [];
    const updatedGallery = currentGallery.filter((p, i) => p.id !== photoId && i !== photoId);

    setEditForm(prev => ({ ...prev, gallery: updatedGallery }));
    setFarm(prev => prev ? ({ ...prev, gallery: updatedGallery }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, gallery: updatedGallery });
      } catch (err) {
        console.error('Failed to remove gallery photo:', err);
      }
    }
  };

  const handleSetCoverPhoto = async (photoUrl) => {
    setEditForm(prev => ({ ...prev, image: photoUrl }));
    setFarm(prev => prev ? ({ ...prev, image: photoUrl }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, image: photoUrl });
      } catch (err) {
        console.error('Failed to save cover photo:', err);
      }
    }
    alert('Photo set as main banner cover!');
  };

  // Add Item Helpers in Edit Mode
  const handleAddCropItem = () => {
    if (!newCrop.trim()) return;
    setEditForm(prev => ({ ...prev, crops: [...prev.crops, newCrop.trim()] }));
    setNewCrop('');
  };

  const handleRemoveCropItem = (idx) => {
    setEditForm(prev => ({ ...prev, crops: prev.crops.filter((_, i) => i !== idx) }));
  };

  const handleAddFruitItem = () => {
    if (!newFruit.trim()) return;
    setEditForm(prev => ({ ...prev, fruits: [...prev.fruits, newFruit.trim()] }));
    setNewFruit('');
  };

  const handleRemoveFruitItem = (idx) => {
    setEditForm(prev => ({ ...prev, fruits: prev.fruits.filter((_, i) => i !== idx) }));
  };

  const INITIAL_CROPS = ['Cherry Tomatoes', 'Sweet Corn', 'Spinach', 'Carrots', 'Capsicum'];
  const EXTRA_CROPS = ['Broccoli', 'Whole Wheat', 'Red Onions', 'Potatoes', 'Herbs', 'Lettuce', 'Cabbage', 'Radish'];

  const INITIAL_FRUITS = ['Strawberries', 'Mango Orchards', 'Guava Groves', 'Papaya', 'Apple Trees', 'Banana Plantation'];
  const EXTRA_FRUITS = ['Pomegranate', 'Orange Groves', 'Coconut Palms', 'Dragonfruit', 'Custard Apple', 'Pineapple', 'Lemon Trees', 'Jackfruit'];

  const INITIAL_LIVESTOCK = ['Pure Gir Cows', 'Goats & Sheep', 'Free-Range Poultry', 'Rabbits & Ducks', 'Honey Bees'];
  const EXTRA_LIVESTOCK = ['Buffaloes', 'Horses & Ponies', 'Fish Ponds', 'Turkeys', 'Geese', 'Quails', 'Dairy Cattle'];

  const INITIAL_KIDS_ACTIVITIES = ['Pottery Making Workshop', 'Petting Zoo & Feeding', 'Mini Tractor Rides', 'Child Playground & Swings', 'Adventure Obstacle Course'];
  const EXTRA_KIDS_ACTIVITIES = ['Fruit Picking For Kids', 'Paper Craft & Origami', 'Clay Modeling', 'Nature Treasure Hunt', 'Butterfly Garden Tour', 'Mud Play Area', 'Kids Camping Tent'];

  const INITIAL_ACCOMMODATIONS = ['Farmhouse Rooms', 'Rustic Mud Huts', 'Camping Tents', 'Treehouse Stays', 'Shaded Hammocks'];
  const EXTRA_ACCOMMODATIONS = ['Luxury Villas', 'Wooden Cottages', 'Dormitory Stays', 'Glamping Pods', 'Caravan Parking'];

  const [showMoreCrops, setShowMoreCrops] = useState(false);
  const [showMoreFruits, setShowMoreFruits] = useState(false);
  const [showMoreLivestock, setShowMoreLivestock] = useState(false);
  const [showMoreKids, setShowMoreKids] = useState(false);
  const [showMoreAccommodations, setShowMoreAccommodations] = useState(false);

  const handleToggleCropChip = async (cropName) => {
    if (!editForm) return;
    const current = editForm.crops || [];
    const exists = current.some(c => c.toLowerCase() === cropName.toLowerCase());
    const updated = exists
      ? current.filter(c => c.toLowerCase() !== cropName.toLowerCase())
      : [...current, cropName];

    setEditForm(prev => ({ ...prev, crops: updated }));
    setFarm(prev => prev ? ({ ...prev, crops: updated }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, crops: updated });
      } catch (err) {
        console.error('Failed to toggle crop chip:', err);
      }
    }
  };

  const handleToggleFruitChip = async (fruitName) => {
    if (!editForm) return;
    const current = editForm.fruits || [];
    const exists = current.some(f => f.toLowerCase() === fruitName.toLowerCase());
    const updated = exists
      ? current.filter(f => f.toLowerCase() !== fruitName.toLowerCase())
      : [...current, fruitName];

    setEditForm(prev => ({ ...prev, fruits: updated }));
    setFarm(prev => prev ? ({ ...prev, fruits: updated }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, fruits: updated });
      } catch (err) {
        console.error('Failed to toggle fruit chip:', err);
      }
    }
  };

  const handleToggleAnimalChip = async (animalName) => {
    if (!editForm) return;
    const current = editForm.livestock || [];
    const exists = current.some(a => a.toLowerCase() === animalName.toLowerCase());
    const updated = exists
      ? current.filter(a => a.toLowerCase() !== animalName.toLowerCase())
      : [...current, animalName];

    setEditForm(prev => ({ ...prev, livestock: updated }));
    setFarm(prev => prev ? ({ ...prev, livestock: updated }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, livestock: updated });
      } catch (err) {
        console.error('Failed to toggle animal chip:', err);
      }
    }
  };

  const handleAddAnimalItem = () => {
    if (!newAnimal.trim()) return;
    setEditForm(prev => ({ ...prev, livestock: [...prev.livestock, newAnimal.trim()] }));
    setNewAnimal('');
  };

  const handleRemoveAnimalItem = (idx) => {
    setEditForm(prev => ({ ...prev, livestock: prev.livestock.filter((_, i) => i !== idx) }));
  };

  const handleToggleKidsChip = async (actName) => {
    if (!editForm) return;
    const currentRaw = editForm.kidsActivities || [];
    const current = Array.isArray(currentRaw) ? currentRaw : (typeof currentRaw === 'string' ? currentRaw.split(',').map(a => a.trim()).filter(Boolean) : []);
    const exists = current.some(a => a.toLowerCase() === actName.toLowerCase());
    const updated = exists
      ? current.filter(a => a.toLowerCase() !== actName.toLowerCase())
      : [...current, actName];

    setEditForm(prev => ({ ...prev, kidsActivities: updated }));
    setFarm(prev => prev ? ({ ...prev, kidsActivities: updated }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, kidsActivities: updated });
      } catch (err) {
        console.error('Failed to toggle kids activity chip:', err);
      }
    }
  };

  const handleAddKidsItem = () => {
    if (!newKidsActivity.trim()) return;
    const currentRaw = editForm?.kidsActivities || [];
    const current = Array.isArray(currentRaw) ? currentRaw : (typeof currentRaw === 'string' ? currentRaw.split(',').map(a => a.trim()).filter(Boolean) : []);
    const updated = [...current, newKidsActivity.trim()];
    setEditForm(prev => ({ ...prev, kidsActivities: updated }));
    setNewKidsActivity('');
  };

  const handleRemoveKidsItem = (idx) => {
    const currentRaw = editForm?.kidsActivities || [];
    const current = Array.isArray(currentRaw) ? currentRaw : (typeof currentRaw === 'string' ? currentRaw.split(',').map(a => a.trim()).filter(Boolean) : []);
    setEditForm(prev => ({ ...prev, kidsActivities: current.filter((_, i) => i !== idx) }));
  };

  const handleEditProductClick = (product) => {
    setEditingProductId(product.id);
    const cat = product.category || 'Vegetables';
    const subCatList = SUB_CATEGORIES_MAP[cat] || SUB_CATEGORIES_MAP['Vegetables'];
    const isDeliv = product.isDeliverable !== false && product.fulfillmentType !== 'non_deliverable';
    setNewProduct({
      name: product.name || '',
      category: cat,
      subCategory: product.subCategory || subCatList[0] || '',
      price: product.price || '',
      quantity: product.quantity || '1',
      unit: product.rawUnit || product.unit || 'kg',
      image: product.image || '',
      isDeliverable: isDeliv,
      fulfillmentType: isDeliv ? 'deliverable' : 'non_deliverable'
    });
    setShowAddProductModal(true);
  };

  const handleSaveNewProduct = async (e) => {
    if (e) e.preventDefault();
    if (!newProduct.name.trim() || !newProduct.price) {
      alert('Please enter product name and price.');
      return;
    }

    let updatedProducts = [];
    const currentProducts = editForm?.farmProducts || farm?.farmProducts || [];
    const qtyStr = newProduct.quantity?.trim();
    const unitStr = newProduct.unit?.trim() || 'kg';
    const displayUnit = qtyStr ? `${qtyStr} ${unitStr}` : unitStr;
    const isDeliverable = newProduct.isDeliverable !== false && newProduct.fulfillmentType !== 'non_deliverable';
    const fulfillmentType = isDeliverable ? 'deliverable' : 'non_deliverable';

    if (editingProductId) {
      updatedProducts = currentProducts.map(p =>
        p.id === editingProductId
          ? {
            ...p,
            name: newProduct.name.trim(),
            category: newProduct.category.trim() || 'Vegetables',
            subCategory: newProduct.subCategory?.trim() || '',
            price: Number(newProduct.price) || 0,
            quantity: qtyStr || '1',
            unit: displayUnit,
            rawUnit: unitStr,
            image: newProduct.image.trim() || 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?w=400&q=80',
            isDeliverable,
            fulfillmentType
          }
          : p
      );
      setEditingProductId(null);
    } else {
      const prodObj = {
        id: `fp-${Date.now()}`,
        name: newProduct.name.trim(),
        category: newProduct.category.trim() || 'Vegetables',
        subCategory: newProduct.subCategory?.trim() || '',
        price: Number(newProduct.price) || 100,
        quantity: qtyStr || '1',
        unit: displayUnit,
        rawUnit: unitStr,
        image: newProduct.image.trim() || 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?w=400&q=80',
        vendor: farm?.farmName || 'Farm Direct',
        isDeliverable,
        fulfillmentType
      };
      updatedProducts = [...currentProducts, prodObj];
    }

    setEditForm(prev => ({ ...prev, farmProducts: updatedProducts }));
    setFarm(prev => prev ? ({ ...prev, farmProducts: updatedProducts }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, farmProducts: updatedProducts });
      } catch (err) {
        console.error('Failed to save farm product:', err);
      }
    }

    setShowAddProductModal(false);
    setNewProduct({ name: '', category: 'Vegetables', subCategory: 'Fresh Spinach', price: '', quantity: '1', unit: 'kg', image: '', isDeliverable: true, fulfillmentType: 'deliverable' });
  };

  const handleRemoveProductItem = async (prodId) => {
    const currentProducts = editForm?.farmProducts || farm?.farmProducts || [];
    const updatedProducts = currentProducts.filter(p => p.id !== prodId);

    setEditForm(prev => ({ ...prev, farmProducts: updatedProducts }));
    setFarm(prev => prev ? ({ ...prev, farmProducts: updatedProducts }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, farmProducts: updatedProducts });
      } catch (err) {
        console.error('Failed to remove farm product:', err);
      }
    }
  };

  const handleEditAccClick = (acc) => {
    setEditingAccId(acc.id || `acc-${Date.now()}`);
    setNewAcc({
      title: acc.title || '',
      price: acc.price || '',
      desc: acc.desc || '',
      icon: acc.icon || 'house',
      roomQuantity: acc.roomQuantity || '1 Room',
      roomCapacity: acc.roomCapacity || '2 Persons'
    });
    setManualStayTitleInput('');
    setShowAddAccModal(true);
  };

  const handleSaveNewAcc = async (e) => {
    e.preventDefault();
    if (!newAcc.title.trim()) return;

    let updatedAccs = [];
    const currentAccs = editForm?.accommodations || farm?.accommodations || [];

    if (editingAccId) {
      updatedAccs = currentAccs.map(a =>
        (a.id === editingAccId)
          ? {
            ...a,
            title: newAcc.title.trim(),
            price: newAcc.price.trim() || '',
            desc: newAcc.desc.trim(),
            roomQuantity: newAcc.roomQuantity.trim() || '1 Room',
            roomCapacity: newAcc.roomCapacity.trim() || '2 Persons'
          }
          : a
      );
    } else {
      const accObj = {
        id: `acc-${Date.now()}`,
        title: newAcc.title.trim(),
        price: newAcc.price.trim() || '',
        desc: newAcc.desc.trim() || 'Comfortable stay experience at the farm.',
        icon: newAcc.icon || 'house',
        roomQuantity: newAcc.roomQuantity.trim() || '1 Room',
        roomCapacity: newAcc.roomCapacity.trim() || '2 Persons'
      };
      updatedAccs = [...currentAccs, accObj];
    }

    setEditForm(prev => ({ ...prev, accommodations: updatedAccs }));
    setFarm(prev => prev ? ({ ...prev, accommodations: updatedAccs }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, accommodations: updatedAccs });
      } catch (err) {
        console.error('Failed to save accommodations:', err);
      }
    }

    setShowAddAccModal(false);
    setEditingAccId(null);
    setManualStayTitleInput('');
    setNewAcc({ title: '', price: '', desc: '', icon: 'house', roomQuantity: '1 Room', roomCapacity: '2 Persons' });
  };

  const handleRemoveAccItem = async (accId) => {
    const currentAccs = editForm?.accommodations || farm?.accommodations || [];
    const updatedAccs = currentAccs.filter(a => a.id !== accId);

    setEditForm(prev => ({ ...prev, accommodations: updatedAccs }));
    setFarm(prev => prev ? ({ ...prev, accommodations: updatedAccs }) : prev);

    if (farm) {
      try {
        await api.saveFarm({ ...farm, accommodations: updatedAccs });
      } catch (err) {
        console.error('Failed to remove accommodation:', err);
      }
    }
  };

  // Submit Booking
  const handleConfirmBooking = async (e) => {
    e.preventDefault();
    if (!bookingDate) {
      alert('Please select a visit date.');
      return;
    }

    if (!user) {
      navigate('/auth?redirect=visit-farms');
      return;
    }

    if (includeStay) {
      const accList = farm.accommodations && farm.accommodations.length > 0 ? farm.accommodations : [];
      const selectedAccObj = accList.find(a => a.title === selectedAccommodation) || accList[0];
      const maxRooms = Math.max(1, parseInt(String(selectedAccObj?.roomQuantity || '').replace(/[^0-9]/g, '')) || 1);
      
      const normTarget = bookingDate.slice(0, 10);
      const clean = (t) => (t || '').toLowerCase().replace(/\(.*?\)/g, '').trim();
      const cleanTargetAcc = clean(selectedAccObj?.title);

      const bookedRooms = existingFarmBookings
        .filter(b => {
          if (b.status === 'cancelled') return false;
          const bDate = (b.date || b.visitDate || '').slice(0, 10);
          if (bDate !== normTarget) return false;
          if (!b.includeStay && b.include_stay !== true) return false;
          const bTitle = clean(b.accommodationTitle || b.accommodation_title);
          return !cleanTargetAcc || !bTitle || bTitle === cleanTargetAcc || bTitle.includes(cleanTargetAcc) || cleanTargetAcc.includes(bTitle);
        })
        .reduce((sum, b) => sum + Number(b.roomsBooked || b.rooms_booked || 1), 0);

      const availableRooms = Math.max(0, maxRooms - bookedRooms);
      if (availableRooms <= 0 || Number(selectedRoomsCount) > availableRooms) {
        alert(`Rooms are unavailable on this day (${bookingDate}). Please choose another date or select 'No Stay (Day Visit Only)'.`);
        return;
      }
    }

    setSubmittingBooking(true);
    try {
      const accList = farm.accommodations && farm.accommodations.length > 0 ? farm.accommodations : [];
      const selectedAccObj = accList.find(a => a.title === selectedAccommodation) || accList[0];
      const selectedAccPrice = includeStay
        ? (selectedAccObj ? (parseFloat(String(selectedAccObj.price || '').replace(/[^0-9.]/g, '')) || 0) : (Number(farm.accommodationPrice) || 0))
        : 0;
      const admissionCost = isFree ? 0 : Number(farm.costPerPerson) * Number(visitorsCount);
      const stayCost = includeStay ? (selectedAccPrice * Number(selectedRoomsCount)) : 0;
      const totalAmount = admissionCost + stayCost;

      const bookingData = {
        farmId: farm.id,
        farmName: farm.farmName,
        location: farm.location,
        farmImage: farm.image || '',
        vendorId: farm.vendorId || 'vendor-default',
        vendorName: farm.vendorName || 'Farm Owner',
        customerId: user.uid,
        customerName: userProfile?.displayName || user?.displayName || 'Customer',
        customerEmail: user.email || '',
        date: bookingDate,
        visitorsCount: Number(visitorsCount),
        costPerPerson: Number(farm.costPerPerson) || 0,
        includeStay,
        accommodationTitle: includeStay ? (selectedAccObj?.title || 'Selected Stay') : 'No Stay',
        roomsBooked: includeStay ? Number(selectedRoomsCount) : 0,
        accommodationPrice: selectedAccPrice,
        stayCost,
        totalAmount,
        isFree: isFree && stayCost === 0,
      };

      if (isFree) {
        // Free farms: confirm immediately without checkout
        await api.createFarmBooking({
          ...bookingData,
          status: 'confirmed',
          paymentMethod: 'Free Entry'
        });

        setBookingSuccess(true);
        setTimeout(() => {
          setBookingSuccess(false);
          setShowBookingModal(false);
          setBookingDate('');
          setVisitorsCount(1);
        }, 2500);
      } else {
        // Payable farms: go to checkout page
        sessionStorage.setItem('pendingFarmBooking', JSON.stringify(bookingData));
        setShowBookingModal(false);
        navigate('/farm-checkout');
      }
    } catch (err) {
      console.error('Failed to place booking:', err);
      alert('Error placing booking: ' + err.message);
    } finally {
      setSubmittingBooking(false);
    }
  };


  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-emerald-100 border-t-emerald-650"></div>
        <p className="mt-4 text-emerald-800 font-semibold animate-pulse text-xs uppercase tracking-wider font-headings">Loading Farm Page...</p>
      </div>
    );
  }

  if (!farm || !editForm) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] max-w-md mx-auto text-center px-4">
        <div className="w-16 h-16 rounded-3xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mb-4">
          <Compass size={32} />
        </div>
        <h2 className="text-xl font-bold font-headings text-slate-800 mb-2">Farm Listing Unpublished</h2>
        <p className="text-xs text-slate-500 font-medium mb-6 leading-relaxed">
          This farm listing is currently hidden from public view or awaiting host subscription renewal. Please browse our active agritourism farms.
        </p>
        <button
          onClick={() => navigate('/visit-farms')}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all shadow-md font-headings cursor-pointer"
        >
          Explore Active Farms
        </button>
      </div>
    );
  }

  const toSafeArray = (val) => {
    if (!val) return [];
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') return val.split(',').map(s => s.trim()).filter(Boolean);
    return [];
  };

  const rawActiveCrops = toSafeArray(isEditing ? editForm.crops : farm.crops);
  const rawActiveFruits = toSafeArray(isEditing ? editForm.fruits : farm.fruits);
  const activeCrops = rawActiveCrops.filter(c => !/strawberr/i.test(c));
  const activeFruits = [
    ...rawActiveFruits,
    ...rawActiveCrops.filter(c => /strawberr/i.test(c))
  ].filter((v, i, a) => a.indexOf(v) === i);
  const activeLivestock = toSafeArray(isEditing ? editForm.livestock : farm.livestock);
  const activeKidsActivities = toSafeArray(isEditing ? editForm.kidsActivities : (farm.kidsActivities || []));
  const activeAccommodations = toSafeArray(isEditing ? editForm.accommodations : farm.accommodations);
  const activeFarmProducts = toSafeArray(isEditing ? editForm.farmProducts : farm.farmProducts);
  const activeGallery = toSafeArray((isEditing ? editForm.gallery : farm.gallery) || []);

  const rawCropPhotos = (isEditing ? editForm.cropPhotos : farm.cropPhotos) || [];
  const activeCropPhotos = rawCropPhotos.length > 0
    ? rawCropPhotos
    : activeGallery.filter(g => g.caption?.toLowerCase().includes('crop') || g.caption?.toLowerCase().includes('fruit') || g.caption?.toLowerCase().includes('harvest') || g.caption?.toLowerCase().includes('orchard') || g.caption?.toLowerCase().includes('produce') || g.category === 'crop');

  const rawLivestockPhotos = (isEditing ? editForm.livestockPhotos : farm.livestockPhotos) || [];
  const activeLivestockPhotos = rawLivestockPhotos.length > 0
    ? rawLivestockPhotos
    : activeGallery.filter(g => g.caption?.toLowerCase().includes('cow') || g.caption?.toLowerCase().includes('goat') || g.caption?.toLowerCase().includes('animal') || g.caption?.toLowerCase().includes('livestock') || g.caption?.toLowerCase().includes('poultry') || g.caption?.toLowerCase().includes('bee') || g.caption?.toLowerCase().includes('duck') || g.caption?.toLowerCase().includes('sheep') || g.caption?.toLowerCase().includes('chicken') || g.category === 'livestock');

  const rawKidsPhotos = (isEditing ? editForm.kidsPhotos : farm.kidsPhotos) || [];
  const activeKidsPhotos = rawKidsPhotos.length > 0
    ? rawKidsPhotos
    : activeGallery.filter(g => g.caption?.toLowerCase().includes('kid') || g.caption?.toLowerCase().includes('play') || g.caption?.toLowerCase().includes('child') || g.caption?.toLowerCase().includes('swing') || g.caption?.toLowerCase().includes('toy') || g.caption?.toLowerCase().includes('petting') || g.caption?.toLowerCase().includes('fun') || g.category === 'kids');

  const rawAccommodationPhotos = (isEditing ? editForm.accommodationPhotos : farm.accommodationPhotos) || [];
  const activeAccommodationPhotos = rawAccommodationPhotos.length > 0
    ? rawAccommodationPhotos
    : activeGallery.filter(g => g.caption?.toLowerCase().includes('stay') || g.caption?.toLowerCase().includes('hut') || g.caption?.toLowerCase().includes('tent') || g.caption?.toLowerCase().includes('room') || g.caption?.toLowerCase().includes('cottage') || g.caption?.toLowerCase().includes('villa') || g.category === 'stay');

  // Exclude section-specific photos (Crops, Animals, Kids, Stays) from the main General Farm Gallery
  const generalGalleryPhotos = activeGallery.filter(p => {
    const c = (p.caption || '').toLowerCase();
    const cat = (p.category || '').toLowerCase();

    const isCrop = cat === 'crop' || c.includes('crop') || c.includes('fruit') || c.includes('harvest') || c.includes('orchard') || c.includes('produce');
    const isAnimal = cat === 'livestock' || c.includes('cow') || c.includes('goat') || c.includes('animal') || c.includes('livestock') || c.includes('poultry') || c.includes('bee') || c.includes('duck') || c.includes('sheep') || c.includes('chicken');
    const isKids = cat === 'kids' || c.includes('kid') || c.includes('play') || c.includes('child') || c.includes('swing') || c.includes('toy') || c.includes('petting') || c.includes('fun');
    const isStay = cat === 'stay' || c.includes('stay') || c.includes('hut') || c.includes('tent') || c.includes('room') || c.includes('cottage') || c.includes('villa');

    return !(isCrop || isAnimal || isKids || isStay);
  });
  const isFree = isEditing ? editForm.costType === 'free' : (!farm.costPerPerson || Number(farm.costPerPerson) === 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 min-h-screen">

      {/* ── Owner Action Header Button ── */}
      {isOwner && (
        <div className="mb-4 flex justify-end">
          {isEditing ? (
            <button
              onClick={() => setIsEditing(false)}
              className="bg-slate-700 hover:bg-slate-800 text-white px-5 py-2 rounded-2xl text-xs font-bold font-headings transition-all shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              Exit Editing
            </button>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-2xl text-xs font-bold font-headings transition-all shadow-md active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil size={15} /> Edit Farm Page Live
            </button>
          )}
        </div>
      )}

      {/* ── Breadcrumb Navigation ────────────────────────────────────────── */}
      <nav className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 mb-4 uppercase tracking-wider text-left">
        <Link to="/" className="hover:text-emerald-600 transition-colors">Home</Link>
        <span className="text-slate-300">/</span>
        <span
          onClick={() => {
            if (window.history.length > 1) navigate(-1);
            else navigate('/visit-farms');
          }}
          className="hover:text-emerald-600 transition-colors cursor-pointer"
        >
          Back
        </span>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-bold">{isEditing ? editForm.farmName : farm.farmName}</span>
      </nav>

      {/* ── Hero Farm Banner Showcase ────────────────────────────────────── */}
      <div className="relative rounded-3xl overflow-hidden shadow-2xl bg-slate-900 text-white min-h-[300px] sm:min-h-[360px] flex flex-col justify-end p-6 sm:p-8 text-left group">
        <img
          src={isEditing ? editForm.image : (farm.image || 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=1200&q=80')}
          alt={isEditing ? editForm.farmName : farm.farmName}
          className="absolute inset-0 w-full h-full object-cover opacity-65 group-hover:scale-103 transition-transform duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent"></div>

        <div className="relative z-10 space-y-3 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            {isFree ? (
              <span className="bg-emerald-600/90 text-white px-3.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm border border-emerald-400/40 backdrop-blur-md">
                <Sparkles size={13} className="text-amber-300" /> FREE ENTRY (₦0)
              </span>
            ) : (
              <span className="bg-emerald-600/90 text-white px-3.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wider shadow-sm border border-emerald-400/40 backdrop-blur-md">
                ₦{isEditing ? editForm.costPerPerson : farm.costPerPerson} / GUEST
              </span>
            )}
            <span className="bg-white/10 backdrop-blur-md text-white border border-white/20 px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider shadow-sm">
              🚜 Verified Agritourism Spot
            </span>
            <span className="bg-white/10 backdrop-blur-md text-emerald-300 border border-white/20 px-3.5 py-1.5 rounded-full text-xs font-extrabold flex items-center gap-1.5 shadow-sm font-mono">
              <Clock size={13} className="text-emerald-400" />
              <span>
                Page Updated: {formatUpdatedTime(farm.updatedAt || farm.createdAt) || 'Recently Updated'}
              </span>
            </span>
          </div>

          {/* Editable Title or Display */}
          {isEditing ? (
            <div className="space-y-2.5 bg-black/60 backdrop-blur-md p-3.5 rounded-2xl border border-white/20">
              <label className="text-[10px] text-emerald-400 font-black uppercase tracking-wider">Edit Farm Title</label>
              <input
                type="text"
                value={editForm.farmName}
                onChange={(e) => setEditForm({ ...editForm, farmName: e.target.value })}
                className="w-full px-4 py-2 bg-white text-slate-900 rounded-xl font-bold text-lg outline-none"
                placeholder="Farm Name"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-300 font-bold uppercase">Location Address</label>
                  <input
                    type="text"
                    value={editForm.location}
                    onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                    className="w-full px-3 py-1.5 bg-white text-slate-900 rounded-lg text-xs font-medium outline-none"
                    placeholder="Location Address"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-300 font-bold uppercase block mb-1">Main Cover Photo URL</label>
                  <ImageUploadField
                    value={editForm.image}
                    onChange={(val) => setEditForm({ ...editForm, image: val })}
                    placeholder="https://images.unsplash.com/photo-..."
                    inputClassName="w-full px-3 py-1.5 bg-white text-slate-900 rounded-lg text-xs font-medium outline-none"
                    accentColor="emerald"
                    id="farm-cover-photo-input"
                  />
                </div>
              </div>
            </div>
          ) : (
            <h1 className="text-2xl sm:text-4xl font-black font-headings text-white leading-tight drop-shadow-md">
              {farm.farmName}
            </h1>
          )}

          <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-slate-200">
            <span onClick={(e) => openLocationInMaps(isEditing ? editForm.location : farm.location, e)} className="flex items-center gap-1.5 bg-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-white/15 hover:border-emerald-400 hover:text-emerald-300 transition-all cursor-pointer shadow-xs" title="Click to open location in Google Maps">
              <MapPin size={14} className="text-emerald-400" /> {isEditing ? editForm.location : farm.location} ↗
            </span>
            <span className="flex items-center gap-1.5 bg-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-white/15 shadow-xs">
              <Store size={14} className="text-emerald-400" /> Owner: {farm.vendorName}
            </span>
            <span className="flex items-center gap-1.5 bg-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-white/15 text-amber-300 shadow-xs">
              <Star size={14} className="fill-current" /> {displayRating} ({reviewsList.length} Reviews)
            </span>
          </div>

          {/* Editable Description or Display (Moved ABOVE Social Media Links) */}
          {isEditing ? (
            <div className="bg-black/60 backdrop-blur-md p-3 rounded-2xl border border-white/20">
              <label className="text-[10px] text-emerald-400 font-black uppercase tracking-wider block mb-1">Edit Description</label>
              <textarea
                rows="2"
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                className="w-full px-3 py-2 bg-white text-slate-900 rounded-xl text-xs font-medium outline-none resize-none"
                placeholder="Describe farm experience..."
              ></textarea>
            </div>
          ) : (
            <p className="text-xs sm:text-sm text-slate-200 font-body leading-relaxed max-w-2xl pt-1 italic opacity-95">
              "{farm.description}"
            </p>
          )}

          {/* Customer Social Media Links Bar (Real Icons, Below Description) */}
          {!isEditing && farm.socialLinks && (farm.socialLinks.instagram || farm.socialLinks.facebook || farm.socialLinks.youtube || farm.socialLinks.whatsapp || farm.socialLinks.website) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider font-headings mr-1">Socials:</span>
              {farm.socialLinks.instagram && (
                <a
                  href={farm.socialLinks.instagram.startsWith('http') ? farm.socialLinks.instagram : `https://instagram.com/${farm.socialLinks.instagram.replace('@', '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Instagram"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-emerald-600 text-white border border-white/20 hover:border-emerald-400 backdrop-blur-md flex items-center justify-center shadow-sm hover:scale-110 transition-all cursor-pointer"
                >
                  <Instagram size={16} />
                </a>
              )}
              {farm.socialLinks.facebook && (
                <a
                  href={farm.socialLinks.facebook.startsWith('http') ? farm.socialLinks.facebook : `https://facebook.com/${farm.socialLinks.facebook}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Facebook"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-emerald-600 text-white border border-white/20 hover:border-emerald-400 backdrop-blur-md flex items-center justify-center shadow-sm hover:scale-110 transition-all cursor-pointer"
                >
                  <Facebook size={16} />
                </a>
              )}
              {farm.socialLinks.youtube && (
                <a
                  href={farm.socialLinks.youtube.startsWith('http') ? farm.socialLinks.youtube : `https://youtube.com/${farm.socialLinks.youtube}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="YouTube"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-emerald-600 text-white border border-white/20 hover:border-emerald-400 backdrop-blur-md flex items-center justify-center shadow-sm hover:scale-110 transition-all cursor-pointer"
                >
                  <Youtube size={16} />
                </a>
              )}
              {farm.socialLinks.whatsapp && (
                <a
                  href={farm.socialLinks.whatsapp.startsWith('http') ? farm.socialLinks.whatsapp : `https://wa.me/${farm.socialLinks.whatsapp.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="WhatsApp"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-emerald-600 text-white border border-white/20 hover:border-emerald-400 backdrop-blur-md flex items-center justify-center shadow-sm hover:scale-110 transition-all cursor-pointer"
                >
                  <MessageCircle size={16} />
                </a>
              )}
              {farm.socialLinks.website && (
                <a
                  href={farm.socialLinks.website.startsWith('http') ? farm.socialLinks.website : `https://${farm.socialLinks.website}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Website"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-emerald-600 text-white border border-white/20 hover:border-emerald-400 backdrop-blur-md flex items-center justify-center shadow-sm hover:scale-110 transition-all cursor-pointer"
                >
                  <Globe size={16} />
                </a>
              )}
            </div>
          )}

          {/* Hero Action CTA (Hidden when in Edit Mode) */}
          {!isEditing && (
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                onClick={() => setShowBookingModal(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-7 py-3 rounded-2xl font-bold text-xs font-headings transition-all shadow-xl active:scale-95 flex items-center gap-2 cursor-pointer"
              >
                <Calendar size={16} /> Book Farm Visit Slot
              </button>
              <button
                type="button"
                onClick={() => {
                  const allPhotos = [
                    ...(farm.gallery || []),
                    ...(farm.cropPhotos || []),
                    ...(farm.livestockPhotos || []),
                    ...(farm.accommodationPhotos || []),
                    ...(farm.kidsPhotos || [])
                  ];
                  const fullTourList = allPhotos.map((p, i) => ({
                    src: p.url || p.image || p,
                    title: p.caption || `${farm.farmName} Tour Photo ${i + 1}`,
                    caption: p.caption || ''
                  }));
                  if (fullTourList.length > 0) {
                    openImageModal({
                      src: fullTourList[0].src,
                      title: fullTourList[0].title,
                      gallery: fullTourList,
                      currentIndex: 0
                    });
                  }
                }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-400/40 backdrop-blur-md px-5 py-3 rounded-2xl font-bold text-xs font-headings transition-all flex items-center gap-2 shadow-lg cursor-pointer active:scale-95"
              >
                <Compass size={16} /> ▶ Start Visual Tour
              </button>
              <a
                href={`https://maps.google.com/?q=${encodeURIComponent(farm.farmName + ' ' + farm.location)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-white/20 hover:bg-white/30 text-white border border-white/30 backdrop-blur-md px-5 py-3 rounded-2xl font-bold text-xs font-headings transition-all flex items-center gap-2"
              >
                <Navigation size={16} /> Get Directions
              </a>
            </div>
          )}
        </div>
      </div>

      {/* ── Key Highlights Counter Strip ─────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 mt-5">
        <div className="bg-white/70 backdrop-blur-md border border-white/60 p-4 rounded-3xl text-left shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center flex-shrink-0 font-bold text-lg">
            <Sprout size={20} className="text-emerald-600" />
          </div>
          <div>
            <p className="text-[10px] text-emerald-700 font-black uppercase tracking-wider font-headings">Crops Grown</p>
            <p className="font-extrabold text-slate-800 text-sm font-headings">{activeCrops.length}+ Varieties</p>
          </div>
        </div>

        <div className="bg-white/70 backdrop-blur-md border border-white/60 p-4 rounded-3xl text-left shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center flex-shrink-0 font-bold text-lg">
            <PawPrint size={20} className="text-amber-600" />
          </div>
          <div>
            <p className="text-[10px] text-amber-700 font-black uppercase tracking-wider font-headings">Livestock & Birds</p>
            <p className="font-extrabold text-slate-800 text-sm font-headings">{activeLivestock.length} Types</p>
          </div>
        </div>

        <div className="bg-white/70 backdrop-blur-md border border-white/60 p-4 rounded-3xl text-left shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-600 border border-teal-100 flex items-center justify-center flex-shrink-0 font-bold text-lg">
            <Tent size={20} className="text-teal-600" />
          </div>
          <div>
            <p className="text-[10px] text-teal-700 font-black uppercase tracking-wider font-headings">Stay Options</p>
            <p className="font-extrabold text-slate-800 text-sm font-headings">{activeAccommodations.length} Accommodation Choices</p>
          </div>
        </div>

        {(activeGallery.length > 0 || isEditing) && (
          <div className="bg-white/70 backdrop-blur-md border border-white/60 p-4 rounded-3xl text-left shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center flex-shrink-0 font-bold text-lg">
              <Camera size={20} className="text-indigo-600" />
            </div>
            <div>
              <p className="text-[10px] text-indigo-700 font-black uppercase tracking-wider font-headings">Photo Gallery</p>
              <p className="font-extrabold text-slate-800 text-sm font-headings">{activeGallery.length} Farm Photos</p>
            </div>
          </div>
        )}
      </div>

      {/* ── Main Farm Experience Details Grid ────────────────────────────── */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 text-left">

        {/* Left Column: Farm Offerings & Gallery (8 Cols) */}
        <div className="lg:col-span-8 space-y-6">

          {/* ── 1. Crops & Fruit Orchards Grown Here 🌾🍎 ── */}
          {((activeCrops.length > 0 || activeFruits.length > 0) || isEditing) && (
            <div className="bg-white/70 backdrop-blur-md border border-white/60 p-5 sm:p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02] space-y-4">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center font-bold text-lg">
                  <Trees size={20} className="text-amber-600" />
                </div>
                <div>
                  <h2 className="text-xl font-bold font-headings text-slate-800">Crops & Fruit Orchards Grown Here</h2>
                  <p className="text-xs text-slate-400 font-medium font-body">Naturally cultivated crops and fresh fruit trees on this soil</p>
                </div>
              </div>

              <div className="space-y-4">
                {(activeCrops.length > 0 || isEditing) && (
                  <>
                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-700 font-headings">Fresh Crops & Produce</h4>
                    <div className="flex flex-wrap gap-2.5">
                      {activeCrops.map((crop, index) => (
                        <span key={index} className="bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-3 py-1.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 shadow-xs">
                          <Sprout size={14} className="text-emerald-600" /> {crop}
                          {isEditing && (
                            <button onClick={() => handleRemoveCropItem(index)} className="text-rose-500 hover:text-rose-700 ml-1 font-black cursor-pointer">
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                    {isEditing && (
                      <div className="space-y-2 pt-2 bg-slate-50 p-4 rounded-2xl border border-slate-200 text-left">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-headings">
                            Select Suggested Crops or Type Custom Crop:
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowMoreCrops(!showMoreCrops)}
                            className="text-xs font-bold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer"
                          >
                            {showMoreCrops ? 'Show Less' : `+ Others (${EXTRA_CROPS.length} more)`}
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pb-2">
                          {(showMoreCrops ? [...INITIAL_CROPS, ...EXTRA_CROPS] : INITIAL_CROPS).map((chip, idx) => {
                            const isSelected = (editForm?.crops || []).some(c => c.toLowerCase() === chip.toLowerCase());
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleToggleCropChip(chip)}
                                className={`px-3 py-1 rounded-full text-xs font-bold transition-all border cursor-pointer active:scale-95 flex items-center gap-1 ${isSelected
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-700'
                                  }`}
                              >
                                <span>{chip}</span>
                                {isSelected ? <span>✓</span> : <span className="text-slate-400 text-[10px]">+</span>}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-2 max-w-md pt-1">
                          <input
                            type="text"
                            value={newCrop}
                            onChange={(e) => setNewCrop(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ',') {
                                e.preventDefault();
                                handleAddCropItem();
                              }
                            }}
                            placeholder="Type custom crop and press Enter (e.g. Sweet Corn)..."
                            className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium flex-1 outline-none focus:border-emerald-500 font-body"
                          />
                          <button onClick={handleAddCropItem} className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer">
                            + Add
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {(activeFruits.length > 0 || isEditing) && (
                  <>
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-700 font-headings pt-2">Fruit Orchards & Trees</h4>
                    <div className="flex flex-wrap gap-2.5">
                      {activeFruits.map((fruit, index) => (
                        <span key={index} className="bg-amber-50 text-amber-900 border border-amber-200/80 px-3 py-1.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 shadow-xs">
                          <FruitIcon name={fruit} /> {fruit}
                          {isEditing && (
                            <button onClick={() => handleRemoveFruitItem(index)} className="text-rose-500 hover:text-rose-700 ml-1 font-black cursor-pointer">
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                    {isEditing && (
                      <div className="space-y-2 pt-2 bg-amber-50/50 p-4 rounded-2xl border border-amber-200/80 text-left">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-headings">
                            Select Suggested Fruit Orchards or Type Custom Fruit:
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowMoreFruits(!showMoreFruits)}
                            className="text-xs font-bold text-amber-600 hover:text-amber-700 hover:underline cursor-pointer"
                          >
                            {showMoreFruits ? 'Show Less' : `+ Others (${EXTRA_FRUITS.length} more)`}
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pb-2">
                          {(showMoreFruits ? [...INITIAL_FRUITS, ...EXTRA_FRUITS] : INITIAL_FRUITS).map((chip, idx) => {
                            const isSelected = (editForm?.fruits || []).some(f => f.toLowerCase() === chip.toLowerCase());
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleToggleFruitChip(chip)}
                                className={`px-3 py-1 rounded-full text-xs font-bold transition-all border cursor-pointer active:scale-95 flex items-center gap-1.5 ${isSelected
                                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-amber-400 hover:text-amber-700'
                                  }`}
                              >
                                <FruitIcon name={chip} />
                                <span>{chip}</span>
                                {isSelected ? <span>✓</span> : <span className="text-slate-400 text-[10px]">+</span>}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-2 max-w-md pt-1">
                          <input
                            type="text"
                            value={newFruit}
                            onChange={(e) => setNewFruit(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ',') {
                                e.preventDefault();
                                handleAddFruitItem();
                              }
                            }}
                            placeholder="Type custom fruit/orchard and press Enter..."
                            className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium flex-1 outline-none focus:border-amber-500 font-body"
                          />
                          <button onClick={handleAddFruitItem} className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer">
                            + Add
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Crops & Fruit Orchards Photos Grid */}
              {(activeCropPhotos.length > 0 || isEditing) && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-700 font-headings flex items-center gap-1.5"><Camera size={14} className="text-emerald-600 inline" /> Crops & Fruit Orchard Photos</h4>
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoSectionTarget('crops');
                          setNewPhoto({ url: '', caption: '' });
                          setShowAddPhotoModal(true);
                        }}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer active:scale-95"
                      >
                        <Plus size={13} /> Add Crop Photo
                      </button>
                    )}
                  </div>
                  {activeCropPhotos.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-2">No crop/fruit photos added yet. Click "+ Add Crop Photo" to upload photos.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {activeCropPhotos.map((photo, idx) => (
                        <div key={photo.id || idx} className="h-28 rounded-xl overflow-hidden relative group border border-slate-200 shadow-2xs">
                          <img src={photo.url} alt={photo.caption || 'Crop Photo'} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          {photo.caption && (
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 text-center">
                              <p className="text-[10px] font-bold text-white truncate">{photo.caption}</p>
                            </div>
                          )}
                          {isEditing && (
                            <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditPhotoModal({ ...photo, id: photo.id || idx }, 'crops');
                                }}
                                className="bg-slate-800/90 hover:bg-emerald-600 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                                title="Edit Photo"
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveCropPhoto(photo.id || photo.url);
                                }}
                                className="bg-rose-600/90 hover:bg-rose-700 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                                title="Delete Photo"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── 2. Livestock, Poultry & Cattle 🐄🐓 ── */}
          {(activeLivestock.length > 0 || isEditing) && (
            <div className="bg-white/70 backdrop-blur-md border border-white/60 p-5 sm:p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02] space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-600 border border-teal-100 flex items-center justify-center font-bold text-lg">
                    <PawPrint size={20} className="text-teal-600" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold font-headings text-slate-800">Livestock, Poultry & Cattle</h2>
                    <p className="text-xs text-slate-400 font-medium font-body">Interact, feed, and observe farm animals up close</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {activeLivestock.map((animal, index) => (
                  <div key={index} className="bg-white border border-slate-200/80 p-3.5 rounded-2xl shadow-xs text-center space-y-1 relative group">
                    {isEditing && (
                      <button
                        onClick={() => handleRemoveAnimalItem(index)}
                        className="absolute top-2 right-2 p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    <div className="w-9 h-9 rounded-full bg-teal-50/60 border border-teal-100 flex items-center justify-center mx-auto text-teal-600">
                      <LivestockIcon name={animal} size="lg" />
                    </div>
                    <p className="font-bold text-slate-800 text-xs font-headings truncate">{animal}</p>
                    <p className="text-[10px] text-emerald-600 font-bold">100% Farm Raised</p>
                  </div>
                ))}
              </div>
              {isEditing && (
                <div className="space-y-2 pt-2 bg-teal-50/50 p-4 rounded-2xl border border-teal-200/80 text-left">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-headings">
                      Select Suggested Livestock/Animals or Type Custom Animal:
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowMoreLivestock(!showMoreLivestock)}
                      className="text-xs font-bold text-teal-600 hover:text-teal-700 hover:underline cursor-pointer"
                    >
                      {showMoreLivestock ? 'Show Less' : `+ Others (${EXTRA_LIVESTOCK.length} more)`}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pb-2">
                    {(showMoreLivestock ? [...INITIAL_LIVESTOCK, ...EXTRA_LIVESTOCK] : INITIAL_LIVESTOCK).map((chip, idx) => {
                      const isSelected = (editForm?.livestock || []).some(a => a.toLowerCase() === chip.toLowerCase());
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleToggleAnimalChip(chip)}
                          className={`px-3 py-1 rounded-full text-xs font-bold transition-all border cursor-pointer active:scale-95 flex items-center gap-1.5 ${isSelected
                            ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400 hover:text-teal-700'
                            }`}
                        >
                          <LivestockIcon name={chip} size="sm" />
                          <span>{chip}</span>
                          {isSelected ? <span>✓</span> : <span className="text-slate-400 text-[10px]">+</span>}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 max-w-md pt-1">
                    <input
                      type="text"
                      value={newAnimal}
                      onChange={(e) => setNewAnimal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          handleAddAnimalItem();
                        }
                      }}
                      placeholder="Type custom animal and press Enter (e.g. Gir Cows)..."
                      className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium flex-1 outline-none focus:border-teal-500 font-body"
                    />
                    <button onClick={handleAddAnimalItem} className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer">
                      + Add
                    </button>
                  </div>
                </div>
              )}
              {/* Livestock & Poultry Photos Grid */}
              {(activeLivestockPhotos.length > 0 || isEditing) && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-teal-700 font-headings flex items-center gap-1.5"><Camera size={14} className="text-teal-600 inline" /> Livestock & Poultry Photos</h4>
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoSectionTarget('livestock');
                          setNewPhoto({ url: '', caption: '' });
                          setShowAddPhotoModal(true);
                        }}
                        className="bg-teal-600 hover:bg-teal-700 text-white px-3 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer active:scale-95"
                      >
                        <Plus size={13} /> Add Livestock Photo
                      </button>
                    )}
                  </div>
                  {activeLivestockPhotos.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-2">No livestock photos added yet. Click "+ Add Livestock Photo" to upload photos.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {activeLivestockPhotos.map((photo, idx) => (
                        <div key={photo.id || idx} className="h-28 rounded-xl overflow-hidden relative group border border-slate-200 shadow-2xs">
                          <img src={photo.url} alt={photo.caption || 'Livestock Photo'} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          {photo.caption && (
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 text-center">
                              <p className="text-[10px] font-bold text-white truncate">{photo.caption}</p>
                            </div>
                          )}
                          {isEditing && (
                            <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditPhotoModal({ ...photo, id: photo.id || idx }, 'livestock');
                                }}
                                className="bg-slate-800/90 hover:bg-teal-600 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                                title="Edit Photo"
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveLivestockPhoto(photo.id || photo.url);
                                }}
                                className="bg-rose-600/90 hover:bg-rose-700 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                                title="Delete Photo"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── 3. Kids Section & Fun Entertainments 🎈 ── */}
          {((activeKidsActivities && activeKidsActivities.length > 0) || (activeKidsPhotos && activeKidsPhotos.length > 0) || isEditing) && (
            <div className="bg-white/70 backdrop-blur-md border border-white/60 p-5 sm:p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02] space-y-4 text-left">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-purple-50 text-purple-600 border border-purple-100 flex items-center justify-center font-bold text-lg">
                    <Smile size={20} className="text-purple-600" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold font-headings text-slate-800">Kids Section & Fun Entertainments</h2>
                    <p className="text-xs text-slate-400 font-medium font-body">Safe playgrounds, petting corners, pottery & mini tractor rides for children</p>
                  </div>
                </div>
                <span className="bg-purple-50 text-purple-800 text-[10px] font-black uppercase px-3 py-1 rounded-full border border-purple-200 flex items-center gap-1">
                  <Users size={12} /> Family Friendly
                </span>
              </div>

              <div className="space-y-4">
                {((activeKidsActivities && (Array.isArray(activeKidsActivities) ? activeKidsActivities.length > 0 : String(activeKidsActivities).trim().length > 0)) || isEditing) && (
                  <>
                    <h4 className="text-xs font-black uppercase tracking-wider text-purple-700 font-headings">Kids Activities & Entertainments</h4>
                    <div className="flex flex-wrap gap-2.5">
                      {(Array.isArray(activeKidsActivities) ? activeKidsActivities : String(activeKidsActivities || '').split(',').map(a => a.trim()).filter(Boolean)).map((act, index) => (
                        <span key={index} className="bg-purple-50 text-purple-900 border border-purple-200/80 px-3 py-1.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 shadow-xs">
                          <Sparkles size={14} className="text-purple-600" /> {act}
                          {isEditing && (
                            <button onClick={() => handleRemoveKidsItem(index)} className="text-rose-500 hover:text-rose-700 ml-1 font-black cursor-pointer">
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                    {isEditing && (
                      <div className="space-y-2 pt-2 bg-purple-50/50 p-4 rounded-2xl border border-purple-200/80 text-left">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-headings">
                            Select Suggested Kids Activities or Type Custom Activity:
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowMoreKids(!showMoreKids)}
                            className="text-xs font-bold text-purple-600 hover:text-purple-700 hover:underline cursor-pointer font-headings"
                          >
                            {showMoreKids ? 'Show Less' : `+ Others (${EXTRA_KIDS_ACTIVITIES.length} more)`}
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pb-2">
                          {(showMoreKids ? [...INITIAL_KIDS_ACTIVITIES, ...EXTRA_KIDS_ACTIVITIES] : INITIAL_KIDS_ACTIVITIES).map((chip, idx) => {
                            const kidsList = Array.isArray(editForm?.kidsActivities)
                              ? editForm.kidsActivities
                              : String(editForm?.kidsActivities || '').split(',').map(a => a.trim()).filter(Boolean);
                            const isSelected = kidsList.some(a => a.toLowerCase() === chip.toLowerCase());
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleToggleKidsChip(chip)}
                                className={`px-3 py-1 rounded-full text-xs font-bold transition-all border cursor-pointer active:scale-95 flex items-center gap-1 ${isSelected
                                  ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-purple-400 hover:text-purple-700'
                                  }`}
                              >
                                <span>{chip}</span>
                                {isSelected ? <span>✓</span> : <span className="text-slate-400 text-[10px]">+</span>}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-2 max-w-md pt-1">
                          <input
                            type="text"
                            value={newKidsActivity}
                            onChange={(e) => setNewKidsActivity(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ',') {
                                e.preventDefault();
                                handleAddKidsItem();
                              }
                            }}
                            placeholder="Type custom kids activity and press Enter (e.g. Pottery Workshop)..."
                            className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium flex-1 outline-none focus:border-purple-500 font-body"
                          />
                          <button onClick={handleAddKidsItem} className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer font-headings">
                            + Add
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Kids Entertainments Photos Grid */}
              {((activeKidsPhotos && activeKidsPhotos.length > 0) || isEditing) && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-purple-700 font-headings flex items-center gap-1.5"><Camera size={14} className="text-purple-600 inline" /> Kids Play Area & Activity Photos</h4>
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoSectionTarget('kids');
                          setNewPhoto({ url: '', caption: '' });
                          setShowAddPhotoModal(true);
                        }}
                        className="bg-purple-600 hover:bg-purple-700 text-white px-3 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer active:scale-95"
                      >
                        <Plus size={13} /> Add Kids Photo
                      </button>
                    )}
                  </div>
                  {!activeKidsPhotos || activeKidsPhotos.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-2">No kids activity photos added yet. Click "+ Add Kids Photo" to upload photos.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {activeKidsPhotos.map((photo, idx) => (
                        <div key={photo.id || idx} className="h-28 rounded-xl overflow-hidden relative group border border-slate-200 shadow-2xs">
                          <img src={photo.url} alt={photo.caption || 'Kids Activity Photo'} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          {photo.caption && (
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 text-center">
                              <p className="text-[10px] font-bold text-white truncate">{photo.caption}</p>
                            </div>
                          )}
                          {isEditing && (
                            <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditPhotoModal({ ...photo, id: photo.id || idx }, 'kids');
                                }}
                                className="bg-slate-800/90 hover:bg-purple-600 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                                title="Edit Photo"
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveKidsPhoto(photo.id || photo.url);
                                }}
                                className="bg-rose-600/90 hover:bg-rose-700 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                                title="Delete Photo"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── 4. Accommodations & Stay Experience 🛖 ── */}
          {(activeAccommodations.length > 0 || isEditing) && (
            <div className="bg-white/70 backdrop-blur-md border border-white/60 p-5 sm:p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02] space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center font-bold text-lg">
                    <Tent size={20} className="text-emerald-600" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold font-headings text-slate-800">Accommodations & Stay Experience</h2>
                    <p className="text-xs text-slate-400 font-medium font-body">Choose from farmhouse rooms, rustic mud huts, camping tents, or shaded hammocks</p>
                  </div>
                </div>
                {isEditing && (
                  <button
                    onClick={() => {
                      setEditingAccId(null);
                      setNewAcc({ title: '', price: '', desc: '', icon: 'house' });
                      setShowAddAccModal(true);
                    }}
                    className="bg-emerald-600 text-white px-3 py-1.5 rounded-xl text-xs font-bold font-headings flex items-center gap-1 shadow-md hover:bg-emerald-700 cursor-pointer"
                  >
                    <Plus size={14} /> Add Stay Option
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {activeAccommodations.map((acc, index) => {
                  const accTitle = typeof acc === 'string' ? acc : (acc.title || 'Accommodation');
                  const accPrice = typeof acc === 'object' && acc.price ? acc.price : '';
                  const accDesc = typeof acc === 'object' && acc.desc ? acc.desc : 'Comfortable farm stay choice';
                  const accPhotos = typeof acc === 'object' && Array.isArray(acc.photos) ? acc.photos : [];

                  return (
                    <div key={acc.id || index} className="bg-white border border-slate-200/80 p-4 rounded-2xl shadow-xs hover:shadow-md transition-all space-y-2 relative group">
                      {isEditing && (
                        <div className="absolute top-2 right-2 flex items-center gap-1 z-10">
                          <button
                            type="button"
                            onClick={() => handleEditAccClick(acc)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Stay Choice"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveAccItem(acc.id)}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Stay Choice"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                      <div className="flex items-center justify-between pr-6">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-xl bg-emerald-100/60 text-emerald-700 flex items-center justify-center font-bold text-sm">
                            {accTitle.includes('Tent') ? <Tent size={16} className="text-emerald-700" /> : <HomeIcon size={16} className="text-emerald-700" />}
                          </div>
                          <h4 className="font-bold text-slate-800 text-sm font-headings">{accTitle}</h4>
                        </div>
                        <span className="bg-emerald-50 text-emerald-700 text-[10px] font-black uppercase px-2.5 py-1 rounded-full border border-emerald-200/60 font-mono">
                          {accPrice}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 font-medium leading-relaxed italic">{accDesc}</p>

                      {/* Room Quantity & Capacity Badges */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="bg-slate-100 text-slate-700 text-[10px] font-extrabold px-2.5 py-1 rounded-lg border border-slate-200/80 flex items-center gap-1 font-headings">
                          <HomeIcon size={12} className="text-slate-500" /> {typeof acc === 'object' && acc.roomQuantity ? acc.roomQuantity : '1 Room'}
                        </span>
                        <span className="bg-emerald-50 text-emerald-800 text-[10px] font-extrabold px-2.5 py-1 rounded-lg border border-emerald-200/60 flex items-center gap-1 font-headings">
                          <Users size={12} className="text-emerald-600" /> {typeof acc === 'object' && acc.roomCapacity ? acc.roomCapacity : '2 Persons'} Capacity
                        </span>
                      </div>

                      {accPhotos.length > 0 && (
                        <div className="flex gap-1.5 pt-1.5 overflow-x-auto">
                          {accPhotos.map((p, pIdx) => (
                            <img key={pIdx} src={p.url} alt={p.caption} className="w-14 h-14 object-cover rounded-xl border border-slate-200 shrink-0" />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Accommodation & Stay Photos Grid */}
              {(activeAccommodationPhotos.length > 0 || isEditing) && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-indigo-700 font-headings flex items-center gap-1.5"><Camera size={14} className="text-indigo-600 inline" /> Accommodation & Stay Photos</h4>
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoSectionTarget('stay');
                          setNewPhoto({ url: '', caption: '' });
                          setShowAddPhotoModal(true);
                        }}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer active:scale-95 font-headings"
                      >
                        <Plus size={13} /> Add Stay Photo
                      </button>
                    )}
                  </div>
                  {activeAccommodationPhotos.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-2">No accommodation photos added yet. Click "+ Add Stay Photo" to upload photos.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {activeAccommodationPhotos.map((photo, idx) => (
                        <div key={photo.id || idx} className="h-28 rounded-xl overflow-hidden relative group border border-slate-200 shadow-2xs">
                          <img src={photo.url} alt={photo.caption || 'Stay Photo'} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          {photo.caption && (
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 text-center">
                              <p className="text-[10px] font-bold text-white truncate">{photo.caption}</p>
                            </div>
                          )}
                          {isEditing && (
                            <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditPhotoModal({ ...photo, id: photo.id || idx }, 'stay');
                                }}
                                className="bg-slate-800/90 hover:bg-indigo-600 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                                title="Edit Photo"
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveAccommodationPhoto(photo.id || photo.url);
                                }}
                                className="bg-rose-600/90 hover:bg-rose-700 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                                title="Delete Photo"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── 5. Buy Direct Farm Harvest 🧺 ── */}
          {(activeFarmProducts.length > 0 || isEditing) && (
            <div className="bg-white/70 backdrop-blur-md border border-white/60 p-5 sm:p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02] space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center font-bold text-lg">
                    <ShoppingBag size={20} className="text-rose-600" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold font-headings text-slate-800">Buy Direct Farm Harvest</h2>
                    <p className="text-xs text-slate-400 font-medium font-body">You can buy the products in our farm.</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        const farmSlug = getFarmSlug(farm);
                        navigate(`/marketplace?tab=farms&farm=${farmSlug}`);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs px-3.5 py-1.5 rounded-xl border border-emerald-200/60 flex items-center gap-1 font-headings cursor-pointer transition-all active:scale-95 shadow-2xs"
                    >
                      <span>Explore Harvest Marketplace</span>
                      <ArrowRight size={13} />
                    </button>
                  )}
                  {isEditing && (
                    <button
                      onClick={() => setShowAddProductModal(true)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold font-headings flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                    >
                      <Plus size={14} /> Add Farm Product
                    </button>
                  )}
                </div>
              </div>

              {activeFarmProducts.length === 0 ? (
                <div className="py-8 text-center bg-white/50 border border-dashed border-slate-200 rounded-2xl">
                  <p className="text-xs text-slate-400 font-medium">No farm harvest products added yet.</p>
                  {isEditing && (
                    <button
                      onClick={() => setShowAddProductModal(true)}
                      className="mt-3 bg-emerald-600 text-white px-4 py-1.5 rounded-xl text-xs font-bold"
                    >
                      + Add Product Now
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {activeFarmProducts.map((product) => (
                    <div
                      key={product.id}
                      onClick={() => {
                        navigate(`/product/${getProductSlug(product)}`);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="bg-white border border-slate-200/80 p-4 rounded-2xl shadow-xs flex flex-col justify-between group hover:shadow-lg hover:border-emerald-400/80 hover:-translate-y-1 transition-all duration-300 relative cursor-pointer"
                    >
                      {isEditing && (
                        <div className="absolute top-2 right-2 flex items-center gap-1 z-20">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEditProductClick(product);
                            }}
                            className="p-1.5 text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg bg-white/90 shadow-xs border border-slate-200/80 transition-colors cursor-pointer"
                            title="Edit Product"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveProductItem(product.id);
                            }}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg bg-white/90 shadow-xs border border-slate-200/80 transition-colors cursor-pointer"
                            title="Delete Product"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                      <div className="relative h-32 bg-slate-50 rounded-xl overflow-hidden mb-3 flex items-center justify-center p-2">
                        <img src={product.image} alt={product.name} className="max-h-full object-contain group-hover:scale-108 transition-transform duration-300" />
                        <span className={`absolute bottom-2 left-2 text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-md font-headings shadow-xs ${product.isDeliverable === false || product.fulfillmentType === 'non_deliverable'
                            ? 'bg-amber-600'
                            : 'bg-emerald-600'
                          }`}>
                          {product.isDeliverable === false || product.fulfillmentType === 'non_deliverable' ? '🚜 Farm Pickup Only' : 'Direct Harvest 🚚'}
                        </span>
                      </div>
                      <div className="space-y-2 text-left">
                        <h4 className="font-bold text-slate-800 text-xs font-headings line-clamp-1 group-hover:text-emerald-600 transition-colors">{product.name}</h4>
                        <div className="pt-1 flex items-center justify-between">
                          <span className="font-extrabold text-slate-900 text-sm font-sans">₦{product.price} <span className="text-[10px] text-slate-400">/{product.unit}</span></span>
                          {isFarmOwner ? (
                            <span className="text-[9px] font-bold text-slate-500 italic bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                              Owner View
                            </span>
                          ) : product.isDeliverable === false || product.fulfillmentType === 'non_deliverable' ? (
                            <span className="text-[9px] font-extrabold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                              🚜 Visit Farm to Buy
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-600 group-hover:underline">View Product →</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── 6. Farm Gallery & Visual Tour 📸 ── */}
          {(activeGallery.length > 0 || isEditing) && (
            <div className="bg-white/70 backdrop-blur-md border border-white/60 p-5 sm:p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02] space-y-4">
              <div className="flex flex-wrap items-center justify-between border-b border-slate-100 pb-3 gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center font-bold text-lg">
                    <Camera size={20} className="text-indigo-600" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold font-headings text-slate-800">Farm Gallery & Visual Tour</h2>
                    <p className="text-xs text-slate-400 font-medium font-body">Explore real photos of our fields, crops, stays, animals, and sunsets</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {generalGalleryPhotos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const fullTourList = generalGalleryPhotos.map((p, i) => ({
                          src: p.url,
                          title: p.caption || `${farm?.farmName || 'Farm'} Tour Photo ${i + 1}`,
                          caption: p.caption || ''
                        }));
                        openImageModal({
                          src: fullTourList[0].src,
                          title: fullTourList[0].title,
                          gallery: fullTourList,
                          currentIndex: 0
                        });
                      }}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-bold font-headings flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                    >
                      <Compass size={14} className="animate-spin-slow" />
                      <span>▶ Start Visual Tour</span>
                    </button>
                  )}

                  {isEditing && (
                    <button
                      onClick={() => setShowAddPhotoModal(true)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold font-headings flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                    >
                      <Plus size={14} /> Add Farm Photo
                    </button>
                  )}
                </div>
              </div>

              {/* Photo Grid Showcase */}
              {generalGalleryPhotos.length === 0 ? (
                <div className="py-8 text-center bg-white/50 border border-dashed border-slate-200 rounded-2xl">
                  <p className="text-xs text-slate-400 font-medium">No gallery photos added yet.</p>
                  {isEditing && (
                    <button
                      onClick={() => setShowAddPhotoModal(true)}
                      className="mt-3 bg-emerald-600 text-white px-4 py-1.5 rounded-xl text-xs font-bold"
                    >
                      + Add Photo Now
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  {generalGalleryPhotos.map((photo, idx) => (
                    <div
                      key={photo.id || idx}
                      className="relative h-36 sm:h-44 rounded-2xl overflow-hidden group cursor-pointer border border-slate-200/80 shadow-xs hover:shadow-lg transition-all"
                      onClick={() => {
                        const fullTourList = generalGalleryPhotos.map((p, i) => ({
                          src: p.url,
                          title: p.caption || `${farm?.farmName || 'Farm'} Tour Photo ${i + 1}`,
                          caption: p.caption || ''
                        }));
                        openImageModal({
                          src: photo.url,
                          title: photo.caption || `${farm?.farmName || 'Farm'} Tour Photo ${idx + 1}`,
                          gallery: fullTourList,
                          currentIndex: idx
                        });
                      }}
                    >
                      <img
                        src={photo.url}
                        alt={photo.caption || 'Farm Photo'}
                        className="w-full h-full object-cover group-hover:scale-108 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent opacity-85 group-hover:opacity-95 transition-opacity"></div>

                      {isEditing ? (
                        <div className="absolute top-2.5 right-2.5 flex items-center gap-1 z-20">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditPhotoModal({ ...photo, id: photo.id || idx }, 'gallery');
                            }}
                            className="bg-slate-900/90 hover:bg-emerald-600 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                            title="Edit Photo"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveGalleryPhoto(photo.id || idx);
                            }}
                            className="bg-rose-600/90 hover:bg-rose-700 text-white p-1.5 rounded-lg shadow-md cursor-pointer transition-all active:scale-90"
                            title="Delete Photo"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ) : (
                        <div className="absolute top-2.5 right-2.5 bg-black/40 backdrop-blur-md p-1.5 rounded-xl text-white opacity-0 group-hover:opacity-100 transition-opacity">
                          <Maximize2 size={13} />
                        </div>
                      )}

                      {photo.caption && (
                        <p className="absolute bottom-2.5 left-2.5 right-2.5 text-[11px] font-bold text-white font-body truncate drop-shadow-sm">
                          {photo.caption}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── 7. Verified Customer Reviews ⭐ ── */}
          <div className="bg-white/70 backdrop-blur-md border border-white/60 p-5 sm:p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02] space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center font-bold text-lg">
                  ⭐
                </div>
                <div>
                  <h2 className="text-xl font-bold font-headings text-slate-800 flex items-center gap-2">
                    Verified Customer Reviews <span className="bg-amber-100 text-amber-800 text-xs px-2.5 py-0.5 rounded-full font-bold">★ {displayRating}</span>
                  </h2>
                  <p className="text-xs text-slate-400 font-medium font-body">Real feedback & photos from visitors who experienced this farm</p>
                </div>
              </div>
              {isFarmOwner ? (
                <span className="text-[11px] font-bold text-slate-500 italic bg-slate-100 px-3.5 py-1.5 rounded-xl border border-slate-200">
                  As the farm owner, you cannot review your own farm.
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      navigate('/auth?redirect=visit-farms');
                      return;
                    }
                    setShowAddReviewModal(true);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold font-headings flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                >
                  <Plus size={14} /> + Leave a Review
                </button>
              )}
            </div>

            {reviewsList.length === 0 ? (
              <div className="py-8 text-center bg-white/50 border border-dashed border-slate-200 rounded-2xl p-6">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-2 text-xl font-bold">
                  🌟
                </div>
                <h4 className="font-bold text-slate-800 text-xs font-headings">No Guest Reviews Yet</h4>
                <p className="text-xs text-slate-400 font-medium max-w-sm mx-auto mt-1 mb-3">Be the first verified visitor to leave a star rating and share your farm photos!</p>
                {isFarmOwner ? (
                  <span className="text-[11px] font-bold text-slate-500 italic bg-slate-100 px-3.5 py-1.5 rounded-xl border border-slate-200 inline-block">
                    As the farm owner, you cannot review your own farm.
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        navigate('/auth?redirect=visit-farms');
                        return;
                      }
                      setShowAddReviewModal(true);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold font-headings inline-flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                  >
                    <Plus size={14} /> Write First Review
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {reviewsList.map((rev) => (
                  <div key={rev.id} className="bg-white border border-slate-200/80 p-4 rounded-2xl shadow-xs space-y-2.5 text-left flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-extrabold flex items-center justify-center text-xs">
                            {rev.reviewerName?.charAt(0) || 'V'}
                          </div>
                          <div>
                            <h5 className="font-bold text-slate-800 text-xs font-headings">{rev.reviewerName}</h5>
                            <span className="text-[10px] text-slate-400 font-medium">{rev.date || 'Verified Visitor'}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-0.5 text-amber-400">
                            {[...Array(Number(rev.rating) || 5)].map((_, i) => (
                              <Star key={i} size={12} className="fill-current" />
                            ))}
                          </div>
                          {(isOwner || isEditing || userProfile?.role === 'vendor' || userProfile?.role === 'admin') && (
                            <button
                              type="button"
                              onClick={() => handleDeleteReview(rev.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Delete Customer Review"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 font-body leading-relaxed italic">"{rev.comment}"</p>
                    </div>

                    {rev.photoUrl && (
                      <div className="pt-2 border-t border-slate-100">
                        <img
                          src={rev.photoUrl}
                          alt="Customer farm photo"
                          className="h-24 w-full object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Right Column: Booking Sidebar vs Live Map Edit Box (4 Cols) */}
        <div className="lg:col-span-4 space-y-6">

          {isEditing ? (
            /* ── Interactive Location Pinning & Ticket Settings Box in Edit Mode ── */
            <div className="bg-white/95 backdrop-blur-md border border-white p-6 rounded-3xl shadow-xl space-y-5 text-left sticky top-24">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <MapPin className="text-emerald-600" size={18} />
                <div>
                  <h3 className="font-bold text-slate-800 text-sm font-headings">Edit Location & Pin Map</h3>
                  <p className="text-[10px] text-slate-400 font-medium font-body">Pin exact farm location on Leaflet map</p>
                </div>
              </div>

              {/* Location Input with GPS & Locate Action Buttons */}
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Location Address *</label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={detectingFarmLocation}
                      onClick={handleDetectFarmLocation}
                      className="bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-700 text-[10px] font-bold px-2 py-1 rounded-lg border border-emerald-100 transition-all flex items-center gap-1 active:scale-95"
                      title="Get current location via GPS"
                    >
                      <Navigation size={10} className={detectingFarmLocation ? 'animate-spin' : ''} />
                      {detectingFarmLocation ? 'Detecting...' : 'Use GPS'}
                    </button>
                    <button
                      type="button"
                      onClick={handleLocateFarmAddress}
                      className="bg-slate-700 hover:bg-slate-800 text-white text-[10px] font-bold px-2 py-1 rounded-lg transition-all flex items-center gap-1 active:scale-95"
                      title="Pin typed address on map"
                    >
                      <MapPin size={10} /> Locate
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  placeholder="Enter farm address..."
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-emerald-500"
                />
              </div>

              {/* Interactive Leaflet Pin Map */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 uppercase block">Interactive Pin Map</label>
                <div className="h-56 rounded-2xl overflow-hidden border border-slate-200 shadow-inner relative bg-slate-100">
                  <div ref={leafletMapContainerRef} className="w-full h-full z-10" />
                </div>
                <p className="text-[10px] text-slate-400 font-body italic pt-0.5">Drag the blue pin or click on the map to select your farm location automatically.</p>
              </div>

              {/* Entry Fee Settings */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <label className="text-[11px] font-bold text-slate-700 uppercase block">Entry Ticket Fee</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditForm(prev => ({ ...prev, costType: 'free', costPerPerson: 0 }))}
                    className={`p-2.5 rounded-xl border text-xs font-bold transition-all text-left flex items-center gap-2 ${editForm.costType === 'free' || Number(editForm.costPerPerson) === 0
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 text-slate-600 bg-white'
                      }`}
                  >
                    <span>🆓 Free (₦0)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditForm(prev => ({ ...prev, costType: 'payable', costPerPerson: editForm.costPerPerson || 250 }))}
                    className={`p-2.5 rounded-xl border text-xs font-bold transition-all text-left flex items-center gap-2 ${editForm.costType === 'payable' && Number(editForm.costPerPerson) > 0
                      ? 'border-teal-600 bg-teal-50 text-teal-700'
                      : 'border-slate-200 text-slate-600 bg-white'
                      }`}
                  >
                    <span>💳 Payable Visit</span>
                  </button>
                </div>

                {(editForm.costType === 'payable' || Number(editForm.costPerPerson) > 0) && (
                  <div className="relative pt-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">₦</span>
                    <input
                      type="number"
                      min="1"
                      value={editForm.costPerPerson}
                      onChange={(e) => setEditForm({ ...editForm, costPerPerson: Number(e.target.value) })}
                      placeholder="Ticket fee per visitor"
                      className="w-full pl-7 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-emerald-500"
                    />
                  </div>
                )}
              </div>

              {/* 🌐 Social Media & Web Contact Links */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1.5 font-headings">
                  <Globe size={14} className="text-emerald-600" /> Social Media & Contact Links
                </label>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5 font-headings">Instagram URL / Handle</label>
                    <input
                      type="text"
                      value={editForm.socialLinks?.instagram || ''}
                      onChange={(e) => setEditForm(prev => ({
                        ...prev,
                        socialLinks: { ...(prev.socialLinks || {}), instagram: e.target.value }
                      }))}
                      placeholder="https://instagram.com/yourfarm"
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5 font-headings">Facebook Page URL</label>
                    <input
                      type="text"
                      value={editForm.socialLinks?.facebook || ''}
                      onChange={(e) => setEditForm(prev => ({
                        ...prev,
                        socialLinks: { ...(prev.socialLinks || {}), facebook: e.target.value }
                      }))}
                      placeholder="https://facebook.com/yourfarm"
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5 font-headings">YouTube Channel URL</label>
                    <input
                      type="text"
                      value={editForm.socialLinks?.youtube || ''}
                      onChange={(e) => setEditForm(prev => ({
                        ...prev,
                        socialLinks: { ...(prev.socialLinks || {}), youtube: e.target.value }
                      }))}
                      placeholder="https://youtube.com/@yourfarm"
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5 font-headings">WhatsApp Phone / Link</label>
                    <input
                      type="text"
                      value={editForm.socialLinks?.whatsapp || ''}
                      onChange={(e) => setEditForm(prev => ({
                        ...prev,
                        socialLinks: { ...(prev.socialLinks || {}), whatsapp: e.target.value }
                      }))}
                      placeholder="WhatsApp number or https://wa.me/..."
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-0.5 font-headings">Official Website URL</label>
                    <input
                      type="text"
                      value={editForm.socialLinks?.website || ''}
                      onChange={(e) => setEditForm(prev => ({
                        ...prev,
                        socialLinks: { ...(prev.socialLinks || {}), website: e.target.value }
                      }))}
                      placeholder="https://yourfarm.com"
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ── Standard Customer Entry Ticket & Booking Card ── */
            <div className="bg-white/80 backdrop-blur-md border border-white p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.04] space-y-5 text-left sticky top-24">
              <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                <div>
                  <p className="text-[10px] text-emerald-700 font-black uppercase tracking-wider font-headings">Entry Ticket</p>
                  {isFree ? (
                    <p className="text-2xl font-black text-emerald-600 font-headings">FREE ENTRY <span className="text-xs font-normal text-emerald-600/70">(₦0)</span></p>
                  ) : (
                    <p className="text-2xl font-black text-slate-900 font-headings">₦{farm.costPerPerson} <span className="text-xs font-normal text-slate-400">/ person</span></p>
                  )}
                </div>
                <span className="bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border border-emerald-100">
                  Instant Confirmation
                </span>
              </div>

              <div className="space-y-3 text-xs text-slate-600 font-medium">
                <div className="flex items-center gap-2">
                  <CheckCircle size={15} className="text-emerald-600" />
                  <span>Full day access to farm & orchards</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle size={15} className="text-emerald-600" />
                  <span>Guided walk & animal feeding</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle size={15} className="text-emerald-600" />
                  <span>Fresh farm welcome drink</span>
                </div>
              </div>

              {/* Visit Days & Timings */}
              {(farm.visitDays || farm.visitTimings) && (
                <div className="bg-emerald-50/60 border border-emerald-200/60 rounded-2xl p-3.5 space-y-2">
                  {farm.visitDays && (
                    <div className="flex items-start gap-2 text-xs">
                      <span className="text-base leading-none mt-0.5">📅</span>
                      <div>
                        <p className="text-[9px] font-black text-emerald-700 uppercase tracking-wider font-headings">Visit Days</p>
                        <p className="font-bold text-slate-700 mt-0.5">{farm.visitDays}</p>
                      </div>
                    </div>
                  )}
                  {farm.visitTimings && (
                    <div className="flex items-start gap-2 text-xs">
                      <span className="text-base leading-none mt-0.5">🕐</span>
                      <div>
                        <p className="text-[9px] font-black text-emerald-700 uppercase tracking-wider font-headings">Visit Timings</p>
                        <p className="font-bold text-slate-700 mt-0.5">{farm.visitTimings}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {isFarmOwner ? (
                <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl p-4 text-center space-y-2">
                  <span className="bg-emerald-600 text-white text-[10px] font-black uppercase px-2.5 py-0.5 rounded-md font-mono shadow-2xs">
                    Your Registered Farm
                  </span>
                  <p className="text-xs text-slate-600 font-medium leading-relaxed">As the owner of this farm, booking visit slots for your own farm is disabled.</p>
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2.5 rounded-xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5 font-headings cursor-pointer"
                  >
                    <Pencil size={14} /> Manage & Edit Farm Page
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setShowBookingModal(true)}
                  className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs py-3.5 rounded-2xl transition-all shadow-lg shadow-emerald-900/10 active:scale-98 flex items-center justify-center gap-2 font-headings cursor-pointer"
                >
                  <Calendar size={16} /> Book Visit Slot Now
                </button>
              )}

              {/* Interactive Leaflet Map Box */}
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider font-headings block">Pinpoint Location Map</label>
                <div className="h-48 rounded-2xl overflow-hidden border border-slate-200 shadow-inner relative bg-slate-100">
                  <div ref={leafletMapContainerRef} className="w-full h-full z-10" />
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ── Save All Changes Action Buttons (Sticky in Edit Mode) ───────── */}
      {isEditing && (
        <>
          <div className="h-16" aria-hidden="true" />

          <div className="fixed bottom-6 left-0 right-0 z-40 max-w-7xl mx-auto pl-4 sm:pl-6 lg:pl-8 pr-20 sm:pr-24 lg:pr-28 pointer-events-none flex items-center justify-end gap-3 transition-all duration-300">
            <button
              type="button"
              onClick={() => navigate(`/farm/${slug}`)}
              className="pointer-events-auto px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl bg-slate-900/90 hover:bg-slate-950 text-white border border-slate-700/80 shadow-xl shadow-black/25 backdrop-blur-md font-bold transition-all text-xs font-headings cursor-pointer active:scale-95 flex items-center gap-1.5"
            >
              Exit Editing
            </button>
            <button
              type="button"
              onClick={handleSaveAllFarmChanges}
              disabled={savingChanges}
              className="pointer-events-auto bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-500 hover:from-emerald-500 hover:to-teal-600 disabled:opacity-50 text-slate-950 font-extrabold px-5 sm:px-7 py-2.5 sm:py-3 rounded-2xl transition-all shadow-xl shadow-emerald-600/30 active:scale-95 text-xs sm:text-sm font-headings flex items-center justify-center gap-2 cursor-pointer"
            >
              {savingChanges ? (
                <>
                  <span className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></span>
                  Saving Changes...
                </>
              ) : (
                <>
                  <CheckCircle size={18} /> Save All Changes
                </>
              )}
            </button>
          </div>
        </>
      )}

      {/* ── Add Farm Photo Modal (Edit Mode) ────────────────────────────── */}
      {showAddPhotoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm transition-opacity"
          onClick={() => setShowAddPhotoModal(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden text-left p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-800 text-base font-headings flex items-center gap-2">
                <ImageIcon size={18} className="text-indigo-600" />
                Add {photoSectionTarget === 'crops' ? 'Crop & Fruit Orchard' : photoSectionTarget === 'livestock' ? 'Livestock & Poultry' : photoSectionTarget === 'kids' ? 'Kids Activity' : photoSectionTarget === 'stay' || photoSectionTarget === 'accommodation' ? 'Accommodation & Stay' : 'Farm Gallery'} Photo
              </h3>
              <button onClick={() => setShowAddPhotoModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveNewPhoto} className="space-y-3">
              <div>
                <ImageUploadField
                  value={newPhoto.url}
                  onChange={(val) => setNewPhoto({ ...newPhoto, url: val })}
                  placeholder="Paste URL or upload image file..."
                  label="Photo Image URL / File Upload *"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase font-headings block mb-1">Photo Caption / Description</label>
                <input
                  type="text"
                  value={newPhoto.caption}
                  onChange={(e) => setNewPhoto({ ...newPhoto, caption: e.target.value })}
                  placeholder={
                    photoSectionTarget === 'crops' ? 'E.g. Strawberry Harvest Patch'
                      : photoSectionTarget === 'livestock' ? 'E.g. Desi Cattle Grazing'
                        : photoSectionTarget === 'kids' ? 'E.g. Playground & Pottery Corner'
                          : photoSectionTarget === 'stay' || photoSectionTarget === 'accommodation' ? 'E.g. Eco Solar Powered Cottage'
                            : 'E.g. Sunset View Over Farm'
                  }
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-body"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddPhotoModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold font-headings cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer font-headings active:scale-95"
                >
                  <Plus size={14} />
                  <span>Add Photo</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Add Farm Harvest Product Modal (Edit Mode) ──────────────────── */}
      {showAddProductModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm transition-opacity"
          onClick={() => { setShowAddProductModal(false); setEditingProductId(null); }}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden text-left p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-800 text-base font-headings flex items-center gap-2">
                <ShoppingCart size={18} className="text-emerald-600" /> {editingProductId ? 'Edit Farm Product' : 'Add Farm Direct Product'}
              </h3>
              <button onClick={() => { setShowAddProductModal(false); setEditingProductId(null); }} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveNewProduct} className="space-y-3.5 font-body">
              {/* Product Name */}
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1">Product Name *</label>
                <input
                  required
                  type="text"
                  value={newProduct.name}
                  onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                  placeholder="E.g. Fresh Strawberries"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-semibold"
                />
              </div>

              {/* Category & Sub-Category Linked Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Category */}
                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1">Category *</label>
                  <select
                    value={newProduct.category}
                    onChange={(e) => {
                      const selectedCat = e.target.value;
                      const subCatList = SUB_CATEGORIES_MAP[selectedCat] || [];
                      const firstSubCat = subCatList[0] || '';
                      setNewProduct(prev => ({
                        ...prev,
                        category: selectedCat,
                        subCategory: firstSubCat,
                        name: (!prev.name.trim() || Object.values(SUB_CATEGORIES_MAP).flat().includes(prev.name)) ? firstSubCat : prev.name
                      }));
                    }}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-semibold"
                  >
                    <option value="Vegetables">Vegetables</option>
                    <option value="Fruits">Fruits</option>
                    <option value="Dairy">Dairy</option>
                    <option value="Honey & Bee Products">Honey & Bee Products</option>
                    <option value="Preserves & Jams">Preserves & Jams</option>
                    <option value="Spices">Spices</option>
                    <option value="Grains & Pulses">Grains & Pulses</option>
                    <option value="Direct Harvest">Direct Harvest</option>
                  </select>
                </div>

                {/* Sub-Category */}
                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1">Sub-Category *</label>
                  <select
                    value={newProduct.subCategory}
                    onChange={(e) => {
                      const selectedSubCat = e.target.value;
                      setNewProduct(prev => ({
                        ...prev,
                        subCategory: selectedSubCat,
                        name: (!prev.name.trim() || Object.values(SUB_CATEGORIES_MAP).flat().includes(prev.name)) ? selectedSubCat : prev.name
                      }));
                    }}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-semibold"
                  >
                    {(SUB_CATEGORIES_MAP[newProduct.category] || []).map((subCat, idx) => (
                      <option key={idx} value={subCat}>{subCat}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Selling Price, Quantity & Unit Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1">Selling Price (₦) *</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={newProduct.price}
                    onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                    placeholder="180"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1">Quantity (in {newProduct.unit || 'units'}) *</label>
                  <div className="relative">
                    <input
                      required
                      type="text"
                      value={newProduct.quantity}
                      onChange={(e) => setNewProduct({ ...newProduct, quantity: e.target.value })}
                      placeholder={`E.g. 10 ${newProduct.unit || 'units'}`}
                      className="w-full pl-3 pr-14 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-semibold"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-black text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 uppercase font-mono pointer-events-none">
                      {newProduct.unit || 'units'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1">Unit *</label>
                  <select
                    value={newProduct.unit}
                    onChange={(e) => setNewProduct({ ...newProduct, unit: e.target.value })}
                    className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-semibold"
                  >
                    <option value="kg">kg</option>
                    <option value="box">box</option>
                    <option value="gm">gm</option>
                    <option value="ml">ml</option>
                    <option value="tones">tones</option>
                    <option value="quintals">quintals</option>
                    <option value="pack">pack</option>
                    <option value="liter">liter</option>
                    <option value="piece">piece</option>
                  </select>
                </div>
              </div>

              {/* Product Image URL */}
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1">Image URL</label>
                <input
                  type="text"
                  value={newProduct.image}
                  onChange={(e) => setNewProduct({ ...newProduct, image: e.target.value })}
                  placeholder="https://images.unsplash.com/photo-..."
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-body"
                />
              </div>

              {/* Fulfillment / Delivery Option */}
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase block mb-1">
                  Fulfillment / Delivery Option *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewProduct(prev => ({ ...prev, isDeliverable: true, fulfillmentType: 'deliverable' }))}
                    className={`p-2.5 rounded-2xl border text-xs font-bold transition-all text-left flex items-center gap-2 cursor-pointer ${newProduct.isDeliverable !== false && newProduct.fulfillmentType !== 'non_deliverable'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 shadow-2xs'
                        : 'border-slate-200 text-slate-600 bg-slate-50/50'
                      }`}
                  >
                    <Truck size={15} className="text-emerald-600 shrink-0" />
                    <div>
                      <span className="block font-headings text-xs font-bold">Deliverable 🚚</span>
                      <span className="text-[10px] text-slate-400 font-normal block font-body">Home Delivery</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewProduct(prev => ({ ...prev, isDeliverable: false, fulfillmentType: 'non_deliverable' }))}
                    className={`p-2.5 rounded-2xl border text-xs font-bold transition-all text-left flex items-center gap-2 cursor-pointer ${newProduct.isDeliverable === false || newProduct.fulfillmentType === 'non_deliverable'
                        ? 'border-amber-500 bg-amber-50 text-amber-900 shadow-2xs'
                        : 'border-slate-200 text-slate-600 bg-slate-50/50'
                      }`}
                  >
                    <Store size={15} className="text-amber-600 shrink-0" />
                    <div>
                      <span className="block font-headings text-xs font-bold">Non-Deliverable 🚜</span>
                      <span className="text-[10px] text-slate-400 font-normal block font-body">Farm Pickup Only</span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setShowAddProductModal(false); setEditingProductId(null); }}
                  className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  {editingProductId ? 'Update Product' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Add Stay Accommodation Choice Modal (Edit Mode) ─────────────── */}
      {showAddAccModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm transition-opacity"
          onClick={() => setShowAddAccModal(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden text-left p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-800 text-base font-headings flex items-center gap-2">
                {editingAccId ? '✏️ Edit Stay / Accommodation Choice' : '🛖 Add Stay / Accommodation Choice'}
              </h3>
              <button onClick={() => setShowAddAccModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveNewAcc} className="space-y-3">
              {/* 1. Stay Title Section matching Crops/Produce UI Pattern */}
              <div className="space-y-3 p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 text-left">
                {/* Header */}
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-slate-600 font-headings">
                  <span>🛖 STAY TITLE / ACCOMMODATION TYPE *</span>
                </div>

                {/* Selected Stay Title Tag Display */}
                {newAcc.title && (
                  <div className="flex flex-wrap gap-2">
                    <span className="bg-emerald-600 text-white px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-2 shadow-xs">
                      🛖 {newAcc.title}
                      <button
                        type="button"
                        onClick={() => setNewAcc(prev => ({ ...prev, title: '' }))}
                        className="text-white hover:text-rose-200 font-black cursor-pointer text-sm leading-none"
                        title="Clear title"
                      >
                        ×
                      </button>
                    </span>
                  </div>
                )}

                {/* Manual Input Row with + Add Button */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manualStayTitleInput}
                    onChange={(e) => setManualStayTitleInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (manualStayTitleInput.trim()) {
                          setNewAcc(prev => ({ ...prev, title: manualStayTitleInput.trim() }));
                          setManualStayTitleInput('');
                        }
                      }
                    }}
                    placeholder="Type stay name and press Enter (e.g. Mud Huts, Camping Tents)..."
                    className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-medium font-body flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (manualStayTitleInput.trim()) {
                        setNewAcc(prev => ({ ...prev, title: manualStayTitleInput.trim() }));
                        setManualStayTitleInput('');
                      }
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer shadow-xs"
                  >
                    + Add
                  </button>
                </div>

                {/* Suggested Chips Section */}
                <div className="space-y-1.5 pt-1 border-t border-slate-200/60">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider font-headings">
                      SUGGESTED STAY OPTIONS (CLICK TO SELECT):
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowMoreAccommodations(!showMoreAccommodations)}
                      className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer"
                    >
                      {showMoreAccommodations ? 'Show Less' : `+ Others (${EXTRA_ACCOMMODATIONS.length} more)`}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(showMoreAccommodations ? [...INITIAL_ACCOMMODATIONS, ...EXTRA_ACCOMMODATIONS] : INITIAL_ACCOMMODATIONS).map((chip, idx) => {
                      const isSelected = newAcc.title.toLowerCase().trim() === chip.toLowerCase().trim();
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setNewAcc(prev => ({ ...prev, title: '' }));
                            } else {
                              setNewAcc(prev => ({ ...prev, title: chip }));
                            }
                          }}
                          className={`px-3 py-1 rounded-full text-xs font-bold transition-all border cursor-pointer active:scale-95 flex items-center gap-1 ${isSelected
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-700'
                            }`}
                        >
                          <span>{chip}</span>
                          {isSelected ? <span>✓</span> : <span className="text-slate-400 text-[10px]">+</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 3. Quantity of Rooms & Room Capacity (Guests) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-100">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase font-headings">Quantity of Rooms *</label>
                  <input
                    type="text"
                    value={newAcc.roomQuantity}
                    onChange={(e) => setNewAcc({ ...newAcc, roomQuantity: e.target.value })}
                    placeholder="E.g. 2 Rooms or 5 Huts"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-bold"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {['1 Room', '2 Rooms', '3 Rooms', '4 Rooms', '5 Rooms', '10 Rooms'].map(opt => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setNewAcc({ ...newAcc, roomQuantity: opt })}
                        className={`px-2 py-0.5 rounded text-[9px] font-extrabold border transition-all cursor-pointer ${newAcc.roomQuantity === opt
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-emerald-400'
                          }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase font-headings">Room Capacity (Guests) *</label>
                  <input
                    type="text"
                    value={newAcc.roomCapacity}
                    onChange={(e) => setNewAcc({ ...newAcc, roomCapacity: e.target.value })}
                    placeholder="E.g. 2 Persons or 4 Persons"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-bold"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {['1 Person', '2 Persons', '3 Persons', '4 Persons', '5+ Persons'].map(cap => (
                      <button
                        key={cap}
                        type="button"
                        onClick={() => setNewAcc({ ...newAcc, roomCapacity: cap })}
                        className={`px-2 py-0.5 rounded text-[9px] font-extrabold border transition-all cursor-pointer ${newAcc.roomCapacity === cap
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-emerald-400'
                          }`}
                      >
                        {cap}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 4. Stay / Accommodation Price (₦) */}
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase font-headings flex items-center justify-between">
                  <span>Stay / Accommodation Price (₦)</span>
                  <span className="text-[10px] text-amber-700 font-bold normal-case font-body">(Excluded from visit farm Entry)</span>
                </label>
                <div className="relative mt-1">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs pointer-events-none">₦</span>
                  <input
                    type="text"
                    value={newAcc.price}
                    onChange={(e) => setNewAcc({ ...newAcc, price: e.target.value })}
                    placeholder="E.g. 1500 or Free"
                    className="w-full pl-8 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-semibold"
                  />
                </div>
                {/* Price preset chips */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className="text-[10px] font-bold text-slate-400 self-center font-headings">Presets:</span>
                  {['Free', '₦500 / night', '₦1,000 / night', '₦1,500 / night', '₦2,000 / night'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewAcc({ ...newAcc, price: preset })}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${newAcc.price === preset
                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-amber-400'
                        }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* 5. Short Description */}
              <div>
                <label className="text-[11px] font-bold text-slate-700 uppercase">Short Description</label>
                <textarea
                  rows="2"
                  value={newAcc.desc}
                  onChange={(e) => setNewAcc({ ...newAcc, desc: e.target.value })}
                  placeholder="Describe experience e.g. Cool eco-huts built with natural mud"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none resize-none focus:border-emerald-500 font-body"
                ></textarea>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddAccModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  {editingAccId ? 'Update Stay Option' : 'Add Stay Option'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Lightbox Full Screen Image Modal ───────────────────────────── */}
      {lightboxIndex !== null && activeGallery[lightboxIndex] && (
        <div
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-4 text-white animate-fade-in"
          onClick={() => setLightboxIndex(null)}
        >
          <button
            onClick={() => setLightboxIndex(null)}
            className="absolute top-6 right-6 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <X size={24} />
          </button>

          <div className="relative max-w-4xl max-h-[80vh] w-full flex items-center justify-center p-2" onClick={(e) => e.stopPropagation()}>
            <img
              src={activeGallery[lightboxIndex].url}
              alt={activeGallery[lightboxIndex].caption || 'Farm Photo'}
              className="max-w-full max-h-[75vh] object-contain rounded-2xl shadow-2xl border border-white/20"
            />

            {/* Prev / Next Navigation Arrows */}
            {activeGallery.length > 1 && (
              <>
                <button
                  onClick={() => setLightboxIndex((lightboxIndex - 1 + activeGallery.length) % activeGallery.length)}
                  className="absolute left-2 p-3.5 rounded-full bg-black/65 hover:bg-black/90 text-white border border-white/20 transition-all active:scale-95 font-bold text-xl"
                >
                  ‹
                </button>
                <button
                  onClick={() => setLightboxIndex((lightboxIndex + 1) % activeGallery.length)}
                  className="absolute right-2 p-3.5 rounded-full bg-black/65 hover:bg-black/90 text-white border border-white/20 transition-all active:scale-95 font-bold text-xl"
                >
                  ›
                </button>
              </>
            )}
          </div>

          {activeGallery[lightboxIndex].caption && (
            <p className="mt-4 text-sm font-bold font-headings text-slate-200 bg-black/60 px-5 py-2 rounded-full border border-white/20 shadow-md">
              {activeGallery[lightboxIndex].caption} ({lightboxIndex + 1} of {activeGallery.length})
            </p>
          )}
        </div>
      )}

      {/* ── Booking Modal Dialog ────────────────────────────────────────── */}
      <FarmBookingModal
        showBookingModal={showBookingModal}
        setShowBookingModal={setShowBookingModal}
        farm={farm}
        bookingDate={bookingDate}
        setBookingDate={setBookingDate}
        visitorsCount={visitorsCount}
        setVisitorsCount={setVisitorsCount}
        includeStay={includeStay}
        setIncludeStay={setIncludeStay}
        selectedAccommodation={selectedAccommodation}
        setSelectedAccommodation={setSelectedAccommodation}
        selectedRoomsCount={selectedRoomsCount}
        setSelectedRoomsCount={setSelectedRoomsCount}
        submittingBooking={submittingBooking}
        bookingSuccess={bookingSuccess}
        handleConfirmBooking={handleConfirmBooking}
        isFullyBooked={isFullyBooked}
        availableSlotsForDate={availableSlotsForDate}
        bookedCountForDate={bookedCountForDate}
        DAILY_MAX_CAPACITY={DAILY_MAX_CAPACITY}
        isFree={isFree}
        existingFarmBookings={existingFarmBookings}
      />

      {/* ── Add Customer Review Popup Modal ───────────────────────────── */}
      <FarmReviewModal
        showAddReviewModal={showAddReviewModal}
        setShowAddReviewModal={setShowAddReviewModal}
        newReviewForm={newReviewForm}
        setNewReviewForm={setNewReviewForm}
        handleSaveCustomerReview={handleSaveCustomerReview}
      />

      {/* Custom Save Success Popup Modal */}
      {showSaveSuccessModal && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-emerald-100 space-y-6 text-center animate-scale-up">
            <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner border border-emerald-200/60">
              <CheckCircle size={34} />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl font-extrabold text-slate-900 font-headings">
                Farm Page Saved Live! 🎉
              </h3>
              <p className="text-xs text-slate-600 font-medium leading-relaxed font-body">
                Your live farm edits, crops, stay options, photo gallery, and products have been saved successfully!
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowSaveSuccessModal(false)}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3.5 px-6 rounded-2xl text-xs uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/20 active:scale-95 cursor-pointer font-headings"
              >
                Awesome, Got It!
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Edit Photo Modal */}
      <EditPhotoModal
        showEditPhotoModal={showEditPhotoModal}
        setShowEditPhotoModal={setShowEditPhotoModal}
        photoToEdit={photoToEdit}
        handleSaveEditedPhoto={handleSaveEditedPhoto}
      />
    </div>
  );
}
