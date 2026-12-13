import { Product } from '../types';
import { INITIAL_PRODUCTS } from '../data/products';
import { sanitizeAppProduct, sanitizeImageUrl, sanitizeMerchantUrl } from './catalogSanitizer';
import {
  normalizeProductBarcodeFields,
  sanitizeExternalMetadataSource,
} from '../shared/barcodeUtils';
import {
  StorageScope,
  USER_SCOPED_KEYS,
  getActiveStorageScope,
  readScopedJson,
  writeScopedJson,
} from './userStorage';
import {
  areEquivalentProductIds,
  isProductIdInListOrAlias,
  normalizeCustomShelves,
  resolveCanonicalProductId,
} from './productIdentity';

export interface AdminOrder {
  id: string;
  orderNumber: string;
  userName: string;
  userEmail: string;
  productName: string;
  size: string;
  totalEgp: number;
  status: 'Pending' | 'Shipped' | 'Delivered' | 'Returned';
  trackingNumber: string;
  date: string;
  itemsCount: number;
}

export interface AdminReview {
  id: string;
  userName: string;
  productName: string;
  rating: number;
  reviewText: string;
  status: 'Approved' | 'Pending' | 'Rejected';
  date: string;
  likes: number;
}

export interface CustomShelf {
  id: string;
  name: string;
  description: string;
  coverImage: string;
  productIds: string[];
  createdAt: string;
}

const STORAGE_PRODUCTS_KEY = 'zawq_catalog_products';
const STORAGE_ORDERS_KEY = 'zawq_admin_orders';
const STORAGE_REVIEWS_KEY = 'zawq_admin_reviews';

const INITIAL_ORDERS: AdminOrder[] = [
  {
    id: 'ord-101',
    orderNumber: '#2101001',
    userName: 'Sara Al-Fassi',
    userEmail: 'sara.fassi@gmail.com',
    productName: 'The Ordinary Niacinamide 10% (Sample Box)',
    size: '15ml',
    totalEgp: 150,
    status: 'Shipped',
    trackingNumber: 'EG-94876541',
    date: 'May 10, 2026',
    itemsCount: 3,
  },
  {
    id: 'ord-102',
    orderNumber: '#2101002',
    userName: 'Nour Al-Natsheh',
    userEmail: 'nour.natsheh@outlook.com',
    productName: 'La Roche-Posay Effaclar Gel',
    size: '5ml',
    totalEgp: 95,
    status: 'Shipped',
    trackingNumber: 'EG-45876342',
    date: 'May 10, 2026',
    itemsCount: 1,
  },
  {
    id: 'ord-103',
    orderNumber: '#2101003',
    userName: 'Habiba Al-Aswany',
    userEmail: 'habiba.aswany@gmail.com',
    productName: 'Beauty of Joseon Relief Sun',
    size: '10ml',
    totalEgp: 120,
    status: 'Pending',
    trackingNumber: 'EG-90113436',
    date: 'May 09, 2026',
    itemsCount: 2,
  },
  {
    id: 'ord-104',
    orderNumber: '#2101004',
    userName: 'Layla Al-Khatib',
    userEmail: 'layla.k@yahoo.com',
    productName: 'COSRX Snail Mucin 96 Essence',
    size: '5ml',
    totalEgp: 110,
    status: 'Pending',
    trackingNumber: 'EG-24123456',
    date: 'May 09, 2026',
    itemsCount: 1,
  },
  {
    id: 'ord-105',
    orderNumber: '#2101005',
    userName: 'Fatma Al-Sayed',
    userEmail: 'fatma.sayed@gmail.com',
    productName: 'Custom Glow Routine Sample Box',
    size: '15ml',
    totalEgp: 150,
    status: 'Delivered',
    trackingNumber: 'EG-34234567',
    date: 'May 08, 2026',
    itemsCount: 3,
  },
  {
    id: 'ord-106',
    orderNumber: '#2101006',
    userName: 'Mariam Ibrahim',
    userEmail: 'mariam.ibrahim@gmail.com',
    productName: 'SkinCeuticals C E Ferulic 2ml',
    size: '2ml',
    totalEgp: 220,
    status: 'Delivered',
    trackingNumber: 'EG-56751422',
    date: 'May 07, 2026',
    itemsCount: 1,
  },
];

