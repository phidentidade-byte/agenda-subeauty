// Camada de dados: Supabase quando configurado; senão, modo demonstração local.
(function () {
  const C = window.CAMPANHA;
  const real = !!(C.supabaseUrl && C.supabaseKey && window.supabase);
  const sb = real ? window.supabase.createClient(C.supabaseUrl, C.supabaseKey) : null;

  function erro(e) {
    const msg = (e && (e.message || e.error_description)) || String(e);
    const cod = (msg.match(/[A-Z_]{4,}/) || [msg])[0];
    const err = new Error(cod); err.codigo = cod; err.original = msg; return err;
  }

  // ---------- modo demonstração ----------
  const KEY = "gildo_demo_v1";
  const demo = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { r: [] }; } catch { return { r: [] }; } };
  const salvar = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
  const DEMO_CFG = { pessoas: 137, limite: 500, data_inicio: "2027-01-03", data_fim: "2027-02-27", minutos_para_pagar: 20 };
  const DEMO_BLOQ = [
    { dia: "2027-01-01", motivo: "Feriado de Ano Novo" },
    ...["2027-01-16", "2027-01-18", "2027-01-19", "2027-01-20", "2027-01-21"].map(dia => ({ dia, motivo: "Gildo em especialização em visagismo" }))
  ];
  function demoOcupados() {
    // alguns horários ocupados "de exemplo", estáveis
    const out = [];
    const d0 = new Date("2027-01-02T12:00:00Z");
    for (let i = 0; i < 57; i++) {
      const d = new Date(d0.getTime() + i * 864e5);
      const ymd = d.toISOString().slice(0, 10);
      C.horas.forEach((h, k) => { if ((i * 7 + k * 3) % 5 < (i < 14 ? 3 : 1)) out.push(`${ymd}T${String(h).padStart(2, "0")}:00:00-03:00`); });
    }
    return out.concat(demo().r.filter(x => x.status !== "expirado").map(x => x.inicio));
  }
  const tel = (s) => { const d = String(s || "").replace(/\D/g, ""); return d.length === 10 || d.length === 11 ? "55" + d : d; };

  const api = {
    real,
    sb,
    async status() {
      if (!real) return { ...DEMO_CFG, pessoas: DEMO_CFG.pessoas + new Set(demo().r.filter(x => x.status !== "aguardando_pix" && x.status !== "expirado").map(x => x.whatsapp)).size };
      const { data, error } = await sb.rpc("gildo_status"); if (error) throw erro(error); return data;
    },
    async bloqueios() {
      if (!real) return DEMO_BLOQ;
      const { data, error } = await sb.from("gildo_bloqueios").select("dia,motivo"); if (error) throw erro(error); return data;
    },
    async ocupados(de, ate) {
      if (!real) return demoOcupados();
      const { data, error } = await sb.rpc("gildo_ocupados", { p_de: de, p_ate: ate }); if (error) throw erro(error);
      return (data || []).map(x => typeof x === "string" ? x : Object.values(x)[0]);
    },
    async usados(whatsapp) {
      if (!real) return [...new Set(demo().r.filter(x => x.whatsapp === tel(whatsapp) && x.status !== "aguardando_pix" && x.status !== "expirado").map(x => x.servico))];
      const { data, error } = await sb.rpc("gildo_servicos_usados", { p_whatsapp: whatsapp }); if (error) throw erro(error); return data || [];
    },
    async reservar(p) {
      if (!real) {
        const d = demo();
        const t = new Date(p.inicio).getTime();
        if (demoOcupados().some(x => new Date(x).getTime() === t)) throw erro("HORARIO_OCUPADO");
        if (d.r.some(x => x.whatsapp === tel(p.whatsapp) && x.servico === p.servico && x.status !== "expirado" && x.status !== "aguardando_pix")) throw erro("SERVICO_JA_USADO");
        d.r.forEach(x => { if (x.whatsapp === tel(p.whatsapp) && x.status === "aguardando_pix") x.status = "expirado"; });
        const r = { id: "demo-" + Date.now(), token: "t" + Math.random().toString(36).slice(2), expira_em: new Date(Date.now() + 20 * 6e4).toISOString(), ...p, whatsapp: tel(p.whatsapp), status: "aguardando_pix" };
        d.r.push(r); salvar(d); return { id: r.id, token: r.token, expira_em: r.expira_em };
      }
      const { data, error } = await sb.rpc("gildo_reservar", {
        p_nome: p.nome, p_whatsapp: p.whatsapp, p_instagram: p.instagram || "", p_servico: p.servico,
        p_extras: p.extras || [], p_inicio: p.inicio, p_aceite: !!p.aceite
      });
      if (error) throw erro(error); return data;
    },
    async enviarComprovante(id, token, file) {
      const ext = ((file.name || "").split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
      const path = `${id}/${token}-${Date.now()}.${ext}`;
      if (!real) {
        const d = demo(); const r = d.r.find(x => x.id === id); if (!r) throw erro("NAO_ENCONTRADO");
        r.status = "comprovante_enviado"; salvar(d); return { status: r.status };
      }
      const up = await sb.storage.from(C.bucket).upload(path, file, { upsert: false, contentType: file.type || undefined });
      if (up.error) throw erro(up.error);
      const { data, error } = await sb.rpc("gildo_anexar_comprovante", { p_id: id, p_token: token, p_path: path });
      if (error) throw erro(error); return data;
    }
  };
  window.API = api;
})();
