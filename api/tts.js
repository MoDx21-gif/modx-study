// Vercel Serverless Function: /api/tts (Lecture Mode!)
// Supports:
// - mode: "lecture" -> rewrites raw lesson text into a natural conversational Egyptian Arabic mini-lecture script,
//   then synthesizes warm human-like speech (Sulafat female / Orus male) and returns { audioUrl, script }.
// - default mode -> returns raw audio/wav blob for quick phrases / welcome / chat replies.

function getGeminiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean);
  if (multi.length) return multi;// Vercel Serverless Function: /api/tts (Lecture Mode!)
// Supports:
// - mode: "lecture" -> rewrites raw lesson text into a natural conversational Egyptian Arabic mini-lecture script,
//   then synthesizes warm human-like speech (Sulafat female / Orus male) and returns { audioUrl, script }.
// - default mode -> returns raw audio/wav blob for quick phrases / welcome / chat replies.

function getGeminiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean);
  if (multi.length) return multi;
  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

function getTextModels() {
  const env = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.0-flash'];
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

async function generateEgyptianLectureScript(rawText, name, gender, voiceGender, lang, keys) {
  const who = name ? name.trim().split(/\s+/)[0] : (gender === 'female' ? 'شاطرة' : 'بطل');
  const prompt = lang === 'en'
    ? `Rewrite this lesson into a short, natural, friendly spoken mini-lecture (about 90-140 words) as if a warm human professor is talking directly to ${who}. Use natural pauses, everyday examples, and zero bullet points or markdown symbols:\n\n${rawText.slice(0, 2200)}`
    : `${voiceGender === 'female' ? 'أنتِ الدكتورة جيسي — دكتورة مصرية محبوبة جداً ودمها خفيف وبتحب تهزر مع الطلبة عشان المذاكرة متبقاش مملة' : 'أنت الدكتور مودكس — دكتور مصري محبوب جداً ودمه خفيف وبيحب يهزر مع الطلبة عشان المذاكرة متبقاش مملة'} بتشرح درس في محاضرة حقيقية وجه لوجه.
حوّل الكلام المكتوب ده لسكريبت شرح صوتي ممتع وطبيعي جداً باللهجة المصرية العامية (حوالي 110 إلى 160 كلمة)، كأنك بتتكلم مع ${gender === 'female' ? 'الطالبة ' + who + ' بالمؤنث' : 'الطالب ' + who + ' بالمذكر'} في قاعة محاضرات كلها طاقة إيجابية.
قواعد مهمة جداً:
- ابدأ بتعريف سريع ولطيف بنفسك ("أهلاً يا ${who}، معاك ${voiceGender === 'female' ? 'دكتورة جيسي' : 'دكتور مودكس'}...").
- حط هزار خفيف ولطيف وتعليقات مصرية مضحكة ومحببة (مثلاً تشبيهات من الحياة اليومية أو المطبخ أو الكورة أو القهوة) عشان الطالب يضحك وميزهقش، بس من غير ما تفقد المعلومة دقتها!
- أوعى تقرأ النقط المكتوبة حرفياً أبداً! اشرح الفكرة بأسلوبك الخاص وببساطة خالص.
- لو في نقطة بتيجي في الامتحان نبّه الطالب بضحكة لطيفة ("ركز هنا يا ${who} عشان الدكتور في الامتحان بيحب يلعب على الحتة دي!").
- ممنوع أي رموز أو نجوم أو أرقام قوائم أو عناوين، كلام مسموع طبيعي صافي فقط.

المادة العلمية:
${rawText.slice(0, 2200)}`;

  const models = getTextModels();
  const start = Math.floor(Math.random() * keys.length);
  for (const model of models) {
    for (let i = 0; i < keys.length; i++) {
      const key = keys[(start + i) % keys.length];
      try {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.7, maxOutputTokens: 500 }
            })
          }
        );
        if (!r.ok) continue;
        const d = await r.json();
        const txt = d?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt && txt.trim().length > 20) return txt.replace(/[*#_`>-]/g, ' ').replace(/\s+/g, ' ').trim();
      } catch (e) {}
    }
  }
  return rawText.slice(0, 650);
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: { code: 'bad_request' } });

  const keys = getGeminiKeys();
  if (!keys.length) return res.status(503).json({ error: { code: 'no_key' } });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const rawText = String(body.text || '').trim();
    const gender = body.gender === 'female' ? 'female' : 'male';
    const studentGender = body.studentGender === 'female' ? 'female' : 'male';
    const studentName = String(body.studentName || '').trim();
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const isLectureMode = body.mode === 'lecture';
    if (!rawText) return res.status(400).json({ error: { code: 'bad_request' } });

    const spokenText = isLectureMode
      ? await generateEgyptianLectureScript(rawText, studentName, studentGender, gender, lang, keys)
      : rawText.slice(0, 650);

    const isArabic = /[\u0600-\u06FF]/.test(spokenText);
    const voiceName = gender === 'female' ? 'Sulafat' : 'Orus';
    const stylePrompt = isArabic
      ? (gender === 'female'
          ? `احكي الكلام ده بصوت بنت مصرية طبيعي ودافئ وهادي جداً في محاضرة حقيقية مع طالبها، كأنها بتدردش وتشرح بوضوح وبلهجة مصرية قريبة من القلب وبوقفات تنفس طبيعية، مش قراءة آلية خالص. لا تقرئي التعليمات، انطقي النص فقط:\n${spokenText}`
          : `احكي الكلام ده بصوت راجل مصري طبيعي ودافئ وهادي جداً في محاضرة حقيقية مع طلابه، كأنه بيدردش ويشرح بوضوح وبلهجة مصرية قريبة من القلب وبوقفات تنفس طبيعية، مش قراءة آلية خالص. لا تقرأ التعليمات، انطق النص فقط:\n${spokenText}`)
      : `Deliver this like a warm, natural, engaging human professor speaking directly to a student with natural pauses and conversational rhythm:\n${spokenText}`;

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
          let outBuf = rawBuf;
          let outMime = 'audio/wav';
          if (mime.includes('mp3') || mime.includes('mpeg')) {
            outMime = 'audio/mpeg';
          } else if (!mime.includes('wav')) {
            const rateMatch = mime.match(/rate=(\d+)/);
            outBuf = pcm16ToWav(rawBuf, rateMatch ? Number(rateMatch[1]) : 24000);
          }

          if (isLectureMode) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            return res.status(200).json({
              script: spokenText,
              audioUrl: `data:${outMime};base64,${outBuf.toString('base64')}`
            });
          }
          res.setHeader('Content-Type', outMime);
          return res.status(200).send(outBuf);
        } catch (e) {}
      }
    }
    // If TTS failed in lecture mode, still return the natural Egyptian script so browser can speak it nicely
    if (isLectureMode) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).json({ script: spokenText, audioUrl: null });
    }
    return res.status(503).json({ error: { code: 'busy' } });
  } catch (e) {
    return res.status(500).json({ error: { code: 'server' } });
  }
};

  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