const INITIAL_REVIEWS: AdminReview[] = [
  {
    id: 'rev-201',
    userName: 'Dina Ahmed',
    productName: 'The Ordinary Niacinamide 10%',
    rating: 5,
    reviewText: 'Great product! Really helped control oil around my T-zone in Cairo heat without drying.',
    status: 'Approved',
    date: 'May 10, 2026',
    likes: 24,
  },
  {
    id: 'rev-202',
    userName: 'Salma Nasser',
    productName: 'La Roche-Posay Effaclar Serum',
    rating: 5,
    reviewText: 'Cleared my pores within two weeks without stripping my barrier. Worth every pound!',
    status: 'Approved',
    date: 'May 09, 2026',
    likes: 19,
  },
  {
    id: 'rev-203',
    userName: 'Hana Othman',
    productName: 'Beauty of Joseon Glow Serum',
    rating: 4,
    reviewText: 'Gives nice dewy finish. Perfect under makeup, very lightweight propolis formula.',
    status: 'Pending',
    date: 'May 09, 2026',
    likes: 7,
  },
  {
    id: 'rev-204',
    userName: 'Amina Khaled',
    productName: 'COSRX Snail Mucin',
    rating: 5,
    reviewText: 'Hydration holy grail! My skin barrier feels restored after sunburn in North Coast.',
    status: 'Pending',
    date: 'May 08, 2026',
    likes: 12,
  },
  {
    id: 'rev-205',
    userName: 'Yasmine Badran',
    productName: 'SkinCeuticals C E Ferulic',
    rating: 5,
    reviewText: 'Amazing brightening result. A bit pricey, so comparing gentler Vitamin C alternatives helped me decide.',
    status: 'Approved',
    date: 'May 07, 2026',
    likes: 31,
  },
];

const INITIAL_SHELVES: CustomShelf[] = [
  {
    id: 'shelf-summer',
    name: 'Summer Routine (روتين الصيف)',
    description: 'Lightweight, sebum-controlling essentials for hot Egyptian summers.',
    coverImage: '/assets/images/hero_skincare_bottles_stone_1792766346523.jpg',
    productIds: ['lrp-effaclar', 'ordinary-niacinamide', 'boj-glow-serum'],
    createdAt: 'May 2026',
  },
  {
    id: 'shelf-brightening',
    name: 'Brightening & Dark Spots (تفتيح ونضارة)',
    description: 'Serums loaded with Vitamin C, Niacinamide, and gentle exfoliants.',
    coverImage: '/assets/images/product_glow_serum_dropper_1792766349258.jpg',
    productIds: ['skinceuticals-ce', 'ordinary-niacinamide'],
    createdAt: 'May 2026',
  },
  {
    id: 'shelf-barrier',
    name: 'Barrier Repair & Hydration (ترميم وتغذية)',
    description: 'Soothing formulas with snail mucin, ceramides, and hyaluronic acid.',
    coverImage: '',
    productIds: ['cosrx-snail', 'lrp-hyalu-b5'],
    createdAt: 'May 2026',
  },
];

