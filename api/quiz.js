export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server is missing its GROQ_API_KEY configuration." });
  }

  const messages = req.body && req.body.messages;
  const prompt = Array.isArray(messages) && messages[0] && messages[0].content;
  if (typeof prompt !== "string" || !prompt.trim()) {
    return res.status(400).json({ error: "A non-empty study prompt is required." });
  }
  if (prompt.length > 30000) {
    return res.status(413).json({ error: "The notes are too long. Please upload a smaller set of notes." });
  }

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + apiKey
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        reasoning_format: "hidden",
        temperature: 0.25,
        max_completion_tokens: 5000
      })
    });

    const responseText = await response.text();
    if (!response.ok) {
      return res.status(response.status).json({
        error: "The quiz provider could not complete the request.",
        providerStatus: response.status
      });
    }

    let data;
    try {
      data = JSON.parse(responseText);
    } catch (_) {
      return res.status(502).json({ error: "The quiz provider returned an unreadable response." });
    }
    const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content) {
      return res.status(502).json({ error: "The quiz provider returned no question content." });
    }
    return res.status(200).json(data);
  } catch (_) {
    return res.status(502).json({ error: "Could not connect to the quiz provider. Please try again." });
  }
}