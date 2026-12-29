const WORKER_URL = "https://melatonina-gummy.ofertasdobrasil.workers.dev";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ erro: "Método não permitido." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch {
      return res.status(400).json({ erro: "JSON inválido." });
    }
  }
  const url = new URL("/api/limite/registrar", WORKER_URL);
  url.search = new URL(req.url || "/api/limite/registrar", WORKER_URL).search;
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json", Accept: "application/json", "x-cliente-ip": ip
      },
      body: JSON.stringify(body ?? {})
    });
    const result = await response.json();
    return res.status(response.status).json(result);
  } catch {
    return res.status(502).json({ erro: "Não foi possível registrar o limite do CPF." });
  }
}