class ZawqStore {
  private products: Product[] = [];
  private orders: AdminOrder[] = [];
  private reviews: AdminReview[] = [];
  private shelves: CustomShelf[] = [];
  private scope: StorageScope = getActiveStorageScope();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.loadState();
  }

  private loadShelvesForScope(scope: StorageScope): CustomShelf[] {
    const stored = readScopedJson<CustomShelf[] | null>(
      scope,
      USER_SCOPED_KEYS.CUSTOM_SHELVES,
      null
    );
    if (Array.isArray(stored)) {
      return normalizeCustomShelves(stored).map((shelf) => ({
        ...shelf,
        name: typeof shelf.name === 'string' && shelf.name.trim() ? shelf.name : 'Shelf',
        description: typeof shelf.description === 'string' ? shelf.description : '',
        coverImage: typeof shelf.coverImage === 'string' ? shelf.coverImage : '',
        createdAt: typeof shelf.createdAt === 'string' ? shelf.createdAt : '',
      }));
    }
    return scope === 'guest' ? normalizeCustomShelves(INITIAL_SHELVES) : [];
  }

  private loadState() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const storedProds = localStorage.getItem(STORAGE_PRODUCTS_KEY);
        const rawProducts: Product[] = storedProds ? JSON.parse(storedProds) : INITIAL_PRODUCTS;
        this.products = Array.isArray(rawProducts)
          ? rawProducts.map((p) => sanitizeAppProduct(p))
          : INITIAL_PRODUCTS.map((p) => sanitizeAppProduct(p));

        const storedOrders = localStorage.getItem(STORAGE_ORDERS_KEY);
        this.orders = storedOrders ? JSON.parse(storedOrders) : INITIAL_ORDERS;

        const storedReviews = localStorage.getItem(STORAGE_REVIEWS_KEY);
        this.reviews = storedReviews ? JSON.parse(storedReviews) : INITIAL_REVIEWS;

        this.shelves = this.loadShelvesForScope(this.scope);
      } else {
        this.products = INITIAL_PRODUCTS.map((p) => sanitizeAppProduct(p));
        this.orders = INITIAL_ORDERS;
        this.reviews = INITIAL_REVIEWS;
        this.shelves = this.loadShelvesForScope(this.scope);
      }
    } catch {
      this.products = INITIAL_PRODUCTS.map((p) => sanitizeAppProduct(p));
      this.orders = INITIAL_ORDERS;
      this.reviews = INITIAL_REVIEWS;
      this.shelves = this.scope === 'guest' ? normalizeCustomShelves(INITIAL_SHELVES) : [];
    }
  }

  public getScope(): StorageScope {
    return this.scope;
  }

  public setScope(nextScope: StorageScope) {
    if (this.scope === nextScope) return;
    this.scope = nextScope;
    this.shelves = this.loadShelvesForScope(nextScope);
    this.notify();
  }

  public reloadShelvesFromScope() {
    this.shelves = this.loadShelvesForScope(this.scope);
    this.notify();
  }

  public replaceShelvesForScope(targetScope: StorageScope, nextShelves: CustomShelf[]) {
    const sanitized = normalizeCustomShelves(nextShelves).map((shelf) => ({
      ...shelf,
      name: typeof shelf.name === 'string' && shelf.name.trim() ? shelf.name : 'Shelf',
      description: typeof shelf.description === 'string' ? shelf.description : '',
      coverImage: typeof shelf.coverImage === 'string' ? shelf.coverImage : '',
      createdAt: typeof shelf.createdAt === 'string' ? shelf.createdAt : '',
    }));
    writeScopedJson(targetScope, USER_SCOPED_KEYS.CUSTOM_SHELVES, sanitized);
    if (this.scope === targetScope) {
      this.shelves = sanitized;
      this.notify();
    }
  }

  public reloadFromStorage() {
    this.loadState();
    this.notify();
  }

  private saveCatalogState() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(STORAGE_PRODUCTS_KEY, JSON.stringify(this.products));
        localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(this.orders));
        localStorage.setItem(STORAGE_REVIEWS_KEY, JSON.stringify(this.reviews));
      }
    } catch (e) {
      console.warn('Failed to persist catalog to localStorage', e);
    }
    this.notify();
  }

  private saveShelvesState() {
    writeScopedJson(this.scope, USER_SCOPED_KEYS.CUSTOM_SHELVES, this.shelves);
    this.notify();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  // --- Products ---
  public getProducts(): Product[] {
    return [...this.products];
  }

  public syncProducts(newProducts: Product[]) {
    const existingIds = new Set(this.products.map((p) => p.id));
    const merged = [...this.products];
    newProducts.forEach((rawProduct) => {
      const p = sanitizeAppProduct(rawProduct);
      if (!existingIds.has(p.id)) {
        merged.push(p);
        existingIds.add(p.id);
      } else {
        const idx = merged.findIndex((m) => m.id === p.id);
        if (idx !== -1) {
          merged[idx] = sanitizeAppProduct({ ...merged[idx], ...p });
        }
      }
    });
    this.products = merged;
    this.saveCatalogState();
  }

  public addProduct(product: Partial<Product>): Product {
    const cleanImage = sanitizeImageUrl(product.imageUrl);
    const barcodeFields = normalizeProductBarcodeFields(
      product.barcode,
      product.gtinType,
      product.normalizedBarcode
    );
    const cleanExternalMeta =
      product.externalMetadataSource !== undefined
        ? sanitizeExternalMetadataSource(product.externalMetadataSource)
        : undefined;

    const newProd: Product = sanitizeAppProduct({
      id: product.id || `prod-${Date.now()}`,
      name: product.name || 'New Product',
      nameAr: product.nameAr || product.name || 'منتج جديد',
      brand: product.brand || 'Zawq Brand',
      category: product.category || 'Skincare',
      skinTypes: product.skinTypes || ['All'],
      size: product.size || '',
      sampleSize: typeof product.sampleSize === 'string' && product.sampleSize.trim() ? product.sampleSize.trim() : null,
      priceEgp: typeof product.priceEgp === 'number' && product.priceEgp > 0 ? product.priceEgp : null,
      samplePriceEgp: typeof product.samplePriceEgp === 'number' && product.samplePriceEgp > 0 ? product.samplePriceEgp : null,
      rating: typeof product.rating === 'number' && product.rating > 0 && product.rating <= 5 ? product.rating : null,
      reviewsCount: typeof product.reviewsCount === 'number' && product.reviewsCount > 0 ? product.reviewsCount : null,
      imageUrl: cleanImage,
      galleryUrls: product.galleryUrls,
      isVegan: product.isVegan ?? false,
      isCrueltyFree: product.isCrueltyFree ?? false,
      inStock: typeof product.inStock === 'boolean' ? product.inStock : null,
      availabilityStatus: product.availabilityStatus ?? (typeof product.inStock === 'boolean' ? (product.inStock ? 'in_stock' : 'out_of_stock') : 'unavailable'),
      storesCount: typeof product.storesCount === 'number' && product.storesCount > 0 ? product.storesCount : null,
      description: product.description || '',
      descriptionAr: product.descriptionAr,
      benefits: product.benefits || [],
      ingredients: product.ingredients || [],
      amazonUrl: sanitizeMerchantUrl(product.amazonUrl),
      sourceType: product.sourceType,
      barcode: barcodeFields.barcode,
      gtinType: barcodeFields.gtinType,
      normalizedBarcode: barcodeFields.normalizedBarcode,
      ...(cleanExternalMeta !== undefined ? { externalMetadataSource: cleanExternalMeta } : {}),
      texture: product.texture,
      fragranceProfile: product.fragranceProfile,
      priceVerified: product.priceVerified === true,
      priceType: product.priceType,
      priceSource: product.priceSource,
      lastVerifiedAt: product.lastVerifiedAt ?? null,
      lastUpdatedAt: product.lastUpdatedAt || new Date().toISOString(),
      sourceSeller: product.sourceSeller,
      claims: product.claims,
      limitations: product.limitations,
    });
    this.products = [newProd, ...this.products];
    this.saveCatalogState();
    return newProd;
  }

  public upsertProduct(product: Product): Product {
    const clean = sanitizeAppProduct(product);
    const existingIndex = this.products.findIndex((p) => p.id === clean.id);
    if (existingIndex === -1) {
      this.products = [clean, ...this.products];
    } else {
      this.products = this.products.map((p, idx) =>
        idx === existingIndex ? sanitizeAppProduct({ ...p, ...clean, id: p.id }) : p
      );
    }
    this.saveCatalogState();
    return clean;
  }

  public deleteProduct(id: string) {
    this.products = this.products.filter((p) => p.id !== id);
    this.saveCatalogState();
  }

  public updateProduct(id: string, updates: Partial<Product>): Product | null {
    let updatedProduct: Product | null = null;
    this.products = this.products.map((p) => {
      if (p.id !== id) return p;
      const mergedBarcodeUpdate =
        'barcode' in updates || 'normalizedBarcode' in updates || 'gtinType' in updates
          ? normalizeProductBarcodeFields(
              'barcode' in updates ? updates.barcode : p.barcode,
              'gtinType' in updates ? updates.gtinType : undefined,
              'normalizedBarcode' in updates
                ? updates.normalizedBarcode
                : 'barcode' in updates
                ? undefined
                : p.normalizedBarcode
            )
          : null;
      const mergedExternalMeta =
        'externalMetadataSource' in updates
          ? sanitizeExternalMetadataSource(updates.externalMetadataSource)
          : undefined;

      updatedProduct = sanitizeAppProduct({
        ...p,
        ...updates,
        ...(mergedBarcodeUpdate
          ? {
              barcode: mergedBarcodeUpdate.barcode,
              gtinType: mergedBarcodeUpdate.gtinType,
              normalizedBarcode: mergedBarcodeUpdate.normalizedBarcode,
            }
          : {}),
        ...('externalMetadataSource' in updates
          ? { externalMetadataSource: mergedExternalMeta }
          : {}),
        id: p.id,
        lastUpdatedAt: new Date().toISOString(),
      });
      return updatedProduct;
    });
    if (updatedProduct) {
      this.saveCatalogState();
    }
    return updatedProduct;
  }

  // --- Orders ---
  public getOrders(): AdminOrder[] {
    return [...this.orders];
  }

  public addOrder(order: Omit<AdminOrder, 'id'>) {
    const newOrder: AdminOrder = {
      ...order,
      id: `ord-${Date.now()}`,
    };
    this.orders = [newOrder, ...this.orders];
    this.saveCatalogState();
    return newOrder;
  }

  public updateOrderStatus(id: string, status: AdminOrder['status']) {
    this.orders = this.orders.map((o) => (o.id === id ? { ...o, status } : o));
    this.saveCatalogState();
  }

  // --- Reviews ---
  public getReviews(): AdminReview[] {
    return [...this.reviews];
  }

  public approveReview(id: string) {
    this.reviews = this.reviews.map((r) => (r.id === id ? { ...r, status: 'Approved' } : r));
    this.saveCatalogState();
  }

  public deleteReview(id: string) {
    this.reviews = this.reviews.filter((r) => r.id !== id);
    this.saveCatalogState();
  }

  // --- Custom Shelves (Information Architecture & Custom Organization) ---
  public getShelves(): CustomShelf[] {
    return [...this.shelves];
  }

  public createShelf(name: string, description: string, coverImage?: string): CustomShelf {
    const cleanCoverImage =
      sanitizeImageUrl(coverImage) || '/assets/images/hero_skincare_bottles_stone_1792766346523.jpg';
    const newShelf: CustomShelf = {
      id: `shelf-${Date.now()}`,
      name,
      description: description || 'Personal curated shelf in my Zawq beauty library.',
      coverImage: cleanCoverImage,
      productIds: [],
      createdAt: 'Just now',
    };
    this.shelves = [newShelf, ...this.shelves];
    this.saveShelvesState();
    return newShelf;
  }

  public addProductToShelf(shelfId: string, productId: string) {
    const canonicalId = resolveCanonicalProductId(productId);
    this.shelves = this.shelves.map((s) => {
      if (s.id === shelfId) {
        if (isProductIdInListOrAlias(s.productIds, canonicalId)) return s;
        return { ...s, productIds: [...s.productIds, canonicalId] };
      }
      return s;
    });
    this.saveShelvesState();
  }

  public removeProductFromShelf(shelfId: string, productId: string) {
    this.shelves = this.shelves.map((s) => {
      if (s.id === shelfId) {
        return {
          ...s,
          productIds: s.productIds.filter((id) => !areEquivalentProductIds(id, productId)),
        };
      }
      return s;
    });
    this.saveShelvesState();
  }

  public updateShelf(shelfId: string, updates: Partial<Pick<CustomShelf, 'name' | 'description' | 'coverImage'>>) {
    const sanitizedUpdates = {
      ...updates,
      ...(updates.coverImage !== undefined ? { coverImage: sanitizeImageUrl(updates.coverImage) } : {}),
    };
    this.shelves = this.shelves.map((s) => {
      if (s.id === shelfId) {
        return { ...s, ...sanitizedUpdates };
      }
      return s;
    });
    this.saveShelvesState();
  }

  public deleteShelf(shelfId: string) {
    this.shelves = this.shelves.filter((s) => s.id !== shelfId);
    this.saveShelvesState();
  }
}

export const zawqStore = new ZawqStore();
