// Vercel Serverless Function: /api/sync
// Optional Supabase Cloud Sync for MoDx Smart Study Platform.
// If SUPABASE_URL & SUPABASE_ANON_KEY are not set yet, responds gracefully with { enabled: false }
// so the frontend keeps saving permanently in browser storage without errors.

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return url && key ? { url, key } : null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const cfg = getSupabaseConfig();
  if (!cfg) {
    return res.status(200).json({ enabled: false, reason: 'not_configured' });
  }

  const headers = {
    'Content-Type': 'application/json',
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`
  };

  try {
    if (req.method === 'GET') {
      const studentKey = String(req.query?.studentKey || '').trim().toLowerCase();
      const pinHash = String(req.query?.pinHash || '').trim();
      if (!studentKey) return res.status(400).json({ enabled: true, error: 'missing_student_key' });

      const r = await fetch(
        `${cfg.url}/rest/v1/modx_students?student_key=eq.${encodeURIComponent(studentKey)}&select=student_key,pin_hash,profile,reviews,mastery,updated_at`,
        { headers }
      );
      if (!r.ok) return res.status(502).json({ enabled: true, error: 'supabase_read_failed' });
      const rows = await r.json();
      if (!rows.length) return res.status(200).json({ enabled: true, found: false });

      const row = rows[0];
      if (row.pin_hash && pinHash && row.pin_hash !== pinHash) {
        return res.status(403).json({ enabled: true, error: 'wrong_pin' });
      }
      return res.status(200).json({
        enabled: true,
        found: true,
        profile: row.profile || {},
        reviews: Array.isArray(row.reviews) ? row.reviews : [],
        mastery: row.mastery || {},
        updatedAt: row.updated_at
      });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const studentKey = String(body.studentKey || '').trim().toLowerCase();
      if (!studentKey) return res.status(400).json({ enabled: true, error: 'missing_student_key' });

      const payload = {
        student_key: studentKey,
        pin_hash: String(body.pinHash || ''),
        profile: body.profile || {},
        reviews: Array.isArray(body.reviews) ? body.reviews : [],
        mastery: body.mastery || {},
        updated_at: new Date().toISOString()
      };

      const r = await fetch(`${cfg.url}/rest/v1/modx_students?on_conflict=student_key`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(payload)
      });
      if (!r.ok) return res.status(502).json({ enabled: true, error: 'supabase_write_failed' });
      return res.status(200).json({ enabled: true, saved: true, updatedAt: payload.updated_at });
    }

    return res.status(405).json({ enabled: true, error: 'method_not_allowed' });
  } catch (e) {
    return res.status(500).json({ enabled: true, error: 'server' });
  }
};
