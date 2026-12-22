// Vercel Serverless Function: /api/generate
// Matches MoDx Smart Study Platform index.html contract exactly.

function sendErr(res, status, code) {
  return res.status(status).json({ error: { code } });
}

function getGeminiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').ma// Vercel Serverless Function: /api/generate
// Matches MoDx Smart Study Platform index.html contract exactly.

function sendErr(res, status, code) {
  return res.status(status).json({ error: { code } });
}

function getGeminiKeys() {
  const multi = (process.env.GEMINI_API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean);
  if (multi.length) return multi;
  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

function getGeminiModels() {
  const env = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.0-flash'];
}

function extractJson(raw) {
  if (!raw) return null;
  const clean = String(raw).replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const m = clean.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}

function normalizeReview(obj, fallbackFile) {
  const lectures = (Array.isArray(obj.lectures) ? obj.lectures : []).map(l => ({
    file: String(l.file || fallbackFile || ''),
    title: String(l.title || fallbackFile || 'Lecture'),
    summary: String(l.summary || ''),
    concepts: Array.isArray(l.concepts) ? l.concepts.map(String) : [],
    definitions: (Array.isArray(l.definitions) ? l.definitions : []).map(d => ({
      term: String(d.term || ''),
      meaning: String(d.meaning || '')
    })).filter(d => d.term || d.meaning),
    formulas: Array.isArray(l.formulas) ? l.formulas.map(String) : [],
    traps: Array.isArray(l.traps) ? l.traps.map(String) : []
  }));
  const flashcards = (Array.isArray(obj.flashcards) ? obj.flashcards : []).map(c => ({
    lecture: Number(c.lecture) || 0,
    q: String(c.q || ''),
    a: String(c.a || '')
  })).filter(c => c.q && c.a);
  const quiz = (Array.isArray(obj.quiz) ? obj.quiz : []).map(q => {
    if (q.type === 'mcq' && Array.isArray(q.options) && q.options.length >= 2) {
      return {
        type: 'mcq',
        q: String(q.q || ''),
        options: q.options.map(String),
        answer: Math.min(q.options.length - 1, Math.max(0, Number(q.answer) || 0)),
        explanation: String(q.explanation || '')
      };
    }
    return {
      type: 'tf',
      q: String(q.q || ''),
      answer: Boolean(q.answer),
      explanation: String(q.explanation || '')
    };
  }).filter(q => q.q);
  const sources = (Array.isArray(obj.sources) ? obj.sources : []).filter(s => s && s.title).map(s => ({
    title: String(s.title),
    url: typeof s.url === 'string' && /^https:\/\//.test(s.url) ? s.url : ''
  }));
  return { lectures, flashcards, quiz, sources };
}

async function fetchMultiSources(query, lang) {
  const q = String(query || '').trim();
  if (!q) return { text: '', sources: [] };
  const results = [];
  const seenUrls = new Set();
  const pushSrc = (title, url, extract) => {
    if (!title || (url && seenUrls.has(url))) return;
    if (url) seenUrls.add(url);
    results.push({ title, url: url || '', extract: extract ? String(extract).slice(0, 750) : '' });
  };

  const langs = lang === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  await Promise.all([
    // Wikipedia AR & EN — pull multiple related articles to cover book chapters
    ...langs.map(async (lg) => {
      try {
        const sRes = await fetch(`https://${lg}.wikipedia.org/w/rest.php/v1/search/page?limit=4&q=${encodeURIComponent(q)}`, {
          headers: { 'User-Agent': 'MoDxSmartStudy/2.0' }
        });
        if (!sRes.ok) return;
        const found = await sRes.json();
        for (const page of (found.pages || []).slice(0, 3)) {
          try {
            const sumRes = await fetch(`https://${lg}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.key)}`, {
              headers: { 'User-Agent': 'MoDxSmartStudy/2.0' }
            });
            if (!sumRes.ok) continue;
            const sum = await sumRes.json();
            if (!sum.extract || sum.type === 'disambiguation') continue;
            pushSrc(
              `${lg === 'ar' ? 'ويكيبيديا العربية: ' : 'English Wikipedia: '}${sum.title}`,
              `https://${lg}.wikipedia.org/wiki/${encodeURIComponent(page.key)}`,
              sum.extract
            );
          } catch (e) {}
        }
      } catch (e) {}
    }),
    // OpenLibrary Books API — real textbooks & references (free, no key)
    (async () => {
      try {
        const bRes = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=3`, {
          headers: { 'User-Agent': 'MoDxSmartStudy/2.0' }
        });
        if (!bRes.ok) return;
        const bData = await bRes.json();
        for (const doc of (bData.docs || []).slice(0, 3)) {
          const author = Array.isArray(doc.author_name) ? doc.author_name[0] : '';
          const title = doc.title ? `${doc.title}${author ? ' — ' + author : ''}` : '';
          const url = doc.key ? `https://openlibrary.org${doc.key}` : '';
          if (title) pushSrc(`مرجع كتاب: ${title}`, url, `Reference textbook: ${title}`);
        }
      } catch (e) {}
    })()
  ]);

  return {
    text: results.filter(r => r.extract).map(r => `- ${r.title}: ${r.extract}`).join('\n'),
    sources: results.map(r => ({ title: r.title, url: r.url })).slice(0, 8)
  };
}

