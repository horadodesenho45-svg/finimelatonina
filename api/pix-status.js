const WORKER_URL = "https://melatonina-gummy.ofertasdobrasil.workers.dev";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ erro: "Método não permitido." });
  }

  const incoming = new URL(req.url || "/api/pix-status", WORKER_URL);
  const reference = req.query?.reference ?? incoming.searchParams.get("reference") ?? "";
  const url = new URL("/api/pix-status", WORKER_URL);
  url.searchParams.set("reference", reference);
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    const body = await response.json();
    return res.status(response.status).json(body);
  } catch {
    return res.status(502).json({ erro: "Não foi possível consultar o status do Pix." });
  }
}
