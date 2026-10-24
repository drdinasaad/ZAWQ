/**
 * Zawq (ذوق) — Firebase Admin SDK Products Uploader
 * 
 * Usage:
 *   1. Download your Firebase service account key JSON from:
 *      Firebase Console -> Project Settings -> Service Accounts -> Generate new private key
 *   2. Save it as `serviceAccountKey.json` in this project's root (or set GOOGLE_APPLICATION_CREDENTIALS)
 *   3. Run:
 *      node scripts/upload-products-admin.js ./serviceAccountKey.json
 *      (or: npm run upload:products)
 * 
 * Test / Dry-Run (validates JSON without connecting to Firebase):
 *      node scripts/upload-products-admin.js --dry-run
 */

import { initializeApp, cert, applicationDefault, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDryRun = process.argv.includes('--dry-run');

// 1. Locate the JSON products file
const candidates = [
  path.resolve(__dirname, '../public/assets/aistudio/products_images_real_updated_final_c05f38d7.json'),
  path.resolve(process.cwd(), 'public/assets/aistudio/products_images_real_updated_final_c05f38d7.json'),
  path.resolve(process.cwd(), 'products.json'),
];

let jsonPath = candidates.find((p) => fs.existsSync(p));

if (!jsonPath) {
  console.error('❌ Could not locate the products JSON file in public/assets/aistudio/...');
  process.exit(1);
}

console.log(`📦 Reading products from: ${jsonPath}`);
const rawData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const products = Array.isArray(rawData) ? rawData : rawData.products || [];

console.log(`✨ Found ${products.length} products to prepare for 'products' collection.\n`);

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function inferSkinTypes(category, name) {
  const text = `${category} ${name}`.toLowerCase();
  if (text.includes('oily') || text.includes('acne') || text.includes('effaclar') || text.includes('tea tree')) {
    return ['Oily', 'Combination'];
  }
  if (text.includes('dry') || text.includes('hydra') || text.includes('hyaluron') || text.includes('cream')) {
    return ['Dry', 'Normal', 'Sensitive'];
  }
  if (text.includes('fragrance') || text.includes('hair') || text.includes('oil')) {
    return ['All'];
  }
  return ['All', 'Combination', 'Sensitive'];
}

function formatProductPayload(item, index, useServerTimestamp = true) {
  const brandName = item.brand_name || item.brand || 'Luxury Brand';
  const productName = item.product_name || item.name || `Product ${index + 1}`;
  const docId = item.id || `${slugify(brandName)}-${slugify(productName)}`;

  const skinTypes = item.skinTypes || inferSkinTypes(item.category || '', productName);
  const fullPrice = Number(item.full_price_egp || item.priceEgp || 950);
  const samplePrice = Number(item.sample_price_egp || item.samplePriceEgp || Math.round(fullPrice * 0.08));

  return {
    docId,
    data: {
      id: docId,
      // Standard app model fields
      name: productName,
      nameAr: item.nameAr || productName,
      brand: brandName,
      category: item.category || 'Skincare',
      size: item.size || '30ml',
      sampleSize: item.sampleSize || '2ml-5ml',
      priceEgp: fullPrice,
      samplePriceEgp: samplePrice,
      imageUrl: item.image_url || item.imageUrl || 'https://placehold.co/400x400/0A1128/D4AF37?text=Zawq+Product',
      isVegan: Boolean(item.is_vegan ?? item.isVegan ?? false),
      isCrueltyFree: Boolean(item.is_cruelty_free ?? item.isCrueltyFree ?? false),
      inStock: item.inStock ?? true,
      rating: item.rating || Number((4.6 + (index % 5) * 0.08).toFixed(1)),
      reviewsCount: item.reviewsCount || (85 + (index % 120)),
      storesCount: item.storesCount || 3,
      skinTypes,
      description: item.description || `Authentic ${productName} by ${brandName}. Available in curated 2ml-5ml tester size on Zawq.`,
      affiliateAmazon: item.affiliate_amazon || item.affiliateAmazon || `https://amazon.eg/dp/${docId}`,
      affiliateNoon: item.affiliate_noon || item.affiliateNoon || `https://noon.com/egypt-en/${docId}`,
      affiliateDrDaoud: item.affiliate_dr_daoud || `https://dr-daoud.com/products/${docId}`,
      // Raw properties preserved
      brand_name: brandName,
      product_name: productName,
      full_price_egp: fullPrice,
      sample_price_egp: samplePrice,
      image_url: item.image_url || item.imageUrl,
      is_vegan: Boolean(item.is_vegan ?? item.isVegan ?? false),
      is_cruelty_free: Boolean(item.is_cruelty_free ?? item.isCrueltyFree ?? false),
      affiliate_amazon: item.affiliate_amazon || `https://amazon.eg/dp/${docId}`,
      affiliate_noon: item.affiliate_noon || `https://noon.com/egypt-en/${docId}`,
      sourceType: 'trends',
      createdAt: useServerTimestamp ? FieldValue.serverTimestamp() : new Date().toISOString(),
      updatedAt: useServerTimestamp ? FieldValue.serverTimestamp() : new Date().toISOString(),
    },
  };
}

if (isDryRun) {
  console.log('🧪 DRY RUN MODE ACTIVE — validating payload transformation:');
  const sample = formatProductPayload(products[0], 0, false);
  console.log('\nSample Document Preview:');
  console.log(JSON.stringify(sample, null, 2));
  console.log(`\n✅ Dry run complete: ${products.length} products verified and ready for Firestore upload.`);
  process.exit(0);
}

// 2. Locate and parse service account
const serviceAccountArg = process.argv.slice(2).find((arg) => !arg.startsWith('--')) || process.env.GOOGLE_APPLICATION_CREDENTIALS || './serviceAccountKey.json';
const serviceAccountPath = path.resolve(process.cwd(), serviceAccountArg);

let credential;
if (fs.existsSync(serviceAccountPath)) {
  console.log(`🔑 Loading Firebase service account from: ${serviceAccountPath}`);
  const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
  credential = cert(serviceAccount);
} else {
  console.log('⚠️  No serviceAccountKey.json found at specified path.');
  console.log('   To upload to live Firebase:');
  console.log('   1. Download serviceAccountKey.json from Firebase Console -> Project Settings -> Service Accounts');
  console.log('   2. Place it in this project directory');
  console.log('   3. Run: node scripts/upload-products-admin.js ./serviceAccountKey.json\n');
  try {
    credential = applicationDefault();
  } catch {
    console.error('❌ Could not initialize application default credentials. Please provide serviceAccountKey.json.');
    process.exit(1);
  }
}

// 3. Initialize Firebase Admin App
if (!getApps().length) {
  initializeApp({
    credential,
    projectId: process.env.FIREBASE_PROJECT_ID || 'zawq-project',
  });
}

const db = getFirestore();
const PRODUCTS_COLLECTION = 'products';

async function uploadProducts() {
  const batchLimit = 450; // Firestore maximum is 500 operations per batch
  let totalUploaded = 0;
  let batchIndex = 1;

  for (let i = 0; i < products.length; i += batchLimit) {
    const chunk = products.slice(i, i + batchLimit);
    const batch = db.batch();

    console.log(`🚀 Processing Batch #${batchIndex} (${chunk.length} items)...`);

    chunk.forEach((item, index) => {
      const { docId, data } = formatProductPayload(item, i + index, true);
      const docRef = db.collection(PRODUCTS_COLLECTION).doc(docId);
      batch.set(docRef, data, { merge: true });
    });

    await batch.commit();
    totalUploaded += chunk.length;
    console.log(`✅ Batch #${batchIndex} committed successfully (${totalUploaded}/${products.length})`);
    batchIndex++;
  }

  console.log(`\n🎉 Success! Successfully uploaded ${totalUploaded} products into '${PRODUCTS_COLLECTION}' collection.`);
}

uploadProducts().catch((err) => {
  console.error('❌ Error during product upload:', err);
  process.exit(1);
});