async function callBackupText(promptText) {
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: promptText }]
        })
      });
      if (r.ok) {
        const d = await r.json();
        const parsed = extractJson(d?.choices?.[0]?.message?.content);
        if (parsed) return parsed;
      }
    } catch (e) {}
  }
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    try {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: promptText }]
        })
      });
      if (r.ok) {
        const d = await r.json();
        const parsed = extractJson(d?.choices?.[0]?.message?.content);
        if (parsed) return parsed;
      }
    } catch (e) {}
  }
  return null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return sendErr(res, 405, 'bad_request');

  const keys = getGeminiKeys();
  const hasBackup = Boolean((process.env.GROQ_API_KEY || '').trim() || (process.env.OPENAI_API_KEY || '').trim());
  if (!keys.length && !hasBackup) return sendErr(res, 500, 'no_key');

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const mode = body.mode === 'pdf' ? 'pdf' : body.mode === 'lecture_quiz' ? 'lecture_quiz' : body.mode === 'essay_practice' ? 'essay_practice' : 'search';
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const profile = body.profile || {};
    const files = Array.isArray(body.files) ? body.files : [];
    const query = String(body.query || '').trim();
    const quizCount = Math.min(30, Math.max(4, Number(body.quizCount) || 10));
    const difficulty = ['easy', 'reasonable', 'medium', 'hard', 'genius'].includes(body.difficulty) ? body.difficulty : 'reasonable';
    const diffGuide = {
      easy: 'EASY level: direct, foundational recall and basic definitions.',
      reasonable: 'REASONABLE (معقول) level: solid understanding, comparisons, multi-step applications, and clear real-exam phrasing.',
      medium: 'MEDIUM level: understanding, comparisons, and straightforward applications.',
      hard: 'HARD level: analytical, multi-concept reasoning, real exam traps, and closely related distractors.',
      genius: 'GENIUS / TOP-STUDENT (مستوى الدحيح) level: genuinely difficult, tricky, scenario-based and deep conceptual deduction questions. Avoid obvious answers; make every MCQ option plausible and test subtle edge cases, distinctions, and problem-solving!'
    }[difficulty];

    const styleDesc = profile.style === 'formal'
      ? (lang === 'ar' ? 'Modern Standard Arabic (academic)' : 'academic English')
      : profile.style === 'exam'
      ? (lang === 'ar' ? 'exam-focused clear Egyptian Arabic' : 'exam-focused concise English')
      : (lang === 'ar' ? 'simple friendly Egyptian Arabic' : 'simple friendly English');

    const profileLine = [
      profile.name ? `Name: ${profile.name}` : '',
      profile.gender ? `Gender: ${profile.gender}` : '',
      profile.age ? `Age: ${profile.age}` : '',
      profile.curriculum ? `Curriculum: ${profile.curriculum}` : '',
      profile.stage ? `Stage: ${profile.stage}` : '',
      profile.grade ? `Grade: ${profile.grade}` : '',
      profile.track ? `Track: ${profile.track}` : '',
      profile.term ? `Term: ${profile.term}` : '',
      profile.major ? `Major/Topic: ${profile.major}` : ''
    ].filter(Boolean).join(' | ');

    const schema = `Return ONLY valid JSON (no markdown, no backticks) matching exactly:
{
  "lectures": [
    {
      "file": "filename or topic",
      "title": "clear title",
      "summary": "clear concise summary",
      "concepts": ["key concept 1", "key concept 2", "key concept 3"],
      "definitions": [{ "term": "term", "meaning": "meaning" }],
      "formulas": ["formula or rule if any"],
      "traps": ["exam trap 1", "exam trap 2"]
    }
  ],
  "flashcards": [{ "lecture": 0, "q": "question", "a": "short answer" }],
  "quiz": [
    { "type": "tf", "q": "statement", "answer": true, "explanation": "why" },
    { "type": "mcq", "q": "question", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "why" }
  ],
  "sources": [{ "title": "source name", "url": "" }]
}`;

    const parts = [];
    let wiki = { text: '', sources: [] };
    let promptText = '';
    let hasBinaryPdf = false;

    if (mode === 'essay_practice') {
      const lectureTitle = String(body.lectureTitle || 'Lecture').trim();
      const lectureText = String(body.lectureText || '').trim().slice(0, 14000);
      promptText = `You are an expert tutor on MoDx Smart Study Platform.
Output language: ${lang === 'ar' ? 'Arabic (clear friendly Egyptian Arabic explanations)' : 'English'}.
Lecture: "${lectureTitle}"
Content:
${lectureText}

Create:
1. A clear explanation of the main law / formula / essay principle from this lecture (or main conceptual framework if non-math).
2. Exactly 3 progressive application/essay practice questions so the student can solve them in their notebook and upload a photo of their solution.
Return ONLY valid JSON:
{
  "formulaExplain": "clear explanation of the law/rule/principle with an example",
  "problems": [
    { "q": "practice problem 1", "hint": "short helpful hint" },
    { "q": "practice problem 2", "hint": "short helpful hint" },
    { "q": "practice problem 3", "hint": "short helpful hint" }
  ]
}`;
      parts.push({ text: promptText });
    } else if (mode === 'lecture_quiz') {
      const lectureTitle = String(body.lectureTitle || 'Lecture').trim();
      const lectureText = String(body.lectureText || '').trim().slice(0, 18000);
      const levelCounts = { easy: 5, reasonable: 8, medium: 8, hard: 12, genius: 15 };
      const qCount = levelCounts[difficulty] || quizCount;
      promptText = `You are a STRICT university/school exam writer on MoDx Smart Study Platform.
Student profile: ${profileLine || 'student'}.
Output language: ${lang === 'ar' ? 'Arabic' : 'English'}.
Exam style: ${styleDesc}.
Target difficulty: ${diffGuide}
EXACT number of questions to generate: ${qCount} (mix of MCQ with 4 sharp options and True/False — mostly MCQ for harder levels!).

CRITICAL EXAM INTEGRITY RULES:
- EVERY SINGLE question MUST come STRICTLY and EXCLUSIVELY from the lecture content below ("${lectureTitle}").
- Do NOT ask anything outside this lecture or from other chapters!
- Make the student feel like they are sitting inside a REAL, serious exam hall — crisp phrasing, realistic distractors, zero fluff or joke questions.
- At higher levels (hard / genius), test subtle distinctions, cause-and-effect, scenarios, formulas/definitions, and common exam traps drawn from this lecture.
- Provide a clear, concise "explanation" for every single question citing the exact point from the lecture.

LECTURE TITLE: ${lectureTitle}
LECTURE CONTENT:
${lectureText}

Return ONLY valid JSON matching:
{
  "quiz": [
    { "type": "mcq", "q": "question", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "why" },
    { "type": "tf", "q": "statement", "answer": true, "explanation": "why" }
  ]
}`;
      parts.push({ text: promptText });
    } else if (mode === 'pdf' && files.length) {
      promptText = `You are an expert tutor and textbook author on MoDx Smart Study Platform.
Student profile: ${profileLine || 'student'}.
Write in: ${styleDesc}. Output language: ${lang === 'ar' ? 'Arabic' : 'English'}.
Subject / Book / Topic: "${query}".
${wiki.text ? `Additional reference excerpts (may be high-level):\n${wiki.text}\n` : ''}

CRITICAL QUALITY RULES:
- Do NOT return a single shallow overview lecture! Even if the reference excerpts are brief or general, use your comprehensive academic knowledge of "${query}" tailored specifically to the student's exact curriculum, stage, grade, and term (${profile.curriculum || 'Arab/General'} · ${profile.stage || ''} · ${profile.grade || ''} · ${profile.term || ''}).
- Return a MINIMUM of 4 and up to 6 RICH, DETAILED lectures structured like a real textbook divided into Chapters & Lessons (e.g., "الوحدة/الفصل الأول: ... — الدرس 1"، "الفصل الأول: ... — الدرس 2"، "الفصل الثاني: ..." in Arabic; or "Chapter 1: ... — Lesson 1" in English).
- For broad school subjects like Social Studies (الدراسات الاجتماعية), Science (العلوم), Math, History, Geography, etc., cover the actual major units of that subject (e.g., Geography units, History units, Civics/National topics for the student's grade).
- EVERY single lecture MUST contain:
  * "summary": rich 4–6 sentence clear explanation with real concrete examples, dates, facts, or steps (not vague advice!).
  * "concepts": 4 to 6 concrete detailed bullet points.
  * "definitions": 3 to 5 accurate term-meaning pairs.
  * "formulas": 2 to 4 key rules, laws, dates, or quick-recall facts.
  * "traps": 2 to 3 common exam mistakes/traps.
- Generate EXACTLY ${quizCount} quiz questions (mix of True/False and 4-option MCQs) strictly matching this difficulty: ${diffGuide}
- Include 10 to 14 sharp flashcards covering all lectures.
- Do NOT include raw URLs inside text; cite source names only.
${schema}`;
      parts.push({ text: promptText });
      for (const f of files.slice(0, 12)) {
        if (f && f.text) {
          parts.push({ text: `\n--- FILE: ${f.name || 'file'} ---\n${String(f.text).slice(0, 60000)}` });
        } else if (f && f.data) {
          hasBinaryPdf = true;
          const raw = String(f.data);
          const m = raw.match(/^data:([^;]+);base64,/);
          const mime = f.mimeType || (m ? m[1] : 'application/pdf');
          const label = mime.startsWith('image/') ? 'IMAGE NOTE' : mime.startsWith('audio/') ? 'VOICE NOTE (transcribe & extract every concept accurately!)' : 'PDF FILE';
          parts.push({ text: `\n--- ${label}: ${f.name || 'file'} ---` });
          parts.push({ inlineData: { mimeType: mime, data: raw.replace(/^data:[^;]+;base64,/, '') } });
        }
      }
    } else {
      wiki = await fetchMultiSources(profile.grade && query.split(/\s+/).length <= 2 ? `${query} ${profile.grade}` : query, lang);
      promptText = `You are an expert tutor on MoDx Smart Study Platform.
Student profile: ${profileLine || 'student'}.
Write in: ${styleDesc}. Output language: ${lang === 'ar' ? 'Arabic' : 'English'}.
Topic / Lesson: "${query}".
${wiki.text ? `Verified Wikipedia references:\n${wiki.text}\n` : ''}
Create 2 to 3 focused, accurate lectures tailored to the student's curriculum and age. Include flashcards and both True/False and MCQ quiz items. Do NOT include raw URLs inside text.
${schema}`;
      parts.push({ text: promptText });
    }

    const payload = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: 7000,
        responseMimeType: 'application/json'
      }
    };

    let parsed = null;
    let lastCode = 'busy';
    let lastStatus = 503;

    if (keys.length) {
      const models = getGeminiModels();
      const start = Math.floor(Math.random() * keys.length);
      outer:
      for (const model of models) {
        for (let i = 0; i < keys.length; i++) {
          const key = keys[(start + i) % keys.length];
          try {
            const gRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
              { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
            );
            if (gRes.ok) {
              const d = await gRes.json();
              parsed = extractJson(d?.candidates?.[0]?.content?.parts?.[0]?.text);
              if (parsed) break outer;
              lastCode = 'bad_output';
              lastStatus = 502;
              continue;
            }
            if (gRes.status === 429) { lastCode = 'rate_limit'; lastStatus = 429; continue; }
            if (gRes.status === 401 || gRes.status === 403) { lastCode = 'no_key'; lastStatus = 500; continue; }
            if (gRes.status === 413) { lastCode = 'too_large'; lastStatus = 413; break outer; }
            if (gRes.status === 404) { continue; }
            lastCode = 'busy'; lastStatus = 503;
          } catch (e) {
            lastCode = 'busy'; lastStatus = 503;
          }
        }
      }
    }

    if (!parsed && !hasBinaryPdf && hasBackup) {
      parsed = await callBackupText(promptText);
    }

    if (!parsed) return sendErr(res, lastStatus, lastCode);
    if (mode === 'essay_practice') {
      return res.status(200).json({
        formulaExplain: String(parsed.formulaExplain || ''),
        problems: Array.isArray(parsed.problems) ? parsed.problems.slice(0, 3).map(pr => ({ q: String(pr.q || ''), hint: String(pr.hint || '') })) : []
      });
    }
    if (mode === 'lecture_quiz') {
      const normalized = normalizeReview({ quiz: parsed.quiz || [] }, String(body.lectureTitle || 'Lecture'));
      return res.status(200).json({
        quiz: normalized.quiz,
        difficulty,
        lectureTitle: String(body.lectureTitle || ''),
        grounded: true
      });
    }
    const normalized = normalizeReview(parsed, mode === 'pdf' ? (files[0]?.name || 'file.pdf') : query);
    if (mode !== 'pdf' && wiki.sources.length) normalized.sources = wiki.sources;
    return res.status(200).json({ ...normalized, grounded: mode === 'pdf' || wiki.sources.length > 0 });
  } catch (e) {
    return sendErr(res, 500, 'server');
  }
};
p(k => k.trim()).filter(Boolean);
  if (multi.length) return multi;
  const single = (process.env.GEMINI_API_KEY || '').trim();
  return single ? [single] : [];
}

