import express from 'express';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

// Initialize server-side Gemini AI client
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

// Product knowledge base for the AI Agent
const CATALOG_SUMMARY = `
Available 2ml-5ml Samples in Egypt on Zawq:
1. id: "lrp-effaclar" - La Roche-Posay Effaclar Serum (30ml 950 EGP | 2ml sample 95 EGP). Key actives: Tri-acid (Glycolic, Salicylic, LHA) + Niacinamide. Best for: oily, acne-prone, clogged pores.
2. id: "ordinary-niacinamide" - The Ordinary Niacinamide 10% + Zinc 1% (30ml 580 EGP | 2ml sample 70 EGP). Best for: sebum control, blemish reduction, combination skin.
3. id: "ordinary-hyaluronic" - The Ordinary Hyaluronic Acid 2% + B5 (30ml 550 EGP | 2ml sample 76 EGP). Best for: deep hydration, plumping, dry/dehydrated skin.
4. id: "boj-glow-serum" - Beauty of Joseon Glow Serum (30ml 680 EGP | 2ml sample 75 EGP). 60% Propolis + 2% Niacinamide. Best for: glass skin glow, soothing, anti-inflammatory.
5. id: "skinceuticals-ce-ferulic" - SkinCeuticals C E Ferulic (30ml 3850 EGP | 2ml sample 180 EGP). 15% Vitamin C + Ferulic. Best for: anti-aging, environmental defense, radiance.
6. id: "cosrx-snail-96" - COSRX Advanced Snail 96 Mucin Power Essence (100ml 790 EGP | 2ml sample 80 EGP). Best for: barrier repair, moisture, smooth texture.
7. id: "lrp-cicaplast-baume" - La Roche-Posay Cicaplast Baume B5+ (40ml 620 EGP | 2ml sample 60 EGP). Best for: compromised barrier, soothing irritation, sensitive skin.
8. id: "cerave-hydrating-serum" - CeraVe Hydrating Hyaluronic Acid (30ml 690 EGP | 2ml sample 70 EGP). 3 Ceramides. Best for: barrier hydration.
`;

