// Vercel Serverless Function: /api/tts (Fast Full-Lecture Engine — Dr. MoDx / Dr. Jessy)
// Voices:
//   male   ("د. مودكس") -> Orus  (confident, warm, crystal-clear studio male)
//   female ("د. جيسي")  -> Kore  (bright, crisp, natural studio female)

function getGeminiKeys() {
  const ded = (process.env.GEMINI_KEY_TTS || process.env.GEMINI_KEYS_TTS || '').split(',').map(k => k.trim()).filter(Boolean);
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean);
  const single = (process.env.GEMINI_API_KEY || '').trim();
  const seen = new Set();
  return [...ded, ...multi, ...(single ? [single] : [])].filter(k => {
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function fetchWithTimeout(url, options, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  return fetch(url, { ...options, signal: ctrl.signal }).finally(() => clearTimeout(t));
}

async function callFastScriptBackup(prompt) {
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    try {
      const r = await fetchWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({ model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', temperature: 0.72, messages: [{ role: 'user', content: prompt }] })
      }, 12000);
      if (r.ok) {
        const d = await r.json();
        const t = d?.choices?.[0]?.message?.content;
        if (t && t.trim().length > 60) return t.replace(/[*#_`>•-]/g, ' ').replace(/\s+/g, ' ').trim();
      }
    } catch (e) {}
  }
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    try {
      const r = await fetchWithTimeout('https://api.openai.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', temperature: 0.72, messages: [{ role: 'user', content: prompt }] })
      }, 14000);
      if (r.ok) {
        const d = await r.json();
        const t = d?.choices?.[0]?.message?.content;
        if (t && t.trim().length > 60) return t.replace(/[*#_`>•-]/g, ' ').replace(/\s+/g, ' ').trim();
      }
    } catch (e) {}
  }
  return null;
}



async function callFishAudioTts(text, gender) {
  const fishKey = (process.env.FISH_API_KEY || '').trim();
  if (!fishKey) return null;
  const refId = gender === 'female'
    ? (process.env.FISH_REFERENCE_ID_FEMALE || '').trim()
    : (process.env.FISH_REFERENCE_ID || '').trim();
  if (!refId) return null;
  const models = (process.env.FISH_MODELS || 's2.1-pro-free,s3-pro-free').split(',').map(m => m.trim()).filter(Boolean);
  for (const model of models) {
    try {
      const r = await fetch('https://api.fish.audio/v1/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fishKey}`,
          model
        },
        body: JSON.stringify({
          text: String(text || '').slice(0, 2000),
          reference_id: refId,
          format: 'mp3',
          normalize: true
        })
      });
      if (!r.ok) continue;
      const arr = await r.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length > 500) return buf;
    } catch (e) {}
  }
  return null;
}

async function callElevenLabsTts(text, gender) {
  const elKey = (process.env.ELEVENLABS_API_KEY || '').trim();
  if (!elKey) return null;
  const voiceId = gender === 'female'
    ? ((process.env.ELEVENLABS_VOICE_FEMALE || '').trim() || 'EXAVITQu4vr4xnSDxMaL')
    : ((process.env.ELEVENLABS_VOICE_MALE || '').trim() || 'TxGEqnHWrfWFTfGW9XjX');
  try {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'xi-api-key': elKey },
      body: JSON.stringify({
        text: String(text || '').slice(0, 1800),
        model_id: process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2'
      })
    });
    if (!r.ok) return null;
    const arr = await r.arrayBuffer();
    return Buffer.from(arr);
  } catch (e) { return null; }
}

function getTextModels() {
  const env = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
}