function getGeminiModels() {
  const env = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '')
    .split(',').map(m => m.trim()).filter(Boolean);
  return env.length ? env : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.0-flash'];
}

function extractJson(raw) {
  if (!raw) return null;
  const clean = String(raw).replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const m = clean.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}

function normalizeReview(obj, fallbackFile) {
  const lectures = (Array.isArray(obj.lectures) ? obj.lectures : []).map(l => ({
    file: String(l.file || fallbackFile || ''),
    title: String(l.title || fallbackFile || 'Lecture'),
    summary: String(l.summary || ''),
    concepts: Array.isArray(l.concepts) ? l.concepts.map(String) : [],
    definitions: (Array.isArray(l.definitions) ? l.definitions : []).map(d => ({
      term: String(d.term || ''),
      meaning: String(d.meaning || '')
    })).filter(d => d.term || d.meaning),
    formulas: Array.isArray(l.formulas) ? l.formulas.map(String) : [],
    traps: Array.isArray(l.traps) ? l.traps.map(String) : []
  }));
  const flashcards = (Array.isArray(obj.flashcards) ? obj.flashcards : []).map(c => ({
    lecture: Number(c.lecture) || 0,
    q: String(c.q || ''),
    a: String(c.a || '')
  })).filter(c => c.q && c.a);
  const quiz = (Array.isArray(obj.quiz) ? obj.quiz : []).map(q => {
    if (q.type === 'mcq' && Array.isArray(q.options) && q.options.length >= 2) {
      return {
        type: 'mcq',
        q: String(q.q || ''),
        options: q.options.map(String),
        answer: Math.min(q.options.length - 1, Math.max(0, Number(q.answer) || 0)),
        explanation: String(q.explanation || '')
      };
    }
    return {
      type: 'tf',
      q: String(q.q || ''),
      answer: Boolean(q.answer),
      explanation: String(q.explanation || '')
    };
  }).filter(q => q.q);
  const sources = (Array.isArray(obj.sources) ? obj.sources : []).filter(s => s && s.title).map(s => ({
    title: String(s.title),
    url: typeof s.url === 'string' && /^https:\/\//.test(s.url) ? s.url : ''
  }));
  return { lectures, flashcards, quiz, sources };
}

