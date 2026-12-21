// Vercel Serverless Function: /api/tts
// Generates clean, natural Arabic speech via Gemini TTS (male or female voice).
// Falls back cleanly (HTTP 503) so the browser can use SpeechSynthesis if TTS is unavailable.

function getApiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '')
    .split(',')
    .map(k => k.trim())
    .filter(Boolean);
  if (multi.length) return multi;
  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

// Convert raw signed 16-bit LE PCM to WAV base64 for universal browser playback
function pcm16ToWavBase64(pcmBase64, sampleRate = 24000) {
  const pcm = Buffer.from(pcmBase64, 'base64');
  const header = Buffer.alloc(44);
  const dataSize = pcm.length;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcm]).toString('base64');
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKeys = getApiKeys();
  if (!apiKeys.length) return res.status(503).json({ fallback: true });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const text = (body.text || '').toString().trim().slice(0, 450);
    const voiceGender = body.voiceGender === 'female' ? 'female' : 'male';
    if (!text) return res.status(400).json({ error: 'Missing text' });

    // Natural prebuilt Gemini voices
    const voiceName = voiceGender === 'female' ? 'Aoede' : 'Charon';
    const model = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
    const apiKey = apiKeys[Math.floor(Math.random() * apiKeys.length)];

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = {
      contents: [{ parts: [{ text: `اقرأ الجملة التالية بصوت عربي مصري طبيعي وواضح ودافئ ونقي:\n${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } }
        }
      }
    };

    const gRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!gRes.ok) {
      return res.status(503).json({ fallback: true });
    }
    const data = await gRes.json();
    const inline = data?.candidates?.[0]?.content?.parts?.find(p => p.inlineData && p.inlineData.data)?.inlineData;
    if (!inline) return res.status(503).json({ fallback: true });

    const mime = inline.mimeType || '';
    if (mime.includes('wav') || mime.includes('mp3') || mime.includes('mpeg')) {
      return res.status(200).json({ audioUrl: `data:${mime};base64,${inline.data}` });
    }
    const rateMatch = mime.match(/rate=(\d+)/);
    const rate = rateMatch ? Number(rateMatch[1]) : 24000;
    const wavB64 = pcm16ToWavBase64(inline.data, rate);
    return res.status(200).json({ audioUrl: `data:audio/wav;base64,${wavB64}` });
  } catch (e) {
    return res.status(503).json({ fallback: true });
  }
};
