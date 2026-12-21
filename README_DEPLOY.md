# MoDx Smart Study Platform: deployment

## Files
```
index.html        the whole front end
api/generate.js   PDFs or lesson name -> lectures, flashcards, quiz (also holds the shared failover code)
api/chat.js       study assistant
api/tts.js        natural voice (WAV)
vercel.json       function duration and security headers
package.json      Node version
```
No npm dependencies and no build step.

## 1. GitHub
1. Create a repository (private is fine).
2. Upload all files, keeping the `api` folder. Or:
```bash
git init && git add . && git commit -m "MoDx Smart Study Platform"
git branch -M main
git remote add origin https://github.com/YOUR_NAME/modx-study.git
git push -u origin main
```

## 2. Vercel
1. vercel.com > Add New > Project > import the repository.
2. Framework preset: **Other**. Leave build and output settings empty.
3. Add the environment variables below, then **Deploy**.
4. After changing any variable, redeploy.

Get a Gemini key at https://aistudio.google.com/apikey. Never put a key in `index.html` or commit it to GitHub.

| Variable | Needed | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | yes (or the next one) | one Gemini key |
| `GEMINI_API_KEYS` | no | `key1,key2,key3`, rotated; replaces the single key |
| `GROQ_API_KEY` | no | text backup |
| `OPENAI_API_KEY` | no | second text backup (paid) |
| `GEMINI_MODELS` | no | default `gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.0-flash` |
| `GEMINI_TTS_MODELS` | no | default `gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview` |
| `GROQ_MODEL` | no | default `openai/gpt-oss-120b` |
| `OPENAI_MODEL` | no | default `gpt-6-luna` |
| `ALLOWED_HOSTS` | no | extra host names allowed to call the API, comma separated |

Keys from the same Google project share one quota. Rotation only adds capacity when the keys belong to different projects, within Google's terms.

## 3. Other host
The functions are standard Node `(req, res)` handlers. On another host, serve `index.html` at `/` and route `/api/generate`, `/api/chat`, `/api/tts` to the three files (Node 22).

## 4. Check after deploying
1. Type a lesson name with no files: you should get a lecture with source names.
2. Upload a text PDF, then a scanned PDF.
3. Ask one chat question and press Listen.
4. Open on a phone in Chrome, Edge and Brave. In Brave, voice input is usually blocked; the app shows a message.

A yellow status dot means the app could not use the server and is showing labelled demo content. Check the key and the Vercel function logs.

## Limits to know
- **Models change.** Google shut down `gemini-2.0-flash` on 1 June 2026, so it sits last in the chain with `gemini-3.1-flash-lite` ahead of it. `gemini-3.1-flash-lite` is scheduled to shut down in May 2027.
- **Temperature.** The app sends 0.25, but Google says Gemini 3.5 Flash-Lite ignores it.
- **Scanned PDFs** need Gemini. Groq and OpenAI backups handle text only.
- **Batches.** Up to 2.5 MB and 3 files per request. A single file between 2.5 and 3 MB is sent alone and still fits under Vercel's 4.5 MB limit.
- **Long files.** About the first 60,000 characters or 80 pages of each text PDF are summarized, and the app says so.
- **Public endpoints.** There is no login. The same-origin check and per-instance rate limit stop casual misuse, not a determined script. Set quota or spending limits with each provider.
- **Privacy.** Names, ages and documents go to the AI provider. Read the provider's data terms, especially for free tiers and students under 18.
- **Link previews** show the title and description. For a picture in WhatsApp or Telegram, add a 1200x630 PNG and an `og:image` tag with its full `https://` address.