async function fetchMultiSources(query, lang) {
  const q = String(query || '').trim();
  if (!q) return { text: '', sources: [] };
  const results = [];
  const seenUrls = new Set();
  const pushSrc = (title, url, extract) => {
    if (!title || (url && seenUrls.has(url))) return;
    if (url) seenUrls.add(url);
    results.push({ title, url: url || '', extract: extract ? String(extract).slice(0, 750) : '' });
  };

  const langs = lang === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  await Promise.all([
    // Wikipedia AR & EN — pull multiple related articles to cover book chapters
    ...langs.map(async (lg) => {
      try {
        const sRes = await fetch(`https://${lg}.wikipedia.org/w/rest.php/v1/search/page?limit=4&q=${encodeURIComponent(q)}`, {
          headers: { 'User-Agent': 'MoDxSmartStudy/2.0' }
        });
        if (!sRes.ok) return;
        const found = await sRes.json();
        for (const page of (found.pages || []).slice(0, 3)) {
          try {
            const sumRes = await fetch(`https://${lg}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.key)}`, {
              headers: { 'User-Agent': 'MoDxSmartStudy/2.0' }
            });
            if (!sumRes.ok) continue;
            const sum = await sumRes.json();
            if (!sum.extract || sum.type === 'disambiguation') continue;
            pushSrc(
              `${lg === 'ar' ? 'ويكيبيديا العربية: ' : 'English Wikipedia: '}${sum.title}`,
              `https://${lg}.wikipedia.org/wiki/${encodeURIComponent(page.key)}`,
              sum.extract
            );
          } catch (e) {}
        }
      } catch (e) {}
    }),
    // OpenLibrary Books API — real textbooks & references (free, no key)
    (async () => {
      try {
        const bRes = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=3`, {
          headers: { 'User-Agent': 'MoDxSmartStudy/2.0' }
        });
        if (!bRes.ok) return;
        const bData = await bRes.json();
        for (const doc of (bData.docs || []).slice(0, 3)) {
          const author = Array.isArray(doc.author_name) ? doc.author_name[0] : '';
          const title = doc.title ? `${doc.title}${author ? ' — ' + author : ''}` : '';
          const url = doc.key ? `https://openlibrary.org${doc.key}` : '';
          if (title) pushSrc(`مرجع كتاب: ${title}`, url, `Reference textbook: ${title}`);
        }
      } catch (e) {}
    })()
  ]);

  return {
    text: results.filter(r => r.extract).map(r => `- ${r.title}: ${r.extract}`).join('\n'),
    sources: results.map(r => ({ title: r.title, url: r.url })).slice(0, 8)
  };
}

