/**
 * Formats numeric amounts as Nigerian Naira currency.
 */
export const formatCurrency = (value) =>
  `₦${Number(value || 0).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

/**
 * Default Home Page content for Admin customization
 */
export const DEFAULT_HOME_CONTENT = {
  // Hero
  heroHeadline: "Fresh fruits & Vegetables Directly From Farms",
  heroDescription: "Connect directly with local farmers. Freshly harvested vegetables, fruits, and pure dairy products delivered to your door in hours.",
  heroImage: "https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&q=80",

  // Special Offers & Banners
  promo1Title: "Fresh Fruit Harvest Box",
  promo1Desc: "Get a handpicked assortment of fresh seasonal fruits including strawberries, apples, and oranges.",
  promo1Code: "FRUIT20",
  promo2Title: "Bulk Veggies Discount",
  promo2Desc: "Stock up your kitchen with potatoes, onions, tomatoes, and greens. Harvested fresh and shipped in bulk.",
  promo2Code: "BULK15",

  // Why Choose FarmForUs?
  whyTitle: "Why Choose FarmForUs?",
  whySubtitle: "We bridge the gap between farmers and consumers, ensuring you get the freshest produce while supporting local vendors.",
  why1Title: "Premium Fresh",
  why1Desc: "Sourced directly from local farmers ensuring maximum freshness, nutritional value, and unbelievable taste.",
  why2Title: "Fast Delivery",
  why2Desc: "Lightning fast delivery straight to your doorstep within hours of harvesting from the nearest farms.",
  why3Title: "Quality Assured",
  why3Desc: "Rigorous quality checks at every step to ensure you get only the finest and safest selection of produce.",

  // Farm-to-Table Process
  processTitle: "Our Farm-to-Table Process",
  processSubtitle: "We maintain a clean, temperature-controlled, and highly efficient network to ship fresh products from local soil directly to your shelf.",
  process1Title: "1. Fresh Harvest",
  process1Desc: "Farmers pick fresh produce only after you place your order to ensure peak flavor.",
  process2Title: "2. Eco Packaging",
  process2Desc: "Items are sorted and wrapped in plastic-free biodegradable packets to protect the planet.",
  process3Title: "3. Swift Transit",
  process3Desc: "Delivery partners collect your box immediately and run optimized routes using maps.",
  process4Title: "4. Doorstep Joy",
  process4Desc: "Get contact-free drop off in under 4 hours, and scan farm codes for origin tracing.",

  // What Our Customers Say
  testimonialsTitle: "What Our Customers Say",
  testimonialsSubtitle: "Read verified feedback from home cooks and families who enjoy fresh farm deliveries weekly.",
  test1Quote: "The strawberries are exceptionally sweet and fresh, nothing like the supermarket ones. Plus, knowing it supports local farmers directly makes every order feel great.",
  test1Name: "Sarah J.",
  test1Role: "Home Cook",
  test2Quote: "The bulk veggie box is a life saver for my meal prep. Everything stays crisp for over a week, and delivery is consistently quick. Highly recommended!",
  test2Name: "David K.",
  test2Role: "Fitness Enthusiast",
  test3Quote: "We booked a farm tour weekend slots via 'Visit Farms' link, and our kids absolutely loved picking fruits and seeing cows. A perfect weekend refreshment setup!",
  test3Name: "Emma L.",
  test3Role: "Parent",
  test4Quote: "Ordering farm-fresh vegetables directly through FarmForUs saved our kitchen over 20% on wholesale costs while improving our dish quality tremendously.",
  test4Name: "Babatunde Adeleke",
  test4Role: "Lagos Eatery Chef & Owner",
  test5Quote: "Pure cow ghee and raw honey jars from local farms are unbeatable in quality. You can taste the genuine purity in every single spoonful!",
  test5Name: "Amina Bello",
  test5Role: "Healthy Living Advocate, Abuja",
  test6Quote: "The live order tracking map and rider contact details give me total peace of mind. Delivery always arrives right on time before breakfast!",
  test6Name: "Michael Rodriguez",
  test6Role: "Daily Shopper",

  // About FarmForUs
  aboutHeadline: "About FarmForUs",
  aboutText1: "We are committed to providing the freshest, highest quality produce directly from our farms to your table. Our mission is to support local farmers while delivering exceptional products that nourish your family.",
  aboutText2: "Every product is carefully selected, harvested at peak ripeness, and delivered with care to ensure you receive only the best nature has to offer.",
  aboutImage: "https://images.unsplash.com/photo-1500651230702-0e2d8a49d4ad?w=600&q=80"
};