function getTextModels() {
  const env = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.0-flash'];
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

async function generateEgyptianLectureScript(rawText, name, gender, voiceGender, lang, keys) {
  const who = name ? name.trim().split(/\s+/)[0] : (gender === 'female' ? 'شاطرة' : 'بطل');
  const prompt = lang === 'en'
    ? `Rewrite this lesson into a short, natural, friendly spoken mini-lecture (about 90-140 words) as if a warm human professor is talking directly to ${who}. Use natural pauses, everyday examples, and zero bullet points or markdown symbols:\n\n${rawText.slice(0, 2200)}`
    : `${voiceGender === 'female' ? 'أنتِ دكتورة مصرية شاطرة ودمك خفيف' : 'أنت دكتور مصري شاطر ودمك خفيف'} بتشرح درس لطالب في محاضرة حقيقية وجه لوجه.
حوّل الكلام المكتوب ده لسكريبت شرح صوتي طبيعي جداً باللهجة المصرية العامية اليومية (حوالي 90 إلى 140 كلمة)، كأنك بتتكلم مع ${gender === 'female' ? 'الطالبة ' + who + ' بالمؤنث' : 'الطالب ' + who + ' بالمذكر'} مباشرة في قاعة محاضرات.
قواعد مهمة جداً:
- ابدأ بجملة ترحيب طبيعية زي ("بص يا ${who}، خلينا نفهم الدرس ده ببساطة...").
- اشرح بأمثلة من الحياة اليومية في مصر ومش تقرأ النقط حرفياً أبداً!
- استخدم جمل قصيرة ووقفات تنفس طبيعية (فاصلة ونقطة).
- ممنوع أي رموز أو نجوم أو أرقام قوائم أو عناوين، كلام مسموع طبيعي صافي فقط.

المادة العلمية:
${rawText.slice(0, 2200)}`;

  const models = getTextModels();
  const start = Math.floor(Math.random() * keys.length);
  for (const model of models) {
    for (let i = 0; i < keys.length; i++) {
      const key = keys[(start + i) % keys.length];
      try {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.7, maxOutputTokens: 500 }
            })
          }
        );
        if (!r.ok) continue;
        const d = await r.json();
        const txt = d?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt && txt.trim().length > 20) return txt.replace(/[*#_`>-]/g, ' ').replace(/\s+/g, ' ').trim();
      } catch (e) {}
    }
  }
  return rawText.slice(0, 650);
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: { code: 'bad_request' } });

  const keys = getGeminiKeys();
  if (!keys.length) return res.status(503).json({ error: { code: 'no_key' } });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const rawText = String(body.text || '').trim();
    const gender = body.gender === 'female' ? 'female' : 'male';
    const studentGender = body.studentGender === 'female' ? 'female' : 'male';
    const studentName = String(body.studentName || '').trim();
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const isLectureMode = body.mode === 'lecture';
    if (!rawText) return res.status(400).json({ error: { code: 'bad_request' } });

    const spokenText = isLectureMode
      ? await generateEgyptianLectureScript(rawText, studentName, studentGender, gender, lang, keys)
      : rawText.slice(0, 650);

    const isArabic = /[\u0600-\u06FF]/.test(spokenText);
    const voiceName = gender === 'female' ? 'Sulafat' : 'Orus';
    const stylePrompt = isArabic
      ? (gender === 'female'
          ? `احكي الكلام ده بصوت بنت مصرية طبيعي ودافئ وهادي جداً في محاضرة حقيقية مع طالبها، كأنها بتدردش وتشرح بوضوح وبلهجة مصرية قريبة من القلب وبوقفات تنفس طبيعية، مش قراءة آلية خالص. لا تقرئي التعليمات، انطقي النص فقط:\n${spokenText}`
          : `احكي الكلام ده بصوت راجل مصري طبيعي ودافئ وهادي جداً في محاضرة حقيقية مع طلابه، كأنه بيدردش ويشرح بوضوح وبلهجة مصرية قريبة من القلب وبوقفات تنفس طبيعية، مش قراءة آلية خالص. لا تقرأ التعليمات، انطق النص فقط:\n${spokenText}`)
      : `Deliver this like a warm, natural, engaging human professor speaking directly to a student with natural pauses and conversational rhythm:\n${spokenText}`;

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
          let outBuf = rawBuf;
          let outMime = 'audio/wav';
          if (mime.includes('mp3') || mime.includes('mpeg')) {
            outMime = 'audio/mpeg';
          } else if (!mime.includes('wav')) {
            const rateMatch = mime.match(/rate=(\d+)/);
            outBuf = pcm16ToWav(rawBuf, rateMatch ? Number(rateMatch[1]) : 24000);
          }

          if (isLectureMode) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            return res.status(200).json({
              script: spokenText,
              audioUrl: `data:${outMime};base64,${outBuf.toString('base64')}`
            });
          }
          res.setHeader('Content-Type', outMime);
          return res.status(200).send(outBuf);
        } catch (e) {}
      }
    }
    // If TTS failed in lecture mode, still return the natural Egyptian script so browser can speak it nicely
    if (isLectureMode) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).json({ script: spokenText, audioUrl: null });
    }
    return res.status(503).json({ error: { code: 'busy' } });
  } catch (e) {
    return res.status(500).json({ error: { code: 'server' } });
  }
};