function getTtsModels() {
  const env = (process.env.GEMINI_TTS_MODELS || process.env.GEMINI_TTS_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-2.5-flash-preview-tts', 'gemini-2.5-flash-lite-preview-tts'];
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

async function generateFullEgyptianLecture(rawText, name, studentGender, voiceGender, age, lang, keys) {
  const who = name ? name.trim().split(/\s+/)[0] : (studentGender === 'female' ? 'شاطرة' : 'بطل');
  const isF = voiceGender === 'female';
  const docName = isF ? 'دكتورة جيسي' : 'دكتور مودكس';
  const ageHint = age ? `سن الطالب ${age} سنة — اختار أسلوب وتشبيهات تناسب سنه بالظبط.` : '';

  const prompt = lang === 'en'
    ? `You are ${isF ? 'Dr. Jessy' : 'Dr. MoDx'}, a warm, witty, super-clear professor talking directly to ${who}.
${age ? `Student age: ${age} — tailor analogies and tone to their age.` : ''}
Turn ALL of the lecture material below into a FULL, engaging spoken lecture (200 to 280 words). Do NOT skip any key concept, definition, formula, or exam trap! Do NOT read bullet points verbatim — explain naturally with vivid everyday analogies and light humor. Plain spoken prose only (zero markdown symbols):

${rawText.slice(0, 6000)}`
    : `${isF ? 'أنتِ دكتورة جيسي — أستاذة جامعية مصرية شاطرة جداً وبتبسط أصعب المواضيع' : 'أنت دكتور مودكس — أستاذ جامعي مصري شاطر جداً وبتبسط أصعب المواضيع'}.
${ageHint}
مهمتك تشرح المحاضرة اللي تحت دي لطالب مصري اسمه ${who} (${studentGender === 'female' ? 'بصيغة المؤنث' : 'بصيغة المذكر'}) بحيث **يفهم كل حاجة من أول مرة** كأنك قاعد معاه بتشرحله على سبورة.

رتّب شرحك بسلاسة طبيعية (من 220 إلى 300 كلمة، من غير أي عناوين أو نجوم أو أرقام قوائم):
1. افتتح بجملة ترحيب قصيرة وقوله في جملة واحدة المحاضرة دي بتتكلم عن إيه وليه مهمة.
2. اشرح كل مفهوم أو تعريف مهم بالترتيب بأسلوب بسيط وواضح: قول معناه الأول، وبعدين إديله **مثال واحد عملي من حياتنا اليومية** يثبت في دماغه.
3. لو فيه مصطلح إنجليزي أو قانون، وضحه بالعربي ببساطة عشان ميتوهش.
4. اختم بمطب الامتحان أو أكتر نقطة بتلخبط الطلاب، وملخص سريع في جملة واحدة.

قواعد صارمة:
- استخدم مصري عامي نظيف وواضح ومفهوم (مش كلام صعب ومش هزار مبالغ فيه يشتّت).
- كل جملة تكون قصيرة ومفيدة وسهلة النطق بالصوت.
- ممنوع تنسخ الكلام المكتوب حرفياً أو تستخدم رموز (* # - •).

محتوى المحاضرة:
${rawText.slice(0, 6000)}`;

  const fastBackup = await callFastScriptBackup(prompt);
  if (fastBackup) return fastBackup;
  const models = getTextModels();
  const start = Math.floor(Math.random() * keys.length);
  for (const model of models) {
    for (let i = 0; i < keys.length; i++) {
      const key = keys[(start + i) % keys.length];
      try {
        const r = await fetchWithTimeout(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.72, maxOutputTokens: 900 }
            })
          },
          15000
        );
        if (!r.ok) continue;
        const d = await r.json();
        const txt = d?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt && txt.trim().length > 60) {
          return txt.replace(/[*#_`>•-]/g, ' ').replace(/\s+/g, ' ').trim();
        }
      } catch (e) {}
    }
  }
  return rawText.replace(/[*#_`>•]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1800);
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
    const studentAge = String(body.studentAge || '').trim();
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const isLectureMode = body.mode === 'lecture';
    const isScriptOnly = body.mode === 'script_only';
    const isFast = body.fast === true;
    if (!rawText) return res.status(400).json({ error: { code: 'bad_request' } });

    if (isScriptOnly) {
      const script = await generateFullEgyptianLecture(rawText, studentName, studentGender, gender, studentAge, lang, keys);
      return res.status(200).json({ script });
    }

    const spokenText = isLectureMode
      ? await generateFullEgyptianLecture(rawText, studentName, studentGender, gender, studentAge, lang, keys)
      : rawText.slice(0, 1600);

    const isArabic = /[\u0600-\u06FF]/.test(spokenText);
    // Upgraded studio-clean natural voices: Iapetus (Dr. MoDx - Clear) & Sulafat (Dr. Jessy - Warm)
    const voiceName = gender === 'female'
      ? ((process.env.GEMINI_VOICE_FEMALE || '').trim() || 'Sulafat')
      : ((process.env.GEMINI_VOICE_MALE || '').trim() || 'Iapetus');
    const stylePrompt = isArabic
      ? (isFast
          ? (gender === 'female'
              ? `Speak in natural Cairo Egyptian Arabic (ar-EG) as a warm, gentle, clear female university teacher. Pronounce English technical terms naturally. Read only the transcript below:

Transcript:
${spokenText}`
              : `Speak in natural Cairo Egyptian Arabic (ar-EG) as a clear, calm, friendly male university teacher. Pronounce English technical terms naturally. Read only the transcript below:

Transcript:
${spokenText}`)
          : (gender === 'female'
              ? `تحدثي كمقدمة ومدرّسة جامعية مصرية محترفة وودودة اسمها دكتورة جيسي، في استوديو تسجيل نقي جداً.
التعليمات الصوتية (لا تقرئيها أبداً، انطقي النص التالي فقط):
- استخدمي لهجة مصرية قاهرية طبيعية جداً، دافئة، هادئة، ناعمة، وواضحة كل كلمة وحرف بدون أي تلعثم أو قراءة آلية.
- نوّعي نبرة الصوت بحماس لطيف ووقفات تنفس طبيعية عند الفواصل والنقط كأنكِ تشرحين أمام طالبك وجهاً لوجه.
- انطقي المصطلحات الإنجليزية بلكنة صحيحة وواضحة جداً وسط الكلام المصري.

النص:
${spokenText}`
              : `تحدث كمقدم ومدرّس جامعي مصري محترف وودود اسمه دكتور مودكس، في استوديو تسجيل نقي جداً.
التعليمات الصوتية (لا تقرأها أبداً، انطق النص التالي فقط):
- استخدم لهجة مصرية قاهرية طبيعية جداً، واثقة، هادئة، وواضحة كل كلمة وحرف بدون أي تلعثم أو قراءة آلية.
- نوّع نبرة الصوت بحماس لطيف ووقفات تنفس طبيعية عند الفواصل والنقط كأنك تشرح أمام طالبك وجهاً لوجه.
- انطق المصطلحات الإنجليزية بلكنة صحيحة وواضحة جداً وسط الكلام المصري.

النص:
${spokenText}`))
      : (isFast
          ? `Read warmly and clearly like a university professor:
${spokenText}`
          : `Speak like a warm, confident, studio-grade university professor talking directly to a student with crystal-clear articulation and natural breathing pauses. Read only the text:
${spokenText}`);

    // Priority 1 for Arabic: Gemini TTS (Iapetus / Sulafat) for crisp Egyptian pronunciation!
    // Fish Audio runs first ONLY when explicitly forced via FISH_PRIORITY=true or for non-Arabic text.
    const useFishFirst = process.env.FISH_PRIORITY === 'true';
    const fishBuf = useFishFirst ? await callFishAudioTts(spokenText, gender) : null;
    if (fishBuf) {
      if (isLectureMode) {
        return res.status(200).json({
          script: spokenText,
          audioUrl: 'data:audio/mpeg;base64,' + fishBuf.toString('base64')
        });
      }
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(fishBuf);
    }

    const models = getTtsModels();
    let lastTtsErr = '';
    const start = Math.floor(Math.random() * keys.length);

    for (const model of models) {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[(start + i) % keys.length];
        try {
          const gRes = await fetchWithTimeout(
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
            },
            isFast ? 18000 : 28000
          );
          if (!gRes.ok) {
            const errBody = await gRes.text().catch(() => '');
            lastTtsErr = `${model}:${gRes.status}:${errBody.slice(0, 120)}`;
            continue;
          }
          const d = await gRes.json();
          const b64 = d?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (!b64) {
            lastTtsErr = `${model}:empty_audio`;
            continue;
          }
          const wav = pcm16ToWav(Buffer.from(b64, 'base64'), 24000);
          if (isLectureMode) {
            return res.status(200).json({
              script: spokenText,
              audioUrl: 'data:audio/wav;base64,' + wav.toString('base64')
            });
          }
          res.setHeader('Content-Type', 'audio/wav');
          res.setHeader('X-TTS-Provider', `gemini:${voiceName}`);
          res.setHeader('Cache-Control', 'no-store');
          return res.status(200).send(wav);
        } catch (e) {}
      }
    }

    if (!useFishFirst) {
      const fishBackup = await callFishAudioTts(spokenText, gender);
      if (fishBackup) {
        if (isLectureMode) {
          return res.status(200).json({ script: spokenText, audioUrl: 'data:audio/mpeg;base64,' + fishBackup.toString('base64') });
        }
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(fishBackup);
      }
    }
    // Optional ElevenLabs failover if Gemini TTS hits quota
    const elBuf = await callElevenLabsTts(spokenText, gender);
    if (elBuf) {
      if (isLectureMode) {
        return res.status(200).json({
          script: spokenText,
          audioUrl: 'data:audio/mpeg;base64,' + elBuf.toString('base64')
        });
      }
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(elBuf);
    }
    if (isLectureMode) return res.status(200).json({ script: spokenText, audioUrl: null });
    return res.status(503).json({ error: { code: 'tts_busy', detail: lastTtsErr || 'all_providers_failed' } });
  } catch (e) {
    return res.status(500).json({ error: { code: 'server' } });
  }
};
