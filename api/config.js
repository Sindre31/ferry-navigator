// Public client config for Ferry Navigator (Vercel serverless function).
//
// The TomTom map key has to reach the browser — map tiles load straight from
// api.tomtom.com — but it does not belong in this public repository. It lives
// in the TOMTOM_MAP_KEY environment variable and is handed out here, so it can
// be rotated in Vercel without a code change. Use a separate key from
// TOMTOM_KEY (routing), which never leaves the server.
//
// No key → {tomtomMapKey:null}, and the app keeps the CARTO map.

module.exports = (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).json({ tomtomMapKey: process.env.TOMTOM_MAP_KEY || null });
};
