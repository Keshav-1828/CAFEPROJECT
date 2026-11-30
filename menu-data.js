/* One menu and cafe config, used by the browser and the server. */
(function (root) {
  const config = {
    name: 'Marmalade',
    city: 'Bengaluru',
    addressLine1: '14 Gulmohar Lane',
    addressLine2: 'Indiranagar, Bengaluru 560038',
    landmark: 'Opposite Indiranagar Park — look for the marigold awning and our very small indie dog.',
    phoneDisplay: '+91 80 4123 2021',
    phoneHref: 'tel:+918041232021',
    email: 'hello@marmalade.in',
    hoursDisplay: '8am — 9pm',
    hoursShort: '8—9',
    hoursPill: 'Open till 9',
    openHour: 8,
    closeHour: 21,
    currency: 'INR',
    locale: 'en-IN',
    taxRate: 0.05,
    taxLabel: 'GST 5%',
    featuredSlug: 'ghee-banana-bread',
    categories: ['Coffee', 'Chai & Coolers', 'Bakery', 'All-day'],
    categoryColors: {
      Coffee: '#E96A3A',
      'Chai & Coolers': '#84956F',
      Bakery: '#F6C453',
      'All-day': '#E9B8A9'
    }
  };

  const menu = [
    {
      slug: 'chikmagalur-jaggery-latte',
      name: 'Chikmagalur Jaggery Latte',
      description: 'Double-shot Chikmagalur Arabica, silky milk, and a warm drizzle of organic palm jaggery.',
      price_paise: 24000,
      category: 'Coffee',
      emoji: '☕',
      image: 'assets/cafe/coffee.jpg',
      badge: 'most loved',
      tasting_notes: 'Dark chocolate & caramel jaggery'
    },
    {
      slug: 'filter-cortado',
      name: 'South Indian Filter Cortado',
      description: 'Bold estate decoction topped with velvety microfoam. Short, nutty, and comforting.',
      price_paise: 19000,
      category: 'Coffee',
      emoji: '🥜',
      image: 'assets/cafe/coffee.jpg',
      badge: '',
      tasting_notes: 'Roasted hazelnut & decoction'
    },
    {
      slug: 'iced-kaapi-cloud',
      name: 'Iced Kaapi Cloud',
      description: 'Chilled Chikmagalur espresso poured over cold milk and lightly spiced jaggery cream.',
      price_paise: 23000,
      category: 'Coffee',
      emoji: '🧊',
      image: 'assets/cafe/iced.jpg',
      badge: 'new',
      tasting_notes: 'Velvety cold cloud & sweet kaapi'
    },
    {
      slug: 'kesar-masala-chai',
      name: 'Kesar Masala Chai',
      description: 'Assam CTC simmered with crushed green cardamom, fresh ginger, and Kashmir saffron.',
      price_paise: 15000,
      category: 'Chai & Coolers',
      emoji: '🫖',
      image: 'assets/cafe/coffee.jpg',
      badge: 'most loved',
      tasting_notes: 'Kashmir saffron & green cardamom'
    },
    {
      slug: 'cardamom-matcha-latte',
      name: 'Cardamom Matcha Latte',
      description: 'Ceremonial matcha whisked over oat milk with a subtle hint of Malabar cardamom.',
      price_paise: 28000,
      category: 'Chai & Coolers',
      emoji: '🍵',
      image: 'assets/cafe/matcha.jpg',
      badge: 'new',
      tasting_notes: 'Uji matcha & fragrant cardamom'
    },
    {
      slug: 'iced-cocoa-jaggery',
      name: 'Iced Dark Cocoa',
      description: 'Single-origin Idukki dark cocoa, chilled milk, and a swirl of toasted jaggery.',
      price_paise: 22000,
      category: 'Chai & Coolers',
      emoji: '🍫',
      image: 'assets/cafe/iced.jpg',
      badge: '',
      tasting_notes: 'Idukki 70% cocoa & jaggery'
    },
    {
      slug: 'elaichi-cardamom-bun',
      name: 'Elaichi Cardamom Bun',
      description: 'Crisp caramelised edges, pillowy middle, and fragrant Malabar cardamom sugar.',
      price_paise: 18000,
      category: 'Bakery',
      emoji: '🌀',
      image: 'assets/cafe/bun.jpg',
      badge: 'most loved',
      tasting_notes: 'Caramelized crust & cardamom'
    },
    {
      slug: 'ghee-banana-bread',
      name: 'Ghee-Roast Banana Bread',
      description: 'Caramelised Elaichi banana, toasted Kashmir walnuts, and a warm cultured-ghee crust.',
      price_paise: 21000,
      category: 'Bakery',
      emoji: '🍌',
      image: 'assets/cafe/pastry.jpg',
      badge: 'most loved',
      tasting_notes: 'Cultured ghee & roasted walnuts'
    },
    {
      slug: 'gondhoraj-lemon-loaf',
      name: 'Gondhoraj Lemon Loaf',
      description: 'Fragrant Bengal Gondhoraj lime, poppy seeds, and a bright citrus glaze.',
      price_paise: 20000,
      category: 'Bakery',
      emoji: '🍋',
      image: 'assets/cafe/pastry.jpg',
      badge: '',
      tasting_notes: 'Gondhoraj zest & citrus glaze'
    },
    {
      slug: 'chilli-avocado-toast',
      name: 'Chilli-Egg Avocado Toast',
      description: 'Smashed avocado, sunny farm egg, and Guntur chilli crunch on thick sourdough.',
      price_paise: 38000,
      category: 'All-day',
      emoji: '🥑',
      image: 'assets/cafe/toast.jpg',
      badge: 'chef pick',
      tasting_notes: 'Guntur chilli crunch & sourdough'
    },
    {
      slug: 'bombay-grilled-cheese',
      name: 'Bombay Masala Grilled Cheese',
      description: 'Three melted cheeses, spiced sweet corn, and fresh green pudina chutney on grilled bread.',
      price_paise: 34000,
      category: 'All-day',
      emoji: '🧀',
      image: 'assets/cafe/sandwich.jpg',
      badge: 'most loved',
      tasting_notes: 'Triple cheese & mint pudina'
    },
    {
      slug: 'harvest-green-bowl',
      name: 'Indiranagar Harvest Bowl',
      description: 'Crisp greens, roasted sweet potato, spiced chickpeas, avocado, and lemon-tahini dressing.',
      price_paise: 36000,
      category: 'All-day',
      emoji: '🥗',
      image: 'assets/cafe/salad.jpg',
      badge: 'veg',
      tasting_notes: 'Roasted sweet potato & lemon-tahini'
    }
  ];

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { menu, config };
  } else {
    root.MARMALADE_CONFIG = config;
    root.MARMALADE_MENU = menu;
  }
})(this);
