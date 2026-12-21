// Vercel Serverless Function: /api/tts
// Warm, natural Egyptian Arabic human-like speech via Gemini TTS (returns raw audio/wav).

function getGeminiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean);
  if (multi.length) return multi;
  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

function getTtsModels() {
  const env = (process.env.GEMINI_TTS_MODELS || process.env.GEMINI_TTS_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-2.5-flash-preview-tts'];
}

function pcm16ToWav(pcmBuffer, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: { code: 'bad_request' } });

  const keys = getGeminiKeys();
  if (!keys.length) return res.status(503).json({ error: { code: 'no_key' } });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const text = String(body.text || '').trim().slice(0, 650);
    const gender = body.gender === 'female' ? 'female' : 'male';
    const isArabic = /[\u0600-\u06FF]/.test(text);
    if (!text) return res.status(400).json({ error: { code: 'bad_request' } });

    const voiceName = gender === 'female' ? 'Sulafat' : 'Orus';
    const stylePrompt = isArabic
      ? (gender === 'female'
          ? `انطقي النص التالي بصوت بنت مصرية طبيعي ودافئ وبشري جداً وباللهجة المصرية العامية اللطيفة، كأنك دكتورة مصرية قريبة من طلابها بتشرح بهدوء وابتسامة ووقفات تنفس طبيعية، مش صوت آلي أبداً. لا تقرئي هذه التعليمات، اقرئي النص فقط:\n${text}`
          : `انطق النص التالي بصوت راجل مصري طبيعي ودافئ وبشري جداً وباللهجة المصرية العامية الهادية، كأنك دكتور مصري قريب من طلابه بيشرح بهدوء ووضوح ووقفات تنفس طبيعية، مش صوت آلي أبداً. لا تقرأ هذه التعليمات، اقرأ النص فقط:\n${text}`)
      : `Read the following text naturally in a warm, friendly human tutor voice with natural pacing and pauses:\n${text}`;

    const models = getTtsModels();
    const start = Math.floor(Math.random() * keys.length);

    for (const model of models) {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[(start + i) % keys.length];
        try {
          const gRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: stylePrompt }] }],
                generationConfig: {
                  responseModalities: ['AUDIO'],
                  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
                }
              })
            }
          );
          if (!gRes.ok) continue;
          const data = await gRes.json();
          const inline = data?.candidates?.[0]?.content?.parts?.find(p => p.inlineData && p.inlineData.data)?.inlineData;
          if (!inline) continue;
          const mime = inline.mimeType || '';
          const rawBuf = Buffer.from(inline.data, 'base64');
          if (mime.includes('wav')) {
            res.setHeader('Content-Type', 'audio/wav');
            return res.status(200).send(rawBuf);
          }
          if (mime.includes('mp3') || mime.includes('mpeg')) {
            res.setHeader('Content-Type', 'audio/mpeg');
            return res.status(200).send(rawBuf);
          }
          const rateMatch = mime.match(/rate=(\d+)/);
          const rate = rateMatch ? Number(rateMatch[1]) : 24000;
          res.setHeader('Content-Type', 'audio/wav');
          return res.status(200).send(pcm16ToWav(rawBuf, rate));
        } catch (e) {}
      }
    }
    return res.status(503).json({ error: { code: 'busy' } });
  } catch (e) {
    return res.status(500).json({ error: { code: 'server' } });
  }
};