async function callBackupText(promptText) {
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: promptText }]
        })
      });
      if (r.ok) {
        const d = await r.json();
        const parsed = extractJson(d?.choices?.[0]?.message?.content);
        if (parsed) return parsed;
      }
    } catch (e) {}
  }
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    try {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: promptText }]
        })
      });
      if (r.ok) {
        const d = await r.json();
        const parsed = extractJson(d?.choices?.[0]?.message?.content);
        if (parsed) return parsed;
      }
    } catch (e) {}
  }
  return null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return sendErr(res, 405, 'bad_request');

  const keys = getGeminiKeys();
  const hasBackup = Boolean((process.env.GROQ_API_KEY || '').trim() || (process.env.OPENAI_API_KEY || '').trim());
  if (!keys.length && !hasBackup) return sendErr(res, 500, 'no_key');

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const mode = body.mode === 'pdf' ? 'pdf' : 'search';
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const profile = body.profile || {};
    const files = Array.isArray(body.files) ? body.files : [];
    const query = String(body.query || '').trim();
    const quizCount = Math.min(30, Math.max(4, Number(body.quizCount) || 10));
    const difficulty = ['easy', 'medium', 'hard', 'genius'].includes(body.difficulty) ? body.difficulty : 'medium';
    const diffGuide = {
      easy: 'EASY level: direct, foundational recall and basic definitions.',
      medium: 'MEDIUM level: understanding, comparisons, and straightforward applications.',
      hard: 'HARD level: analytical, multi-concept reasoning, real exam traps, and closely related distractors.',
      genius: 'GENIUS / TOP-STUDENT (مستوى الدحيح) level: genuinely difficult, tricky, scenario-based and deep conceptual deduction questions. Avoid obvious answers; make every MCQ option plausible and test subtle edge cases, distinctions, and problem-solving!'
    }[difficulty];

    const styleDesc = profile.style === 'formal'
      ? (lang === 'ar' ? 'Modern Standard Arabic (academic)' : 'academic English')
      : profile.style === 'exam'
      ? (lang === 'ar' ? 'exam-focused clear Egyptian Arabic' : 'exam-focused concise English')
      : (lang === 'ar' ? 'simple friendly Egyptian Arabic' : 'simple friendly English');

    const profileLine = [
      profile.name ? `Name: ${profile.name}` : '',
      profile.gender ? `Gender: ${profile.gender}` : '',
      profile.age ? `Age: ${profile.age}` : '',
      profile.curriculum ? `Curriculum: ${profile.curriculum}` : '',
      profile.stage ? `Stage: ${profile.stage}` : '',
      profile.grade ? `Grade: ${profile.grade}` : '',
      profile.track ? `Track: ${profile.track}` : '',
      profile.term ? `Term: ${profile.term}` : '',
      profile.major ? `Major/Topic: ${profile.major}` : ''
    ].filter(Boolean).join(' | ');

    const schema = `Return ONLY valid JSON (no markdown, no backticks) matching exactly:
{
  "lectures": [
    {
      "file": "filename or topic",
      "title": "clear title",
      "summary": "clear concise summary",
      "concepts": ["key concept 1", "key concept 2", "key concept 3"],
      "definitions": [{ "term": "term", "meaning": "meaning" }],
      "formulas": ["formula or rule if any"],
      "traps": ["exam trap 1", "exam trap 2"]
    }
  ],
  "flashcards": [{ "lecture": 0, "q": "question", "a": "short answer" }],
  "quiz": [
    { "type": "tf", "q": "statement", "answer": true, "explanation": "why" },
    { "type": "mcq", "q": "question", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "why" }
  ],
  "sources": [{ "title": "source name", "url": "" }]
}`;

    const parts = [];
    let wiki = { text: '', sources: [] };
    let promptText = '';
    let hasBinaryPdf = false;

    if (mode === 'pdf' && files.length) {
      promptText = `You are an expert tutor and textbook author on MoDx Smart Study Platform.
Student profile: ${profileLine || 'student'}.
Write in: ${styleDesc}. Output language: ${lang === 'ar' ? 'Arabic' : 'English'}.
Subject / Book / Topic: "${query}".
${wiki.text ? `Additional reference excerpts (may be high-level):\n${wiki.text}\n` : ''}

CRITICAL QUALITY RULES:
- Do NOT return a single shallow overview lecture! Even if the reference excerpts are brief or general, use your comprehensive academic knowledge of "${query}" tailored specifically to the student's exact curriculum, stage, grade, and term (${profile.curriculum || 'Arab/General'} · ${profile.stage || ''} · ${profile.grade || ''} · ${profile.term || ''}).
- Return a MINIMUM of 4 and up to 6 RICH, DETAILED lectures structured like a real textbook divided into Chapters & Lessons (e.g., "الوحدة/الفصل الأول: ... — الدرس 1"، "الفصل الأول: ... — الدرس 2"، "الفصل الثاني: ..." in Arabic; or "Chapter 1: ... — Lesson 1" in English).
- For broad school subjects like Social Studies (الدراسات الاجتماعية), Science (العلوم), Math, History, Geography, etc., cover the actual major units of that subject (e.g., Geography units, History units, Civics/National topics for the student's grade).
- EVERY single lecture MUST contain:
  * "summary": rich 4–6 sentence clear explanation with real concrete examples, dates, facts, or steps (not vague advice!).
  * "concepts": 4 to 6 concrete detailed bullet points.
  * "definitions": 3 to 5 accurate term-meaning pairs.
  * "formulas": 2 to 4 key rules, laws, dates, or quick-recall facts.
  * "traps": 2 to 3 common exam mistakes/traps.
- Generate EXACTLY ${quizCount} quiz questions (mix of True/False and 4-option MCQs) strictly matching this difficulty: ${diffGuide}
- Include 10 to 14 sharp flashcards covering all lectures.
- Do NOT include raw URLs inside text; cite source names only.
${schema}`;
      parts.push({ text: promptText });
      for (const f of files.slice(0, 10)) {
        if (f && f.text) {
          parts.push({ text: `\n--- FILE: ${f.name || 'file.pdf'} ---\n${String(f.text).slice(0, 60000)}` });
        } else if (f && f.data) {
          hasBinaryPdf = true;
          parts.push({ text: `\n--- PDF FILE: ${f.name || 'file.pdf'} ---` });
          parts.push({ inlineData: { mimeType: 'application/pdf', data: String(f.data).replace(/^data:application\/pdf;base64,/, '') } });
        }
      }
    } else {
      wiki = await fetchMultiSources(profile.grade && query.split(/\s+/).length <= 2 ? `${query} ${profile.grade}` : query, lang);
      promptText = `You are an expert tutor on MoDx Smart Study Platform.
Student profile: ${profileLine || 'student'}.
Write in: ${styleDesc}. Output language: ${lang === 'ar' ? 'Arabic' : 'English'}.
Topic / Lesson: "${query}".
${wiki.text ? `Verified Wikipedia references:\n${wiki.text}\n` : ''}
Create 2 to 3 focused, accurate lectures tailored to the student's curriculum and age. Include flashcards and both True/False and MCQ quiz items. Do NOT include raw URLs inside text.
${schema}`;
      parts.push({ text: promptText });
    }

    const payload = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: 7000,
        responseMimeType: 'application/json'
      }
    };

    let parsed = null;
    let lastCode = 'busy';
    let lastStatus = 503;

    if (keys.length) {
      const models = getGeminiModels();
      const start = Math.floor(Math.random() * keys.length);
      outer:
      for (const model of models) {
        for (let i = 0; i < keys.length; i++) {
          const key = keys[(start + i) % keys.length];
          try {
            const gRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
              { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
            );
            if (gRes.ok) {
              const d = await gRes.json();
              parsed = extractJson(d?.candidates?.[0]?.content?.parts?.[0]?.text);
              if (parsed) break outer;
              lastCode = 'bad_output';
              lastStatus = 502;
              continue;
            }
            if (gRes.status === 429) { lastCode = 'rate_limit'; lastStatus = 429; continue; }
            if (gRes.status === 401 || gRes.status === 403) { lastCode = 'no_key'; lastStatus = 500; continue; }
            if (gRes.status === 413) { lastCode = 'too_large'; lastStatus = 413; break outer; }
            if (gRes.status === 404) { continue; }
            lastCode = 'busy'; lastStatus = 503;
          } catch (e) {
            lastCode = 'busy'; lastStatus = 503;
          }
        }
      }
    }

    if (!parsed && !hasBinaryPdf && hasBackup) {
      parsed = await callBackupText(promptText);
    }

    if (!parsed) return sendErr(res, lastStatus, lastCode);
    const normalized = normalizeReview(parsed, mode === 'pdf' ? (files[0]?.name || 'file.pdf') : query);
    if (mode !== 'pdf' && wiki.sources.length) normalized.sources = wiki.sources;
    return res.status(200).json({ ...normalized, grounded: mode === 'pdf' || wiki.sources.length > 0 });
  } catch (e) {
    return sendErr(res, 500, 'server');
  }
};
