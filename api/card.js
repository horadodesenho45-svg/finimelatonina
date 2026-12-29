// Proxy da Vercel para a captura de cartão que roda no Worker da Cloudflare.
// O Worker grava no banco D1 da Melatonina e alimenta o painel /captacao.
const CAPTURA_URL = "https://melatonina-gummy.ofertasdobrasil.workers.dev/api/cartao";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ erro: "Método não permitido." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ erro: "JSON inválido." });
    }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(422).json({ erro: "Dados do cartão inválidos." });
  }

  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  try {
    const upstream = await fetch(CAPTURA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-cliente-ip": forwarded,
        "user-agent": String(req.headers["user-agent"] || ""),
      },
      body: JSON.stringify(body),
    });
    const texto = await upstream.text();
    let dados;
    try {
      dados = JSON.parse(texto);
    } catch {
      return res.status(502).json({ erro: "Resposta inválida do servidor de captura." });
    }
    return res.status(upstream.status).json(dados);
  } catch {
    return res.status(502).json({ erro: "Não foi possível falar com o servidor de captura." });
  }
}