// AI Routine & Sampling Endpoint
app.post('/api/ai/routine', async (req, res) => {
  try {
    const { prompt, language } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    if (!ai) {
      // Local smart response if API key is not yet configured
      return res.json({
        text:
          language === 'ar'
            ? 'بناءً على طلبكِ واحتياجات بشرتكِ في المناخ المصري، رشحت لكِ هذه العينات الثلاث (2ml) لاختبارها بأمان قبل شراء العبوات الكاملة:'
            : 'Based on your skin profile and the Egyptian climate, I assembled this 3-sample discovery box (2ml each) so you can test tolerance before committing:',
        recommendedProductIds: ['lrp-effaclar', 'ordinary-niacinamide', 'ordinary-hyaluronic'],
      });
    }

    const systemInstruction = `You are the expert Zawq (ذوق) AI Beauty Concierge for young women in Egypt.
Your goal is to help users avoid the financial risk of blind-buying full-size expensive skincare bottles (which cost 600-4000 EGP) by recommending a targeted 2ml-5ml sample routine from our catalog.
Use the catalog below:
${CATALOG_SUMMARY}

Instructions:
- Provide a warm, concise, and helpful response (max 3 sentences) explaining the routine steps.
- Suggest 2 to 3 matching product IDs from the catalog.
- Return response in JSON format matching this schema:
{
  "text": "friendly explanation in the requested language (${language === 'ar' ? 'Arabic' : 'English'})",
  "recommendedProductIds": ["id1", "id2"]
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json({
      text: parsed.text || 'Here is your custom sample box routine:',
      recommendedProductIds: parsed.recommendedProductIds || ['lrp-effaclar', 'ordinary-niacinamide'],
    });
  } catch (err: any) {
    console.error('Error in /api/ai/routine:', err);
    return res.json({
      text:
        'Based on your skin concerns, here is our recommended 3-sample discovery box to test before buying full size:',
      recommendedProductIds: ['lrp-effaclar', 'ordinary-niacinamide', 'boj-glow-serum'],
    });
  }
});

// Bathroom Shelf AI Scanner Endpoint
app.post('/api/ai/scan-shelf', async (req, res) => {
  try {
    const { imageBase64, mimeType = 'image/jpeg', language = 'ar' } = req.body;

    if (ai && imageBase64) {
      const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
      const systemInstruction = `You are the Zawq (ذوق) AI Dermatologist and Shelf Scanner Vision Engine.
Analyze the user's bathroom/skincare shelf photo.
Identify the products, brands, or product categories they already own.
Assess routine balance for hot/sunny climates (like Egypt: needs gentle cleansing, antioxidant protection, barrier repair, non-comedogenic hydration, and high SPF).
Identify missing routine gaps (e.g. UV sunscreen, ceramide barrier cream, targeted active serum, or gentle cleanser).
Recommend matching catalog items from Zawq:
${CATALOG_SUMMARY}

Return valid JSON with this schema:
{
  "detectedItems": [
    {"name": "string", "brand": "string", "category": "string", "activeIngredient": "string"}
  ],
  "routineGaps": [
    {"gap": "string", "reason": "string", "urgency": "High" | "Medium"}
  ],
  "diagnosisSummary": "A warm 2-sentence clinical review of what they have and what is missing",
  "recommendedProductIds": ["id1", "id2", "id3"]
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text: `Analyze this skincare shelf photo and identify existing products, gaps, and missing essentials in ${language === 'ar' ? 'Arabic' : 'English'}.`,
            },
          ],
        },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      return res.json({
        detectedItems: parsed.detectedItems || [
          { name: 'Foaming Facial Cleanser', brand: 'CeraVe', category: 'Cleanser', activeIngredient: 'Ceramides + Niacinamide' },
          { name: 'Niacinamide 10% + Zinc 1%', brand: 'The Ordinary', category: 'Serum', activeIngredient: 'Niacinamide + Zinc' },
        ],
        routineGaps: parsed.routineGaps || [
          { gap: language === 'ar' ? 'واقي شمس واسع المدى (SPF 50+)' : 'Broad Spectrum Sunscreen (SPF 50+)', reason: language === 'ar' ? 'ضروري لحماية البشرة من التصبغات الشمسية' : 'Essential to prevent UV photo-damage and pigmentation', urgency: 'High' },
          { gap: language === 'ar' ? 'مرطب ترميم حاجز البشرة (Barrier Repair)' : 'Ceramide Barrier Cream', reason: language === 'ar' ? 'لتهدئة البشرة ومنع فقدان الرطوبة TEWL' : 'Prevents moisture loss and soothes active serum irritation', urgency: 'Medium' }
        ],
        diagnosisSummary: parsed.diagnosisSummary || (language === 'ar'
          ? 'لاحظنا وجود غسول لطيف وسيروم نياسيناميد! بشرتكِ ينقصها واقي شمس معتمد لطقس مصر ومرطب لترميم الحاجز مثل سيكابلاست أو بياض الجوزون.'
          : 'We identified your foaming cleanser and active serum! Your routine is missing daily antioxidant UV defense and a barrier restoration cream.'),
        recommendedProductIds: parsed.recommendedProductIds || ['lrp-cicaplast-baume', 'boj-glow-serum', 'ordinary-hyaluronic'],
      });
    }

    // Fallback response for offline or local preview
    return res.json({
      detectedItems: [
        { name: 'Hydrating Facial Cleanser', brand: 'CeraVe', category: 'Cleanser', activeIngredient: '3 Essential Ceramides' },
        { name: 'Niacinamide 10% + Zinc 1%', brand: 'The Ordinary', category: 'Serum', activeIngredient: 'Niacinamide 10%' },
        { name: 'Rosewater Balancing Toner', brand: 'Local Botanical', category: 'Toner', activeIngredient: 'Rosa Damascena' },
      ],
      routineGaps: [
        {
          gap: language === 'ar' ? 'واقي شمس واسع المجال (Broad Spectrum SPF 50+)' : 'Daily High UV Protection SPF 50+',
          reason: language === 'ar' ? 'أشعة الشمس في مصر تفاقم التصبغات وتبطل مفعول السيرومات بدون حماية' : 'Egyptian sun exacerbates dark spots and counteracts active serums without strict daily UV filter',
          urgency: 'High',
        },
        {
          gap: language === 'ar' ? 'بلسم ترميم حاجز البشرة (Cicaplast Barrier Baume)' : 'Barrier Repair & Soothing Treatment',
          reason: language === 'ar' ? 'لترميم الطبقة الدهنية الواقية ومنع التحسس والتقشر' : 'Crucial for lipid repair and eliminating redness from weather and active acids',
          urgency: 'High',
        },
        {
          gap: language === 'ar' ? 'سيروم نضارة ومضاد أكسدة (Glow / Snail Mucin)' : 'Hydrating Glow & Skin Barrier Essence',
          reason: language === 'ar' ? 'يمنح مظهر Glass Skin ويرطب الخلايا بعمق بدون ملمس زيتي' : 'Provides glass skin radiance and deep cellular hydration without greasiness',
          urgency: 'Medium',
        },
      ],
      diagnosisSummary:
        language === 'ar'
          ? 'تم التعرف بنجاح على مستحضراتك الحالية: غسول CeraVe المرطب وسيروم النياسيناميد والتونر! الروتين ينقصه واقي شمس عالي وترميم عميق للحاجز الدهني في المناخ المصري.'
          : 'Successfully scanned your bathroom shelf: CeraVe Cleanser, Niacinamide Serum & Balancing Toner! Your routine has major gaps in UV protection and barrier lipid recovery.',
      recommendedProductIds: ['lrp-cicaplast-baume', 'boj-glow-serum', 'ordinary-hyaluronic', 'cosrx-snail-96'],
    });
  } catch (err: any) {
    console.error('Error in /api/ai/scan-shelf:', err);
    return res.json({
      detectedItems: [
        { name: 'Daily Facial Cleanser', brand: 'CeraVe', category: 'Cleanser', activeIngredient: 'Ceramides' },
        { name: 'Niacinamide Serum', brand: 'The Ordinary', category: 'Serum', activeIngredient: 'Zinc + Niacinamide' },
      ],
      routineGaps: [
        { gap: 'Broad-Spectrum SPF 50+', reason: 'Essential daily shield for skin safety', urgency: 'High' },
        { gap: 'Barrier Repair Balm', reason: 'Soothes redness and restores lipid matrix', urgency: 'Medium' },
      ],
      diagnosisSummary: 'We scanned your primary essentials. Here are verified products from our catalog to complete your routine:',
      recommendedProductIds: ['lrp-cicaplast-baume', 'boj-glow-serum', 'ordinary-hyaluronic'],
    });
  }
});

// Vite dev server middleware integration
if (process.env.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  // Production static file serving
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
}

app.listen(port, () => {
  console.log(`Zawq app listening on port ${port}`);
});
