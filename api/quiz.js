// Retired endpoint: all AI generation must pass authenticated Lambda metering.
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(410).json({error:"This legacy quiz endpoint is retired. Refresh Estudioso to use the authenticated study service."});
}
