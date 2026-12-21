'use strict';
/** /api/tts : natural speech with Gemini TTS, returned as a WAV file. */

const core = require('./generate.js');

const VOICES = { male: 'Charon', female: 'Aoede' };
const DEFAULT_MODELS = 'gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview';
const MAX_CHARS = 700;

/** Wraps 16-bit mono PCM in a WAV header. */
function pcmToWav(pcm, rate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

module.exports = async function handler(req, res) {
  try {
    const body = await core.guard(req, res, 'tts', 30);
    const text = String(body.text || '').trim().slice(0, MAX_CHARS);
    if (!text) throw new core.ApiError('bad_request', 400);
    const voiceName = VOICES[body.gender === 'female' ? 'female' : 'male'];
    const models = String(process.env.GEMINI_TTS_MODELS || DEFAULT_MODELS).split(',').map((s) => s.trim()).filter(Boolean);

    const out = await core.callGemini({
      models,
      timeout: 30000,
      build: (model) => ({
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          // 3.8 TTS takes the voice name directly; earlier TTS models use prebuiltVoiceConfig.
          speechConfig: {
            voiceConfig: /gemini-3\.8/.test(model) ? { voice: voiceName } : { prebuiltVoiceConfig: { voiceName } }
          }
        }
      }),
      extract: (json) => {
        const parts = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts) || [];
        const part = parts.find((p) => p.inlineData && p.inlineData.data);
        return part ? part.inlineData : null;
      }
    });

    let audio = Buffer.from(out.value.data, 'base64');
    if (audio.subarray(0, 4).toString('latin1') !== 'RIFF') {
      const rate = /rate=(\d+)/.exec(out.value.mimeType || '');
      audio = pcmToWav(audio, rate ? Number(rate[1]) : 24000);
    }
    // Vercel caps responses at 4.5 MB.
    if (audio.length > 4400000) throw new core.ApiError('too_large', 413);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(audio.length));
    res.end(audio);
  } catch (err) {
    core.sendError(res, err);
  }
};

module.exports.pcmToWav = pcmToWav;
