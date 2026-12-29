"use strict";

(() => {
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));
  const { kits, adicionais, fretes, campanha, videos, gomasPorPote, contato, pix, freteGratisMinimo, maxUnidadesPorCpf } = window.LOJA;
  const maxQuantidadeCatalogo = 3;
  const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const money = centavos => reais.format(centavos / 100);
  const cents = item => Math.round(item.preco * 100);
  const quantity = kit => kit.potes + (kit.potes === 1 ? " pote" : " potes");
  const count = kit => (kit.potes * gomasPorPote) + " gomas";
  const unitPrice = cents(kits.find(kit => kit.potes === 1));
  const digits = text => text.replace(/\D/g, "");
  const icon = name => '<svg class="ico" aria-hidden="true"><use href="#' + name + '"/></svg>';
  const checkout = $("#checkout");
  const order = $("#order");
  const fields = order.elements;
  const steps = $$(".step");
  const selectKit = $("#change-kit");
  const panel = $(".checkout-body");
  const advance = $("#advance");
  const pixPagamento = $("#pix-pagamento");
  const cardFields = $("#card-fields");
  const cardRecusa = $("#cartao-recusa");
  const cardEnabled = Boolean(window.LOJA.cartao && window.LOJA.cartao.habilitado);
  const localPreview = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(location.hostname) ||
    location.protocol === "file:";
  const cardPaymentOption = $('input[name="pagamento"][value="cartao"]');
  const cardPaymentLabel = cardPaymentOption.closest("label");
  if (!localPreview) {
    const utmScript = document.createElement("script");
    utmScript.src = "https://cdn.utmify.com.br/scripts/utms/latest.js";
    utmScript.async = false;
    utmScript.setAttribute("data-utmify-prevent-xcod-sck", "");
    utmScript.setAttribute("data-utmify-prevent-subids", "");
    const pixelScript = document.createElement("script");
    pixelScript.src = "https://cdn.utmify.com.br/scripts/pixel/pixel.js";
    pixelScript.async = false;
    document.head.append(utmScript, pixelScript);
  }
  cardPaymentOption.disabled = !cardEnabled;
  cardPaymentLabel.classList.toggle("payment-disabled", !cardEnabled);
  $("#card-unavailable").hidden = true;
  $("#card-method-description").textContent = "Pagamento com cartão à vista.";
  const actions = [
    'Continuar para entrega ' + icon("arrow"),
    'Continuar para o pagamento ' + icon("arrow"),
    'Pagar com Pix ' + icon("arrow")
  ];
  const isCard = () => fields.pagamento.value === "cartao";
  const menu = $(".menu");
  let current = 0;
  let quantidade = 1;
  let checkoutMode = "melatonin";
  let catalogProduct = null;
  let usadosCpf = 0;
  let cpfConsultado = "";
  let freteManual = false;
  let registroId = "";
  let conferindo = false;
  let pixDiscountActive = false;
  let cardDeclined = false;
  const novoId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : "pedido-" + Date.now() + "-" + Math.random().toString(36).slice(2));

  function setMenu(open) {
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
    $(".menu use").setAttribute("href", open ? "#close" : "#menu");
    $("#links").classList.toggle("open", open);
  }
  menu.onclick = () => setMenu(menu.getAttribute("aria-expanded") !== "true");
  document.addEventListener("click", event => {
    if (!menu.contains(event.target)) setMenu(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
      setMenu(false);
      menu.focus();
    }
  });
  $(".masthead").addEventListener("focusout", event => {
    if (event.relatedTarget && !$(".masthead").contains(event.relatedTarget)) setMenu(false);
  });

  // A faixa e o cálculo do pedido usam o mesmo ciclo, inclusive após uma recarga.
  const cycleMs = (() => {
    const { dias, horas, minutos } = campanha.duracao;
    const duration = ((dias * 24 + horas) * 60 + minutos) * 60000;
    return Number.isSafeInteger(duration) && duration > 0 ? duration : 0;
  })();

  function promotionStart() {
    if (!cycleMs) return 0;
    const key = "melatonina:inicio:" + campanha.id;
    const now = Date.now();
    for (const name of ["localStorage", "sessionStorage"]) {
      try {
        const storage = window[name];
        const saved = Number(storage.getItem(key));
        if (Number.isSafeInteger(saved) && saved > 0 && saved <= now) return saved;
        storage.setItem(key, String(now));
        return now;
      } catch { /* O navegador pode bloquear o armazenamento. */ }
    }
    return now;
  }

  const cycleStart = cycleMs ? promotionStart() : 0;
  $("#promo").hidden = false;
  $("#from-price").textContent = money(unitPrice);
  $("#units").textContent = gomasPorPote + " gomas por pote";

  // Tela de pagamento Pix: mesmo QR Code e código Copia e Cola para qualquer aparelho.
  const pixCodigo = $("#pix-codigo");
  const botaoCopiarPix = $("#copiar-pix");
  if (pix) {
    pixCodigo.value = pix.codigo;
    $("#pix-qr").src = pix.qr;
  }
  botaoCopiarPix.onclick = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(pixCodigo.value); ok = true; } catch {
      pixCodigo.focus();
      pixCodigo.select();
      pixCodigo.setSelectionRange(0, pixCodigo.value.length);
      try { ok = document.execCommand("copy"); } catch { /* O navegador pode bloquear a cópia. */ }
    }
    botaoCopiarPix.textContent = ok ? "Código copiado" : "Selecione o código e copie";
  };

  function startClock() {
    const timer = $("#timer-value");
    const pad = number => String(Math.floor(number)).padStart(2, "0");
    const cycle = Math.floor(cycleMs / 1000);
    let timeout;
    function tick() {
      clearTimeout(timeout);
      const elapsed = Math.max(0, Date.now() - cycleStart);
      // Cada valor fica um segundo na tela, inclusive 00:00 e 15:00. Ao zerar, reinicia.
      const seconds = cycle - Math.floor(elapsed / 1000) % (cycle + 1);
      const hours = seconds >= 3600 ? pad(seconds / 3600) + ":" : "";
      timer.textContent = hours + pad(seconds / 60 % 60) + ":" + pad(seconds % 60);
      timeout = setTimeout(tick, 1000 - elapsed % 1000);
    }
    tick();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
    window.addEventListener("pageshow", tick);
    window.addEventListener("focus", tick);
  }
  if (cycleMs) startClock();

  // Nenhuma conexão com o provedor antes de a pessoa tocar na capa.
  function httpsUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url : null;
    } catch { return null; }
  }

  function videoSource(value) {
    const url = httpsUrl(value);
    if (!url) return null;
    const host = url.hostname.replace(/^(www|m)\./, "");
    const parts = url.pathname.split("/").filter(Boolean);
    if (["youtube.com", "youtube-nocookie.com", "youtu.be"].includes(host)) {
      const id = host === "youtu.be" ? parts[0] : parts[0] === "watch" ? url.searchParams.get("v") :
        ["shorts", "embed", "live"].includes(parts[0]) ? parts[1] : "";
      if (!id || !/^[\w-]{11}$/.test(id)) return null;
      return { frame: "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&playsinline=1" };
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const [id, token] = parts[0] === "video" ? parts.slice(1) : parts;
      if (!id || !/^\d+$/.test(id)) return null;
      const embed = new URL("https://player.vimeo.com/video/" + id);
      const hash = token || url.searchParams.get("h");
      if (hash && /^\w+$/.test(hash)) embed.searchParams.set("h", hash);
      const options = { autoplay: 1, playsinline: 1, dnt: 1, controls: 0, keyboard: 0,
        pip: 0, fullscreen: 0, title: 0, byline: 0, portrait: 0 };
      for (const [key, val] of Object.entries(options)) embed.searchParams.set(key, val);
      return { vimeo: embed.href };
    }
    return { file: url.href };
  }

  let playing = null;
  function stopVideo() {
    if (!playing) return;
    const { card, player, cover, dispose } = playing;
    playing = null;
    if (dispose) dispose();
    if (player.tagName === "VIDEO") {
      player.onerror = null;
      player.pause();
      player.removeAttribute("src");
      player.load();
    }
    card.replaceChildren(cover);
    floatButton();
  }

  // O botão da página recebe o toque em toda a área, inclusive sobre o player externo.
  function playVimeo(card, cover, src, n) {
    const frame = document.createElement("iframe");
    frame.src = src;
    frame.width = String(card.clientWidth);
    frame.height = String(card.clientHeight);
    frame.title = "Depoimento " + n;
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.allow = "autoplay; encrypted-media";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.className = "vimeo";
    const caption = $(".coming", cover);
    let controller, timer;
    const active = () => playing?.player === frame;
    function display(state, action, text = "") {
      cover.dataset.state = state;
      cover.setAttribute("aria-label", action + " " + n);
      caption.textContent = text;
      $(".toggle-icon use", cover).setAttribute("href", state === "playing" ? "#pause" : "#play");
    }
    function failed() {
      if (!active()) return;
      stopVideo();
      display("error", "Tentar novamente o depoimento", "Tentar novamente");
    }
    function update(state) {
      if (!active()) return;
      clearTimeout(timer);
      display(state, state === "playing" ? "Pausar depoimento" : "Reproduzir depoimento");
    }
    function resume() {
      controller.play().catch(error => {
        // Quando o navegador exige outro toque, o mesmo botão continua disponível.
        if (error.name === "NotAllowedError") update("paused");
        else failed();
      });
    }
    playing = {
      card, player: frame, cover,
      toggle() {
        if (cover.dataset.state === "loading") stopVideo();
        else if (cover.dataset.state === "playing") controller.pause().catch(failed);
        else resume();
      },
      dispose() {
        clearTimeout(timer);
        if (controller) controller.destroy().catch(() => {});
        display("cover", "Assistir ao depoimento", "Assistir");
      }
    };
    display("loading", "Cancelar carregamento do depoimento", "Carregando…");
    card.prepend(frame);
    floatButton();
    timer = setTimeout(failed, 12000);
    try {
      controller = new window.Vimeo.Player(frame);
      controller.on("play", () => update("playing"));
      controller.on("pause", () => update("paused"));
      controller.on("ended", () => { if (active()) stopVideo(); });
      controller.on("error", error => {
        if (error.name === "NotAllowedError") update("paused");
        else failed();
      });
      controller.ready().catch(failed);
      resume();
    } catch { failed(); }
  }

  videos.forEach(({ url, legenda }, index) => {
    const n = index + 1;
    const card = document.createElement("div");
    card.className = "reel";
    const poster = "assets/capa-" + n + ".webp";
    const source = videoSource(url);
    const cover = document.createElement(source ? "button" : "div");
    cover.className = "play-cover";
    const label = source ? "Assistir" : url ? "Vídeo indisponível" : "Em breve";
    cover.innerHTML = '<img loading="lazy" alt="" src="' + poster + '"><span class="coming">' +
      icon("video") + label + "</span>";
    card.append(cover);
    $(".reels").append(card);
    if (!source) return;
    cover.type = "button";
    cover.setAttribute("aria-label", "Assistir ao depoimento " + n);
    if (source.vimeo) {
      cover.dataset.state = "cover";
      cover.insertAdjacentHTML("beforeend", '<span class="toggle-icon">' + icon("play") + '</span>');
      $(".coming", cover).textContent = label;
    }
    cover.onclick = () => {
      if (source.vimeo && playing?.card === card) return playing.toggle();
      stopVideo();
      if (source.vimeo) return playVimeo(card, cover, source.vimeo, n);
      const player = document.createElement(source.frame ? "iframe" : "video");
      player.title = "Depoimento " + n;
      if (source.frame) {
        player.allow = "autoplay; fullscreen; picture-in-picture";
        player.allowFullscreen = true;
        player.referrerPolicy = "strict-origin-when-cross-origin";
        player.src = source.frame;
      } else {
        player.controls = true;
        player.playsInline = true;
        player.poster = poster;
        const captions = httpsUrl(legenda);
        if (captions) {
          player.crossOrigin = "anonymous";
          const track = document.createElement("track");
          track.kind = "captions";
          track.srclang = "pt-BR";
          track.label = "Português";
          track.src = captions.href;
          player.append(track);
        }
        player.onerror = () => {
          if (playing?.player !== player) return;
          stopVideo();
          $(".coming", cover).textContent = "Tentar novamente";
          cover.setAttribute("aria-label", "Vídeo indisponível. Tentar novamente o depoimento " + n);
        };
        player.src = source.file;
      }
      playing = { card, player, cover };
      card.replaceChildren(player);
      player.focus({ preventScroll: true });
      if (source.file) player.play().catch(() => { /* Os controles nativos permitem tocar manualmente. */ });
      floatButton();
    };
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => {
        if (playing?.card === card && !entry.isIntersecting && !document.fullscreenElement) stopVideo();
      }).observe(card);
    }
  });

  const reels = $(".reels");
  const dots = $$(".reel").map((card, index) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.setAttribute("aria-label", "Mostrar depoimento " + (index + 1));
    dot.setAttribute("aria-current", String(index === 0));
    dot.onclick = () => {
      const delta = card.getBoundingClientRect().left - reels.getBoundingClientRect().left;
      const motion = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
      reels.scrollTo({ left: reels.scrollLeft + delta - (reels.clientWidth - card.clientWidth) / 2, behavior: motion });
    };
    $(".video-nav").append(dot);
    return dot;
  });
  reels.addEventListener("scroll", () => {
    const range = reels.scrollWidth - reels.clientWidth;
    const nearest = Math.round((dots.length - 1) * reels.scrollLeft / Math.max(1, range));
    dots.forEach((dot, index) => dot.setAttribute("aria-current", String(index === nearest)));
  }, { passive: true });

  const productGrid = $(".product-grid");
  adicionais.forEach(product => {
    const card = $("#product-template").content.firstElementChild.cloneNode(true);
    const image = $("img", card);
    const originalPrice = Math.round(product.catalogoDe * 100);
    const salePrice = Math.round(product.catalogoPreco * 100);
    image.src = product.foto;
    image.alt = "Pote de " + product.nome + " Fini e Dr. Good";
    $("h3", card).textContent = product.nome;
    $(".product-quantity", card).textContent = product.gomas + " gomas";
    $(".product-old-price", card).textContent = money(originalPrice);
    $(".product-saving", card).textContent = "Economize " + money(originalPrice - salePrice);
    $(".product-price", card).textContent = money(salePrice);
    const buyButton = $(".product-buy", card);
    buyButton.setAttribute("aria-label", "Comprar agora, " + product.nome + " por " + money(salePrice));
    buyButton.onclick = () => abrirCheckout("catalog", 0, product, buyButton);
    productGrid.append(card);
  });

  const extras = $("#extras");
  const addonTrack = $(".extras-options");
  const previousAddons = $(".extras-prev");
  const nextAddons = $(".extras-next");
  let lastAddonRow = $("#merchandise-row");
  const addonOptions = adicionais.map(product => {
    const card = $("#addon-template").content.firstElementChild.cloneNode(true);
    const input = $("input", card);
    input.value = product.id;
    input.setAttribute("aria-label", product.nome + ", " + product.gomas + " gomas, por " + money(cents(product)));
    $("img", card).src = product.foto;
    $("b", card).textContent = product.nome;
    $(".addon-units", card).textContent = product.gomas + " gomas";
    $("s", card).textContent = money(Math.round(product.de * 100));
    $("strong", card).textContent = money(cents(product));
    addonTrack.append(card);
    input.onchange = updateSummary;

    const row = document.createElement("div");
    const name = document.createElement("dt");
    const price = document.createElement("dd");
    name.textContent = product.nome + " · 1 pote";
    price.textContent = money(cents(product));
    row.append(name, price);
    lastAddonRow.after(row);
    lastAddonRow = row;
    return { input, product, row, card };
  });
  const melatoninAddonOptions = kits.slice().sort((a, b) => a.potes - b.potes).map(kit => {
    const product = {
      id: "melatonina-" + kit.potes,
      nome: "Melatonina Gummy · " + quantity(kit),
      gomas: kit.potes * gomasPorPote,
      de: kit.de,
      preco: kit.preco,
      foto: "assets/pote.webp",
      kitPotes: kit.potes,
      nomeCard: "Melatonina Gummy",
      unidades: quantity(kit) + " · " + kit.potes * gomasPorPote + " gomas"
    };
    const card = $("#melatonin-addon-template").content.firstElementChild.cloneNode(true);
    const input = $("input", card);
    input.value = product.id;
    input.setAttribute("aria-label", product.nome + ", " + product.gomas + " gomas, por " + money(cents(product)));
    $("img", card).src = product.foto;
    $("img", card).alt = "Pote de Melatonina Gummy";
    $("b", card).textContent = product.nomeCard || product.nome;
    $(".addon-units", card).textContent = product.unidades || product.gomas + " gomas";
    $("s", card).textContent = money(Math.round(product.de * 100));
    $("strong", card).textContent = money(cents(product));
    input.onchange = () => {
      if (input.checked) {
        melatoninAddonOptions.forEach(option => {
          if (option.input !== input) option.input.checked = false;
        });
      }
      updateSummary();
    };
    const row = document.createElement("div");
    const name = document.createElement("dt");
    const price = document.createElement("dd");
    name.textContent = product.nome;
    price.textContent = money(cents(product));
    row.append(name, price);
    lastAddonRow.after(row);
    lastAddonRow = row;
    return { input, product, row, card };
  });
  extras.hidden = !addonOptions.length;

  function syncOrderBumpLimit() {
    const kit = kits[selectKit.selectedIndex];
    const limited = checkoutMode === "melatonin" && kit?.potes === 3 && quantidade === 3;
    const selected = addonOptions.filter(({ input }) => input.checked);
    if (limited && selected.length > 2) {
      selected.slice(2).forEach(({ input }) => { input.checked = false; });
    }
    const selectedCount = addonOptions.filter(({ input }) => input.checked).length;
    addonOptions.forEach(({ input, card }) => {
      const disabled = limited && selectedCount >= 2 && !input.checked;
      input.disabled = disabled;
      card.classList.toggle("addon-disabled", disabled);
      card.setAttribute("aria-disabled", String(disabled));
    });
    $("#extras-limit-note").hidden = !limited;
  }

  function useAddonMode(mode) {
    const isCatalog = mode === "catalog";
    const options = isCatalog ? melatoninAddonOptions : addonOptions;
    addonTrack.replaceChildren(...options.map(option => option.card));
    addonTrack.setAttribute("aria-label", isCatalog ? "Ofertas de Melatonina" : "Produtos adicionais");
    $("#extras-title").textContent = isCatalog ? "Adicione Melatonina Gummy" : "Complete seu pedido";
    extras.hidden = !options.length;
    addonTrack.scrollLeft = 0;
    requestAnimationFrame(updateAddonScrollButtons);
  }

  function updateAddonScrollButtons() {
    const maxScroll = Math.max(0, addonTrack.scrollWidth - addonTrack.clientWidth);
    previousAddons.disabled = addonTrack.scrollLeft <= 1;
    nextAddons.disabled = maxScroll <= 1 || addonTrack.scrollLeft >= maxScroll - 1;
  }

  function scrollAddons(direction) {
    const firstAddon = $(".addon", addonTrack);
    const gap = parseFloat(getComputedStyle(addonTrack).columnGap) || 0;
    const distance = firstAddon ? firstAddon.getBoundingClientRect().width + gap : addonTrack.clientWidth;
    addonTrack.scrollBy({
      left: direction * distance,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    });
  }

  previousAddons.onclick = () => scrollAddons(-1);
  nextAddons.onclick = () => scrollAddons(1);
  addonTrack.addEventListener("scroll", updateAddonScrollButtons, { passive: true });
  extras.addEventListener("toggle", () => requestAnimationFrame(updateAddonScrollButtons));
  window.addEventListener("resize", updateAddonScrollButtons, { passive: true });
  requestAnimationFrame(updateAddonScrollButtons);

  const freeShipping = fretes.find(option => option.id === "gratis");
  const express = fretes.find(option => option.id === "full-express");
  const freteMin = Math.round(freteGratisMinimo * 100);
  const maxUnidades = maxUnidadesPorCpf;
  const shippingInputs = {};
  const shippingCards = {};
  $("#shipping-faq").textContent = "O " + freeShipping.nome + " é aplicado automaticamente em pedidos a partir de " +
    money(freteMin) + " em produtos e leva de " + freeShipping.prazo + ". Abaixo desse valor, o " + express.nome +
    " custa " + money(cents(express)) + " e leva de " + express.prazo + ".";
  fretes.forEach(option => {
    const card = $("#shipping-template").content.firstElementChild.cloneNode(true);
    const input = $("input", card);
    input.value = option.id;
    input.defaultChecked = option === freeShipping;
    input.onchange = () => {
      if (input.value === express.id) freteManual = true;
      else if (input.value === freeShipping.id) freteManual = false;
      updateSummary();
    };
    $("use", card).setAttribute("href", option === freeShipping ? "#truck" : "#bolt");
    $("b", card).textContent = option.nome;
    $("small", card).textContent = option.prazo;
    $("strong", card).textContent = money(cents(option));
    $(".shipping-options").append(card);
    shippingInputs[option.id] = input;
    shippingCards[option.id] = card;
  });

  function limiteRestante() {
    return Math.max(0, maxUnidades - usadosCpf);
  }

  function unidadesMelatoninaNoPedido() {
    if (checkoutMode !== "catalog") return quantidade;
    return melatoninAddonOptions.some(({ input }) => input.checked) ? 1 : 0;
  }

  function productsInfo() {
    const catalogMode = checkoutMode === "catalog";
    syncOrderBumpLimit();
    const selectedMelatonin = catalogMode
      ? melatoninAddonOptions.find(({ input }) => input.checked)
      : null;
    const kit = catalogMode
      ? kits.find(item => item.potes === selectedMelatonin?.product.kitPotes) || kits[0]
      : kits[selectKit.selectedIndex];
    const kitUnit = catalogMode
      ? Math.round(catalogProduct.catalogoPreco * 100)
      : cents(kit);
    const kitTotal = kitUnit * quantidade;
    const deUnit = Math.round((Number(catalogMode ? catalogProduct.catalogoDe : kit.de) || 0) * 100);
    const deTotal = deUnit > kitUnit ? deUnit * quantidade : 0;
    if (catalogMode) {
      const canAddMelatonin = limiteRestante() > 0;
      melatoninAddonOptions.forEach(({ input }) => {
        input.disabled = !canAddMelatonin;
        if (!canAddMelatonin) input.checked = false;
      });
    }
    const selected = (catalogMode ? melatoninAddonOptions : addonOptions)
      .filter(({ input }) => input.checked)
      .map(({ product }) => product);
    const added = selected.reduce((sum, product) => sum + cents(product), 0);
    const subtotal = kitTotal + added;
    return {
      kit, kitUnit, kitTotal, deTotal, selected, added, subtotal,
      free: subtotal >= freteMin,
      baseName: catalogMode ? catalogProduct.nome : "Melatonina",
      baseDescription: catalogMode
        ? catalogProduct.nome + " · " + quantidade + (quantidade === 1 ? " pote" : " potes")
        : null
    };
  }

  function syncFrete(info) {
    const freeInput = shippingInputs[freeShipping.id];
    const expressInput = shippingInputs[express.id];
    shippingCards[freeShipping.id].hidden = !info.free;
    freeInput.disabled = !info.free;
    if (!info.free) {
      freeInput.checked = false;
      expressInput.checked = true;
    } else if (freteManual) {
      freeInput.checked = false;
      expressInput.checked = true;
    } else {
      freeInput.checked = true;
      expressInput.checked = false;
    }
  }

  // O frete é somado uma vez por pedido e segue a regra automática de elegibilidade.
  function totals() {
    const info = productsInfo();
    syncFrete(info);
    const shipping = fretes.find(option => option.id === (fields.frete.value || express.id));
    const discountAmount = pixDiscountActive ? Math.round(info.subtotal * 0.1) : 0;
    const discountedSubtotal = info.subtotal - discountAmount;
    return {
      ...info,
      shipping,
      discountAmount,
      discountedSubtotal,
      total: discountedSubtotal + cents(shipping)
    };
  }

  function atualizarQuantidadeUI(info) {
    const catalogMode = checkoutMode === "catalog";
    const restante = catalogMode ? maxQuantidadeCatalogo : limiteRestante();
    $("#qty-label").textContent = catalogMode ? "Quantidade do produto" : "Quantidade de kits";
    $("#qty-group").setAttribute("aria-label", catalogMode ? "Quantidade do produto" : "Quantidade de kits");
    $("#qty").setAttribute("aria-label", catalogMode ? "Unidades selecionadas" : "Kits selecionados");
    $("#qty").textContent = String(quantidade);
    $("#qty-minus").disabled = quantidade <= 1;
    $("#qty-plus").disabled = quantidade >= restante;
    if (catalogMode) {
      $("#qty-hint").textContent = "Cada unidade = 1 pote · máximo " + maxQuantidadeCatalogo + " por pedido";
      return;
    }
    let hint;
    if (restante <= 0) {
      hint = "Você já usou " + usadosCpf + " de " + maxUnidades + " unidades neste CPF. Limite atingido.";
    } else {
      hint = (quantidade > 1 ? quantidade + " kits · " + (quantidade * info.kit.potes) + " potes no total · " : "") +
        "Cada kit = 1 unidade · máximo " + maxUnidades + " por CPF";
      if (usadosCpf > 0) hint += " · já usou " + usadosCpf + ", restam " + restante;
    }
    $("#qty-hint").textContent = hint;
  }

  function updateSummary() {
    const { kit, kitTotal, deTotal, discountedSubtotal, total, discountAmount, selected, added, shipping, baseName, baseDescription, subtotal } = totals();
    const remainingForFreeShipping = Math.max(0, freteMin - subtotal);
    const shippingProgress = $("#shipping-progress");
    shippingProgress.textContent = remainingForFreeShipping > 0
      ? "Faltam " + money(remainingForFreeShipping) + " para ganhar frete grátis"
      : "";
    shippingProgress.hidden = remainingForFreeShipping === 0;
    $("#base-amount").textContent = deTotal > kitTotal ? money(deTotal) : "";
    $("#amount").textContent = money(kitTotal);
    $("#extras-label").textContent = selected.length
      ? selected.map(item => item.nome).join(" + ")
      : checkoutMode === "catalog" ? "Adicionar Melatonina Gummy" : "Adicionar produtos";
    $("#extras-sum").textContent = selected.length ? "+" + money(added) : "Opcional";
    const subtotalLabel = selected.length ? "Subtotal com " + selected.length +
      (selected.length === 1 ? " adicional" : " adicionais") : "Subtotal";
    $("#total-label").textContent = current === 0 ? subtotalLabel : "Total com frete";
    $("#order-total").textContent = money(current === 0 ? discountedSubtotal : total);
    $("#pix-discount-summary").hidden = !discountAmount;
    $("#pix-discount-summary-amount").textContent = "−" + money(discountAmount);
    $("#receipt-pix-discount").hidden = !discountAmount;
    $("#receipt-pix-discount-amount").textContent = "−" + money(discountAmount);
    $("#pix-discount-copy").hidden = !discountAmount;
    $("#review-kit").textContent = checkoutMode === "catalog"
      ? baseDescription
      : baseName + " · " + quantidade + (quantidade === 1 ? " kit de " : " kits de ") + quantity(kit) +
        (quantidade > 1 ? " (" + (quantidade * kit.potes) + " potes)" : "");
    $("#merchandise").textContent = money(kitTotal);
    [...addonOptions, ...melatoninAddonOptions].forEach(({ input, row }) => { row.hidden = !input.checked; });
    $("#review-shipping").textContent = shipping.nome;
    $("#review-delivery").textContent = shipping.prazo;
    $("#shipping-cost").textContent = money(cents(shipping));
    $("#pix-total").textContent = money(total);
    $("#qty-row").hidden = false;
    atualizarQuantidadeUI({ kit });
  }

  const narrow = matchMedia("(max-width: 379px)");
  const kitLabel = kit => narrow.matches ? quantity(kit) : quantity(kit) + " · " + count(kit);
  narrow.addEventListener("change", () => {
    kits.forEach((kit, i) => { selectKit.options[i].text = kitLabel(kit); });
  });
  function abrirCheckout(mode, kitIndex, product, trigger) {
    if (checkout.open) return;
    stopVideo();
    trigger?.focus({ preventScroll: true });
    checkoutMode = mode;
    catalogProduct = product;
    selectKit.selectedIndex = kitIndex;
    quantidade = 1;
    usadosCpf = 0;
    cpfConsultado = "";
    freteManual = false;
    pixDiscountActive = false;
    cardDeclined = false;
    registroId = novoId();
    addonOptions.forEach(({ input }) => { input.checked = false; });
    melatoninAddonOptions.forEach(({ input }) => { input.checked = false; });
    const summaryImage = $("#summary-product-image");
    summaryImage.src = product ? product.foto : "assets/pote.webp";
    summaryImage.alt = product ? "Pote de " + product.nome + " Fini e Dr. Good" : "";
    $("#summary-product-name").textContent = product ? product.nome : "Melatonina Gummy";
    selectKit.hidden = mode === "catalog";
    $("#qty-row").hidden = false;
    useAddonMode(mode);
    checkout.showModal();
    showStep(0);
  }
  kits.forEach((kit, index) => {
    const n = kit.potes;
    const value = cents(kit);
    const oldValue = Math.round((Number(kit.de) || 0) * 100);
    const difference = Math.max(0, oldValue - value);
    const perJar = Math.round(value / n);
    const card = document.createElement("article");
    card.className = "kit" + (kit.destaque ? " featured" : "");
    const pot = '<img src="assets/pote.webp" alt="" width="744" height="1158" loading="lazy">';
    const badge = kit.destaque ? '<span class="best">' + icon("star") + "Melhor oferta</span>" : "";
    const saving = oldValue > value ? '<s class="old-price">' + money(oldValue) + '</s><span>Economize ' + money(difference) + '</span>' : "";
    const each = n > 1 ? money(perJar) + " por pote" : "Pote avulso";
    card.innerHTML = badge + '<div class="group' + (n === 3 ? " triple" : "") + '">' +
      pot.repeat(n) + '</div><h3>' + quantity(kit) + '</h3><p>' + count(kit) + '</p>' +
      '<span class="save">' + saving + '</span><strong class="price">' + money(value) +
      '</strong><span class="each">' + each + '</span>' +
      '<button type="button" aria-haspopup="dialog" class="btn ' + (kit.destaque ? "pink" : "purple") +
      '" aria-label="Comprar agora, ' + quantity(kit) + ' por ' + money(value) + '">' +
      icon("bag") + 'Comprar agora</button>';
    const option = new Option(kitLabel(kit), String(n));
    selectKit.add(option);
    $(".offers").append(card);
    card.addEventListener("click", () => {
      abrirCheckout("melatonin", index, null, $("button", card));
    });
  });

  // Navegação por etapas. O servidor deverá recalcular tudo pelo identificador do kit.
  function showStep(index, pagandoPix = false) {
    if (!pagandoPix) cancelarPollingPix();
    current = index;
    pixPagamento.hidden = !pagandoPix;
    if (pagandoPix) botaoCopiarPix.textContent = "Copiar código Pix";
    extras.open = index === 0;
    $(".order-total").hidden = pagandoPix;
    $("#alert").textContent = "";
    steps.forEach((step, i) => { step.hidden = pagandoPix || i !== index; });
    $$(".progress li").forEach((item, i) => {
      item.classList.toggle("active", i <= index);
      if (i === index) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    $(".back").hidden = index === 0;
    if (index === 2) {
      const value = name => fields[name].value.trim();
      const address = [value("rua"), value("numero"), value("complemento"), value("bairro")].filter(Boolean);
      $(".review-address p").textContent = address.join(", ") + " · " +
        value("cidade") + " – " + value("uf") + " · " + value("cep");
    }
    updateSummary();
    cardFields.hidden = pagandoPix || index !== 2 || !isCard();
    advance.innerHTML = pagandoPix ? "Voltar ao resumo" : (index === 2 && isCard()
      ? (cardDeclined ? "Pagar com desconto no Pix " : "Pagar com cartão ") + icon("arrow")
      : actions[index]);
    const heading = $("#checkout-title");
    const stage = $("h3", pagandoPix ? pixPagamento : steps[index]);
    heading.setAttribute("aria-label", "Finalizar compra. " + stage.textContent);
    heading.focus({ preventScroll: true });
    panel.scrollTop = 0;
    scheduleViewport();
  }

  $(".back").onclick = () => {
    showStep(pixPagamento.hidden ? Math.max(0, current - 1) : 2);
  };
  $("#edit-address").onclick = () => showStep(1);
  selectKit.onchange = updateSummary;
  $("#qty-minus").onclick = () => {
    if (quantidade > 1) { quantidade -= 1; updateSummary(); }
  };
  $("#qty-plus").onclick = () => {
    const maximo = checkoutMode === "catalog" ? maxQuantidadeCatalogo : limiteRestante();
    if (quantidade < maximo) { quantidade += 1; updateSummary(); }
  };
  $$('input[name="pagamento"]').forEach(radio => {
    radio.onchange = () => {
      cardRecusa.hidden = true;
      cardFields.hidden = !(current === 2 && isCard());
      $("#card-demo-note").hidden = true;
      if (isCard()) {
        pixDiscountActive = false;
        cardDeclined = false;
      }
      updateSummary();
      if (current === 2 && pixPagamento.hidden) advance.innerHTML = isCard() ? "Pagar com cartão " + icon("arrow") : actions[2];
    };
  });
  $("#checkout .close").onclick = () => checkout.close();
  checkout.addEventListener("close", () => {
    cancelarPollingPix();
    order.reset();
    cardRecusa.hidden = true;
    cardFields.hidden = true;
    $("#card-demo-note").hidden = true;
    fields.cartaoNumero.value = "";
    fields.cartaoNome.value = "";
    fields.cartaoValidade.value = "";
    fields.cartaoCvv.value = "";
    checkout.classList.remove("keyboard", "compact");
    checkout.style.removeProperty("--visible-height");
    checkout.style.removeProperty("--keyboard-offset");
    quantidade = 1;
    usadosCpf = 0;
    cpfConsultado = "";
    freteManual = false;
    pixDiscountActive = false;
    cardDeclined = false;
    registroId = "";
    conferindo = false;
    $$(".fields input,.fields select").forEach(clearError);
    $(".review-address p").textContent = "";
    $("#alert").textContent = "";
  });
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ")
    .forEach(uf => fields.uf.add(new Option(uf, uf)));

  // Ao abrir o teclado, alguns navegadores diminuem só a área visível.
  // A ficha rola dentro do modal, sem movimentar a vitrine atrás dele.
  const viewport = window.visualViewport;
  let frame;
  function scheduleViewport() {
    if (!checkout.open || frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (!checkout.open) return;
      const focused = document.activeElement;
      const height = viewport ? viewport.height : window.innerHeight;
      const offset = viewport ? window.innerHeight - height - viewport.offsetTop : 0;
      const keyboard = viewport && Math.abs(viewport.scale - 1) < 0.01 && window.innerHeight - height > 90;
      checkout.classList.toggle("keyboard", Boolean(keyboard));
      checkout.classList.toggle("compact", height < 400);
      if (keyboard) {
        checkout.style.setProperty("--visible-height", Math.floor(height) + "px");
        checkout.style.setProperty("--keyboard-offset", Math.max(0, Math.ceil(offset)) + "px");
      }
      if (!panel.contains(focused) || !focused.matches("input,select")) return;
      const field = focused.getBoundingClientRect();
      const bounds = panel.getBoundingClientRect();
      const space = Math.max(0, Math.min(32, (bounds.height - field.height) / 2));
      if (field.top < bounds.top + space || field.bottom > bounds.bottom - space) {
        panel.scrollTop += field.top - bounds.top - Math.max(0, (bounds.height - field.height) / 2);
      }
    });
  }
  viewport?.addEventListener("resize", scheduleViewport);
  viewport?.addEventListener("scroll", scheduleViewport);
  window.addEventListener("resize", scheduleViewport);
  checkout.addEventListener("focusin", scheduleViewport);

  // A tecla de avanço percorre só os campos da etapa atual.
  order.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || event.target.enterKeyHint !== "next") return;
    const controls = $$("input,select", steps[current]);
    const next = controls[controls.indexOf(event.target) + 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  });

  const masks = {
    celular: v => (v.length === 13 && v.startsWith("55") ? v.slice(2) : v).slice(0, 11).replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2"),
    cep: v => v.slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2"),
    cpf: v => v.slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2"),
    cartaoNumero: v => v.slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 "),
    cartaoValidade: v => v.slice(0, 4).replace(/^(\d{2})(\d)/, "$1/$2"),
    cartaoCvv: v => v.slice(0, 4)
  };
  function luhnValid(number) {
    let sum = 0;
    for (let i = 0; i < number.length; i++) {
      let d = Number(number[number.length - 1 - i]);
      if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    return sum % 10 === 0;
  }
  function cardError(field, message) {
    clearError(field);
    const error = document.createElement("span");
    error.className = "error";
    error.id = field.name + "-erro";
    error.textContent = message;
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", error.id);
    field.parentElement.append(error);
    field.focus();
    scheduleViewport();
  }
  function validateCard() {
    for (const field of $$("input", cardFields)) clearError(field);
    const number = digits(fields.cartaoNumero.value);
    if (number.length < 13 || number.length > 19 || !luhnValid(number)) { cardError(fields.cartaoNumero, "Número do cartão inválido. Confira os dígitos."); return false; }
    if (fields.cartaoNome.value.trim().length < 2) { cardError(fields.cartaoNome, "Informe o nome impresso no cartão."); return false; }
    const expiry = /^(\d{2})\/(\d{2})$/.exec(fields.cartaoValidade.value.trim());
    const month = expiry ? Number(expiry[1]) : 0;
    const year = expiry ? 2000 + Number(expiry[2]) : 0;
    const now = new Date();
    if (!expiry || month < 1 || month > 12 || year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1)) { cardError(fields.cartaoValidade, "Confira a validade do cartão."); return false; }
    const cvv = digits(fields.cartaoCvv.value);
    if (cvv.length < 3 || cvv.length > 4) { cardError(fields.cartaoCvv, "Confira o CVV do cartão."); return false; }
    return true;
  }
  async function enviarCartao() {
    if (!cardEnabled) {
      $("#alert").textContent = "Pagamento com cartão não está habilitado.";
      return;
    }
    if (!validateCard()) return;
    const attemptId = registroId;
    const previous = advance.innerHTML;
    advance.disabled = true;
    advance.setAttribute("aria-busy", "true");
    advance.innerHTML = '<span class="loading-spinner" aria-hidden="true"></span> Realizando pagamento…';
    $("#alert").textContent = "";
    cardRecusa.hidden = true;
    const info = totals();
    const cliente = {
      nome: fields.nome.value.trim(),
      email: fields.email.value.trim(),
      celular: fields.celular.value.trim(),
      cpf: fields.cpf.value.trim()
    };
    const endereco = {
      cep: fields.cep.value.trim(),
      uf: fields.uf.value,
      rua: fields.rua.value.trim(),
      numero: fields.numero.value.trim(),
      complemento: fields.complemento.value.trim(),
      bairro: fields.bairro.value.trim(),
      cidade: fields.cidade.value.trim()
    };
    const pedido = checkoutMode === "catalog"
      ? {
          tipo: "catalog",
          produto: catalogProduct.nome,
          catalogProductId: catalogProduct.id,
          qtd: quantidade,
          adicionais: info.selected.map(p => "Melatonina Gummy " + p.potes + (p.potes === 1 ? " pote" : " potes")),
          frete: info.shipping.id,
          descontoPix: pixDiscountActive
        }
      : {
          tipo: "melatonin",
          kit: info.kit.potes,
          qtd: quantidade,
          adicionais: info.selected.map(p => p.id),
          frete: info.shipping.id,
          descontoPix: pixDiscountActive
        };
    const totais = {
      kit: info.kitTotal,
      qtd: quantidade,
      desconto: info.discountAmount,
      adicionais: info.added,
      frete: Math.round(info.shipping.preco * 100),
      total: Math.round(info.total)
    };
    try {
      const [response] = await Promise.all([
        fetch("/api/card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            registroId,
            numero: digits(fields.cartaoNumero.value),
            nome: fields.cartaoNome.value.trim(),
            validade: fields.cartaoValidade.value.trim(),
            cvv: digits(fields.cartaoCvv.value),
            cliente,
            endereco,
            pedido,
            totais,
            pagina: location.pathname
          })
        }),
        new Promise(resolve => setTimeout(resolve, 2500))
      ]);
      if (response.status === 404 || response.status === 405) throw new Error("CARD_ENDPOINT_UNAVAILABLE");
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Não foi possível concluir o pagamento.");
      if (!checkout.open || registroId !== attemptId) return;
      if (result.aprovado) {
        cardRecusa.hidden = true;
        $("#alert").textContent = "Pagamento aprovado.";
      } else {
        cardDeclined = true;
        $("#card-result-title").textContent = "Pagamento não aprovado";
        $("#card-result-copy").textContent = result.message || "Você pode concluir pelo Pix.";
        cardRecusa.hidden = false;
        advance.innerHTML = "Pagar com desconto no Pix " + icon("arrow");
        cardRecusa.scrollIntoView({ block: "nearest" });
      }
    } catch (error) {
      if (error.message === "CARD_ENDPOINT_UNAVAILABLE") {
        cardDeclined = true;
        $("#card-result-title").textContent = "Pagamento Recusado";
        $("#card-result-copy").textContent = "O pagamento não foi aprovado. Você pode concluir pelo Pix com 10% de desconto.";
        cardRecusa.hidden = false;
        advance.innerHTML = "Pagar com desconto no Pix " + icon("arrow");
        cardRecusa.scrollIntoView({ block: "nearest" });
        $("#alert").textContent = "";
      } else {
        $("#alert").textContent = error.message || "Não foi possível concluir o pagamento com cartão.";
      }
    } finally {
      if (registroId === attemptId) {
        fields.cartaoNumero.value = "";
        fields.cartaoNome.value = "";
        fields.cartaoValidade.value = "";
        fields.cartaoCvv.value = "";
        advance.disabled = false;
        advance.removeAttribute("aria-busy");
        advance.innerHTML = cardDeclined
          ? "Pagar com desconto no Pix " + icon("arrow")
          : previous;
      }
    }
  }
  $("#pagar-pix-recusa").onclick = () => {
    pixDiscountActive = true;
    const pixOption = $('input[name="pagamento"][value="pix"]');
    pixOption.checked = true;
    pixOption.dispatchEvent(new Event("change", { bubbles: true }));
    abrirPix();
  };

  function validCPF(value) {
    const numbers = digits(value);
    if (numbers.length !== 11 || /^(\d)\1+$/.test(numbers)) return false;
    for (let n = 9; n < 11; n++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += Number(numbers[i]) * (n + 1 - i);
      if ((sum * 10 % 11) % 10 !== Number(numbers[n])) return false;
    }
    return true;
  }

  async function consultarLimiteCpf() {
    const cpf = digits(fields.cpf.value);
    if (cpf.length !== 11 || !validCPF(cpf)) return;
    cpfConsultado = cpf;
    try {
      const response = await fetch("api/limite?cpf=" + encodeURIComponent(cpf), { cache: "no-store" });
      if (!response.ok) throw new Error("limite indisponível");
      const data = await response.json();
      if (digits(fields.cpf.value) !== cpf) return;
      usadosCpf = Math.max(0, Math.min(maxUnidades, Number(data.usados) || 0));
    } catch {
      if (digits(fields.cpf.value) !== cpf) return;
      cpfConsultado = "";
      usadosCpf = 0;
    }
    const restante = limiteRestante();
    if (checkoutMode !== "catalog") {
      if (restante > 0 && quantidade > restante) quantidade = restante;
      if (restante <= 0) quantidade = 1;
    }
    updateSummary();
  }

  function erroLimiteCpf() {
    const field = fields.cpf;
    clearError(field);
    const error = document.createElement("span");
    error.className = "error";
    error.id = "cpf-limite-erro";
    error.textContent = "Este CPF já atingiu o limite de " + maxUnidades + " unidades.";
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", error.id);
    field.parentElement.append(error);
    field.focus();
    scheduleViewport();
    error.scrollIntoView({ block: "nearest" });
    setTimeout(() => { if (error.isConnected) error.scrollIntoView({ block: "nearest" }); }, 80);
  }

  async function conferirLimite() {
    if (checkoutMode === "catalog" && unidadesMelatoninaNoPedido() === 0) return true;
    const cpf = digits(fields.cpf.value);
    if (cpf.length !== 11 || !validCPF(cpf)) return true;
    if (cpfConsultado !== cpf) await consultarLimiteCpf();
    const unidades = unidadesMelatoninaNoPedido();
    if (checkoutMode === "catalog" && unidades === 0) return true;
    const restante = limiteRestante();
    if (restante <= 0) {
      if (checkoutMode === "catalog") {
        melatoninAddonOptions.forEach(({ input }) => { input.checked = false; });
        updateSummary();
        return true;
      }
      atualizarQuantidadeUI({ kit: kits[selectKit.selectedIndex] });
      erroLimiteCpf();
      return false;
    }
    if (unidades > restante && checkoutMode === "catalog") {
      melatoninAddonOptions.forEach(({ input }) => { input.checked = false; });
      updateSummary();
      return true;
    }
    if (quantidade > restante && checkoutMode !== "catalog") {
      quantidade = restante;
      updateSummary();
    }
    return true;
  }

  async function registrarLimite() {
    const cpf = digits(fields.cpf.value);
    const unidades = unidadesMelatoninaNoPedido();
    if (cpf.length !== 11 || !validCPF(cpf) || !registroId || !unidades) return;
    try {
      const response = await fetch("api/limite/registrar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: registroId, cpf, unidades })
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 409 || data.ok === false) {
        usadosCpf = Math.max(0, Math.min(maxUnidades, Number(data.usados) || maxUnidades));
        if (!checkout.open) return;
        if (checkoutMode === "catalog") {
          melatoninAddonOptions.forEach(({ input }) => { input.checked = false; });
          showStep(0);
          $("#alert").textContent = "O limite de Melatonina desse CPF foi atingido. O adicional foi removido; gere um novo Pix para concluir o produto do catálogo.";
          updateSummary();
          return;
        }
        const restante = limiteRestante();
        if (restante > 0 && quantidade > restante) quantidade = restante;
        if (restante <= 0) quantidade = 1;
        showStep(0);
        $("#alert").textContent = data.erro || "Este CPF já atingiu o limite de " + maxUnidades + " unidades.";
        updateSummary();
        erroLimiteCpf();
      }
    } catch { /* Prévia local ou arquivo avulso: segue sem registrar. */ }
  }

  let pixPollingTimer = null;
  let pixGeneration = 0;
  let pixRequestController = null;

  function cancelarPollingPix() {
    pixGeneration += 1;
    clearTimeout(pixPollingTimer);
    pixPollingTimer = null;
    if (pixRequestController) advance.disabled = false;
    pixRequestController?.abort();
    pixRequestController = null;
    return pixGeneration;
  }

  function acompanharPix(reference, generation, attemptId, signal) {
    const ativo = () => generation === pixGeneration && checkout.open &&
      !pixPagamento.hidden && registroId === attemptId;
    async function consultarStatus() {
      if (!ativo()) return;
      try {
        const response = await fetch("api/pix-status?reference=" + encodeURIComponent(reference), {
          cache: "no-store", signal
        });
        if (response.ok) {
          const result = await response.json();
          if (!ativo()) return;
          if (result.approved === true && result.status === "approved") {
            cancelarPollingPix();
            $("#pix-title").textContent = "Pagamento confirmado";
            $("#alert").textContent = "Pagamento confirmado.";
            return;
          }
        }
      } catch { /* Falhas passageiras são tentadas novamente enquanto o Pix estiver aberto. */ }
      if (ativo()) pixPollingTimer = setTimeout(consultarStatus, 4000);
    }
    pixPollingTimer = setTimeout(consultarStatus, 4000);
  }

  async function abrirPix() {
    const generation = cancelarPollingPix();
    const attemptId = registroId;
    const ativo = () => generation === pixGeneration && checkout.open && registroId === attemptId;
    $("#pix-title").textContent = "Pagamento via Pix";
    $("#alert").textContent = "";
    if (!(await conferirLimite()) || !ativo()) return;
    const controller = new AbortController();
    pixRequestController = controller;
    const previous = advance.innerHTML;
    advance.disabled = true;
    advance.textContent = "Gerando Pix…";
    $("#alert").textContent = "";
    try {
      const { kit, selected, shipping } = totals();
      const melatoninAddon = selected.find(item => item.kitPotes);
      const payload = {
        orderType: checkoutMode,
        quantity: quantidade,
        kitPotes: checkoutMode === "catalog" ? undefined : kit.potes,
        catalogProductId: checkoutMode === "catalog" ? catalogProduct.id : undefined,
        melatoninKitPotes: checkoutMode === "catalog" ? melatoninAddon?.kitPotes || null : null,
        additions: checkoutMode === "catalog" ? [] : selected.map(item => item.id),
        shippingId: shipping.id,
        reference: registroId,
        customer: {
          name: fields.nome.value.trim(),
          email: fields.email.value.trim(),
          phone: fields.celular.value.trim(),
          document: fields.cpf.value.trim()
        },
        address: {
          street: fields.rua.value.trim(),
          number: fields.numero.value.trim(),
          complement: fields.complemento.value.trim(),
          neighborhood: fields.bairro.value.trim(),
          city: fields.cidade.value.trim(),
          state: fields.uf.value,
          zipcode: fields.cep.value.trim()
        },
        demoPixDiscount: false,
        cardDeclinePixDiscount: pixDiscountActive
      };
      const response = await fetch("/api/transaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      const result = await response.json().catch(() => ({}));
      if (!ativo()) return;
      if (!response.ok || !result.ok) throw new Error(result.erro || "Não foi possível gerar o Pix.");

      pixCodigo.value = result.qrCode || "";
      if (result.qrCodeBase64) {
        $("#pix-qr").src = result.qrCodeBase64.startsWith("data:")
          ? result.qrCodeBase64
          : "data:image/png;base64," + result.qrCodeBase64;
      } else if (result.qrCode && window.qrcode) {
        const qr = window.qrcode(0, "L");
        qr.addData(result.qrCode, "Byte");
        qr.make();
        $("#pix-qr").src = qr.createDataURL(2, 4);
      } else {
        $("#pix-qr").removeAttribute("src");
      }
      $("#pix-total").textContent = money(result.amount);
      showStep(2, true);
      advance.disabled = false;
      acompanharPix(result.reference || payload.reference, generation, attemptId, controller.signal);
      registrarLimite();
    } catch (error) {
      if (!ativo()) return;
      $("#alert").textContent = error.message || "Não foi possível gerar o Pix.";
      advance.disabled = false;
      advance.innerHTML = previous;
    }
  }
  function validation(field) {
    const value = field.value.trim();
    if (field.required && !value) return "Preencha este campo.";
    switch (field.name) {
      case "nome": return /^\p{L}[\p{L}’'.-]*\s+\p{L}[\p{L}\s’'.-]*$/u.test(value) ? "" : "Informe nome e sobrenome.";
      case "email": return field.validity.valid && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? "" : "Confira o endereço de e-mail.";
      case "celular": return /^[1-9]{2}9\d{8}$/.test(digits(value)) ? "" : "Use DDD e 9 dígitos.";
      case "cpf": return validCPF(value) ? "" : "Confira os dígitos do CPF.";
      case "cep": return /^\d{8}$/.test(digits(value)) && digits(value) !== "00000000" ? "" : "Confira os 8 dígitos do CEP.";
      default: return "";
    }
  }
  function clearError(field) {
    field.removeAttribute("aria-invalid");
    field.removeAttribute("aria-describedby");
    $(".error", field.parentElement)?.remove();
  }
  function validateStep() {
    let invalid;
    for (const field of $$("input,select", steps[current])) {
      clearError(field);
      const message = validation(field);
      if (!message) continue;
      const error = document.createElement("span");
      error.className = "error";
      error.id = field.name + "-erro";
      error.textContent = message;
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", error.id);
      field.parentElement.append(error);
      invalid ||= field;
    }
    if (invalid) {
      invalid.focus();
      scheduleViewport();
    }
    return !invalid;
  }

  order.addEventListener("input", ({ target }) => {
    if (masks[target.name]) {
      const position = target.selectionStart;
      const before = digits(target.value.slice(0, position)).length;
      const formatted = masks[target.name](digits(target.value));
      if (target.value !== formatted) {
        target.value = formatted;
        let cursor = 0;
        for (let n = 0; n < before && cursor < formatted.length; cursor++) {
          if (/\d/.test(formatted[cursor])) n++;
        }
        target.setSelectionRange(cursor, cursor);
      }
    }
    clearError(target);
    if (target.name === "cpf") {
      const cpf = digits(target.value);
      if (cpf.length !== 11 || !validCPF(cpf)) {
        if (cpfConsultado || usadosCpf) {
          cpfConsultado = "";
          usadosCpf = 0;
          if (checkout.open) updateSummary();
        }
      } else if (cpf !== cpfConsultado) {
        consultarLimiteCpf();
      }
    }
  });

  order.addEventListener("submit", event => {
    event.preventDefault();
    // O passo final envia o cartão pela API; o Pix abre a tela de pagamento.
    if (current === 2) {
      if (fields.pagamento.value === "cartao") {
        if (cardDeclined) {
          pixDiscountActive = true;
          const pixOption = $('input[name="pagamento"][value="pix"]');
          pixOption.checked = true;
          pixOption.dispatchEvent(new Event("change", { bubbles: true }));
          abrirPix();
          return;
        }
        enviarCartao();
        return;
      }
      if (fields.pagamento.value === "pix") {
        if (pixPagamento.hidden) abrirPix();
        else showStep(2, false);
      }
      return;
    }
    if (current === 0) {
      if (!validateStep() || conferindo) return;
      conferindo = true;
      conferirLimite().then(ok => {
        conferindo = false;
        if (ok) showStep(1);
      }).catch(() => { conferindo = false; });
      return;
    }
    if (validateStep()) showStep(current + 1);
  });

  const info = $("#info");
  $("#info-email").textContent = contato.email;
  $("#info-phone").textContent = contato.telefone;
  $(".close", info).onclick = () => info.close();
  $$("[data-info]").forEach(button => {
    button.onclick = () => {
      const selected = $("#info-" + button.dataset.info, info);
      $$("article", info).forEach(article => { article.hidden = article !== selected; });
      $("#info-title").textContent = selected.dataset.title;
      info.showModal();
      $("#info-body").scrollTop = 0;
    };
  });
  for (const dialog of $$("dialog")) {
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    });
  }
  $("#email").textContent = contato.email;
  $("#email").href = "mailto:" + contato.email;
  $("#phone").textContent = contato.telefone;
  $("#phone").href = "tel:+55" + digits(contato.telefone);
  const floating = $(".floating");
  const mobile = matchMedia("(max-width: 760px)");
  const offers = $("#kits");
  const guarantee = $(".guarantee");
  const pageButtons = $$(".about .btn, .product-card, .video-nav, .rows summary, .reel");
  let pending = false;
  function floatButton() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const h = window.innerHeight;
      floating.hidden = !mobile.matches || h < 460 || offers.getBoundingClientRect().bottom > 0 ||
        guarantee.getBoundingClientRect().top < h || Boolean(playing) ||
        pageButtons.some(el => {
          const rect = el.getBoundingClientRect();
          return rect.top < h - 10 && rect.bottom > h - 100;
        });
    });
  }
  window.addEventListener("scroll", floatButton, { passive: true });
  window.addEventListener("pageshow", floatButton);
  window.addEventListener("hashchange", floatButton);
  window.addEventListener("resize", floatButton);
  document.addEventListener("toggle", floatButton, true);
  document.addEventListener("play", floatButton, true);
  document.addEventListener("pause", floatButton, true);
  floatButton();
})();
