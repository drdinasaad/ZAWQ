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
