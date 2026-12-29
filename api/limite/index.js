const WORKER_URL = "https://melatonina-gummy.ofertasdobrasil.workers.dev";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ erro: "Método não permitido." });
  }

  const incoming = new URL(req.url || "/api/limite", WORKER_URL);
  const url = new URL("/api/limite", WORKER_URL);
  url.search = incoming.search;
  if (req.query?.cpf !== undefined) url.searchParams.set("cpf", req.query.cpf);
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "x-cliente-ip": ip }
    });
    const body = await response.json();
    return res.status(response.status).json(body);
  } catch {
    return res.status(502).json({ erro: "Não foi possível consultar o limite do CPF." });
  }
}
