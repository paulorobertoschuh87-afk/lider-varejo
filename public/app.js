// Líder Varejo — front-end (HTML/CSS/JS puro)
const app = document.getElementById('app');
const menu = document.getElementById('menu');
let BOOT = null;
let view = 'inicio';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (cents) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const waLink = (phone, text) => `https://wa.me/${String(phone).replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`;
const fmtPhone = (p) => { const d = String(p || ''); return d.length >= 12 ? `(${d.slice(2, 4)}) ${d.slice(5, 9)}-${d.slice(9)}` : d; };
const fmtDate = (isoStr) => isoStr ? new Date(isoStr).toLocaleDateString('pt-BR') : '—';

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Algo deu errado. Tente de novo.');
  return data;
}
async function reloadBoot() { BOOT = await api('/api/bootstrap'); renderMenu(); }
function go(v) { view = v; renderMenu(); render(); window.scrollTo(0, 0); }

function renderMenu() {
  const me = BOOT.me;
  const items = [
    ['inicio', 'Início'], ['funcionarios', 'Buscar funcionários'], ['vagas', 'Vagas'],
    ['planos', 'Planos'],
  ];
  if (!me.kind) items.push(['mercado', 'Sou mercado'], ['trabalhador', 'Sou trabalhador'], ['entrar', 'Entrar']);
  if (me.kind === 'market') items.push(['publicar', 'Publicar vaga'], ['conta', 'Minha conta']);
  if (me.kind === 'worker') items.push(['conta', 'Minha conta']);
  if (me.admin) items.push(['admin', 'Painel do administrador']);
  else items.push(['admin', 'Administrador']);
  if (me.kind) items.push(['sair', 'Sair']);
  menu.innerHTML = items.map(([v, label]) =>
    `<button data-view="${v}" class="${view === v ? 'ativo' : ''}">${label}</button>`).join('');
  menu.querySelectorAll('button').forEach((b) => b.onclick = async () => {
    if (b.dataset.view === 'sair') { await api('/api/logout', { method: 'POST' }); await reloadBoot(); go('inicio'); return; }
    go(b.dataset.view);
  });
  document.getElementById('rodapeContato').innerHTML =
    `Dúvidas? <a style="color:#9ede00" href="${waLink(BOOT.adminWhatsapp, 'Olá! Preciso de ajuda com o Líder Varejo.')}" target="_blank" rel="noopener">Chamar no WhatsApp</a>`;
}
document.getElementById('logoLink').onclick = (e) => { e.preventDefault(); go('inicio'); };

function trialBanner() {
  const m = BOOT.me.market;
  if (!m) return '';
  const a = m.access;
  if (a.trial) return `<div class="banner-teste">Você está no teste grátis — faltam ${a.trialDaysLeft} dia${a.trialDaysLeft > 1 ? 's' : ''} (até ${fmtDate(a.trialEnd)})</div>`;
  if (a.planExpires) return `<div class="aviso centro"><strong>Plano ativo</strong> até ${fmtDate(a.planExpires)}. Acesso completo liberado.</div>`;
  return `<div class="aviso centro">Seu acesso está limitado (telefone dos trabalhadores oculto). <button class="botao pequeno" onclick="go('planos')">Ver planos e assinar</button></div>`;
}
function sectorOptions(selected) {
  return '<option value="">Selecione o setor</option>' + Object.keys(BOOT.sectors)
    .map((s) => `<option ${s === selected ? 'selected' : ''}>${esc(s)}</option>`).join('');
}
function roleOptions(sector, selected) {
  const roles = BOOT.sectors[sector] || [];
  return '<option value="">Selecione a função</option>' + roles
    .map((r) => `<option ${r === selected ? 'selected' : ''}>${esc(r)}</option>`).join('');
}
function wireSectorRole(sectorId, roleId) {
  const s = document.getElementById(sectorId), r = document.getElementById(roleId);
  if (s && r) s.onchange = () => { r.innerHTML = roleOptions(s.value); };
}
function formData(form) {
  const out = {};
  new FormData(form).forEach((v, k) => { out[k] = v; });
  form.querySelectorAll('input[type=checkbox]').forEach((c) => { out[c.name] = c.checked; });
  return out;
}
function showError(el, err) { el.innerHTML = `<div class="aviso erro">${esc(err.message)}</div>`; }

// ---------------- telas ----------------
function viewInicio() {
  const c = BOOT.counts;
  app.innerHTML = `
  ${trialBanner()}
  <section class="hero">
    <span class="selo">7 dias grátis para mercados testarem</span>
    <h1>Funcionários para o seu supermercado, por setor, função e experiência</h1>
    <p>Supermercados se cadastram, testam grátis por uma semana e encontram quem procura trabalho no varejo.
    Trabalhadores se cadastram grátis e são encontrados pelos mercados da região.</p>
    <p class="mutado" style="color:#cfe0ff">${c.markets} mercado(s) · ${c.workers} trabalhador(es) · ${c.vacancies} vaga(s) aberta(s)</p>
  </section>
  <div class="grade">
    <div class="cartao"><h2>Sou mercado 🛒</h2>
      <p>Cadastre seu supermercado, ganhe <strong>7 dias grátis</strong> com acesso completo e busque funcionários
      filtrando por setor, função, experiência, cidade e turno. Depois, plano mensal de apenas ${brl(BOOT.plans[0].priceCents)}.</p>
      <button class="botao" onclick="go('mercado')">Cadastrar meu mercado</button></div>
    <div class="cartao"><h2>Sou trabalhador 👷</h2>
      <p>Cadastro <strong>grátis</strong>: informe seu setor, sua função e se você tem experiência.
      Os mercados encontram seu perfil e chamam você no WhatsApp.</p>
      <button class="botao" onclick="go('trabalhador')">Quero me cadastrar</button></div>
    <div class="cartao"><h2>Ver vagas abertas 📋</h2>
      <p>Confira as vagas publicadas pelos mercados e demonstre interesse com um toque.</p>
      <button class="botao secundario" onclick="go('vagas')">Ver vagas</button></div>
  </div>`;
}

function viewMercado() {
  app.innerHTML = `
  <div class="cartao"><h2>Cadastro do mercado</h2>
  <p><span class="selo">7 dias grátis para testar</span></p>
  <p class="mutado">Ao se cadastrar, seu mercado ganha automaticamente uma semana de acesso completo,
  com o WhatsApp dos trabalhadores liberado. Sem compromisso: depois você decide se assina.</p>
  <div id="msg"></div>
  <form id="formMercado">
    <label>Nome do mercado *</label><input name="name" required>
    <div class="linha"><div><label>Cidade *</label><input name="city" required></div>
    <div><label>UF</label><input name="uf" maxlength="2" placeholder="RS"></div></div>
    <div class="linha"><div><label>Responsável</label><input name="responsible"></div>
    <div><label>CNPJ (opcional)</label><input name="cnpj" inputmode="numeric"></div></div>
    <div class="linha"><div><label>WhatsApp (com DDD) *</label><input name="whatsapp" required inputmode="tel" placeholder="51 99999-9999"></div>
    <div><label>E-mail</label><input name="email" type="email"></div></div>
    <label>Crie uma senha *</label><input name="password" type="password" required minlength="4">
    <p style="margin-top:20px"><button class="botao" type="submit">Cadastrar e começar o teste grátis</button></p>
  </form></div>`;
  document.getElementById('formMercado').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/register/market', { method: 'POST', body: formData(e.target) });
      await reloadBoot();
      app.innerHTML = `<div class="cartao centro"><h2>🎉 Cadastro feito, ${esc(r.market.name)}!</h2>
        <p>Seu <strong>teste grátis de 7 dias</strong> está liberado até <strong>${fmtDate(r.market.access.trialEnd)}</strong>,
        com acesso completo aos trabalhadores.</p>
        <p><button class="botao" onclick="go('funcionarios')">Buscar funcionários agora</button></p></div>`;
    } catch (err) { showError(document.getElementById('msg'), err); }
  };
}

function viewTrabalhador() {
  app.innerHTML = `
  <div class="cartao"><h2>Cadastro do trabalhador — grátis</h2>
  <p class="mutado">Informe seu setor e sua função. Os mercados com acesso ativo veem seu WhatsApp e chamam você.</p>
  <div id="msg"></div>
  <form id="formTrabalhador">
    <label>Seu nome *</label><input name="name" required>
    <div class="linha"><div><label>Cidade *</label><input name="city" required></div>
    <div><label>UF</label><input name="uf" maxlength="2" placeholder="RS"></div></div>
    <div class="linha"><div><label>WhatsApp (com DDD) *</label><input name="whatsapp" required inputmode="tel" placeholder="51 99999-9999"></div>
    <div><label>E-mail</label><input name="email" type="email"></div></div>
    <div class="linha"><div><label>Setor *</label><select name="sector" id="setor" required>${sectorOptions()}</select></div>
    <div><label>Função *</label><select name="role" id="funcao" required>${roleOptions('')}</select></div></div>
    <label><input type="checkbox" name="hasExperience" style="width:auto"> Tenho experiência nesta função</label>
    <div class="linha"><div><label>Tempo de experiência</label>
      <select name="experienceTime"><option value="">—</option><option>Menos de 6 meses</option><option>6 meses a 1 ano</option>
      <option>1 a 3 anos</option><option>Mais de 3 anos</option></select></div>
    <div><label>Turno disponível</label>
      <select name="shift"><option value="">Qualquer turno</option><option>Manhã</option><option>Tarde</option>
      <option>Noite</option><option>Integral</option><option>Escala / fins de semana</option></select></div></div>
    <label>Sobre você (opcional)</label><textarea name="about" rows="3" placeholder="Conte um pouco da sua experiência..."></textarea>
    <label>Crie uma senha *</label><input name="password" type="password" required minlength="4">
    <p style="margin-top:20px"><button class="botao" type="submit">Cadastrar grátis</button></p>
  </form></div>`;
  wireSectorRole('setor', 'funcao');
  document.getElementById('formTrabalhador').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/register/worker', { method: 'POST', body: formData(e.target) });
      await reloadBoot();
      app.innerHTML = `<div class="cartao centro"><h2>🎉 Cadastro feito!</h2>
        <p>Seu perfil já está visível para os mercados. Boa sorte!</p>
        <p><button class="botao" onclick="go('vagas')">Ver vagas abertas</button></p></div>`;
    } catch (err) { showError(document.getElementById('msg'), err); }
  };
}

function viewEntrar() {
  app.innerHTML = `<div class="cartao"><h2>Entrar</h2><div id="msg"></div>
  <form id="formEntrar">
    <label>WhatsApp (com DDD)</label><input name="whatsapp" required inputmode="tel">
    <label>Senha</label><input name="password" type="password" required>
    <p style="margin-top:20px"><button class="botao" type="submit">Entrar</button></p>
  </form>
  <p class="mutado">Ainda não tem cadastro? <a href="#" onclick="go('mercado');return false">Sou mercado</a> ·
  <a href="#" onclick="go('trabalhador');return false">Sou trabalhador</a></p></div>`;
  document.getElementById('formEntrar').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/login', { method: 'POST', body: formData(e.target) });
      await reloadBoot();
      go(r.kind === 'market' ? 'funcionarios' : 'vagas');
    } catch (err) { showError(document.getElementById('msg'), err); }
  };
}

async function viewFuncionarios() {
  app.innerHTML = `${trialBanner()}<h2>Buscar funcionários</h2>
  <div class="filtros">
    <input id="fBusca" placeholder="Buscar por nome, função...">
    <select id="fSetor"><option value="">Todos os setores</option>${Object.keys(BOOT.sectors).map((s) => `<option>${esc(s)}</option>`).join('')}</select>
    <select id="fFuncao"><option value="">Todas as funções</option></select>
    <select id="fExp"><option value="">Com ou sem experiência</option><option value="com">Com experiência</option><option value="sem">Sem experiência</option></select>
    <input id="fCidade" placeholder="Cidade">
    <select id="fTurno"><option value="">Qualquer turno</option><option>Manhã</option><option>Tarde</option><option>Noite</option><option>Integral</option><option>Escala / fins de semana</option></select>
  </div><div id="lista"><p class="mutado">Carregando...</p></div>`;
  const load = async () => {
    const q = new URLSearchParams();
    const map = { search: 'fBusca', sector: 'fSetor', role: 'fFuncao', experience: 'fExp', city: 'fCidade', shift: 'fTurno' };
    for (const [k, id] of Object.entries(map)) { const v = document.getElementById(id).value; if (v) q.set(k, v); }
    const r = await api('/api/workers?' + q.toString());
    const lista = document.getElementById('lista');
    if (!r.workers.length) { lista.innerHTML = '<div class="cartao">Nenhum trabalhador encontrado com esses filtros.</div>'; return; }
    lista.innerHTML = (!r.phoneVisible
      ? `<div class="aviso">Você está vendo os perfis <strong>sem o telefone</strong>. Mercados no teste grátis ou com plano ativo veem o WhatsApp e chamam direto.
         ${BOOT.me.market ? '<button class="botao pequeno" onclick="go(\'planos\')">Assinar e liberar</button>' : '<button class="botao pequeno" onclick="go(\'mercado\')">Cadastrar mercado e testar grátis</button>'}</div>` : '')
      + '<div class="grade">' + r.workers.map((w) => `
      <div class="cartao"><h3>${esc(w.name)}</h3>
        <span class="etiqueta">${esc(w.sector)}</span><span class="etiqueta">${esc(w.role)}</span>
        <span class="etiqueta ${w.hasExperience ? '' : 'cinza'}">${w.hasExperience ? 'Com experiência' + (w.experienceTime ? ' · ' + esc(w.experienceTime) : '') : 'Sem experiência'}</span>
        <p class="mutado">📍 ${esc(w.city)}${w.uf ? '/' + esc(w.uf) : ''}${w.shift ? ' · Turno: ' + esc(w.shift) : ''}</p>
        ${w.about ? `<p>${esc(w.about)}</p>` : ''}
        ${w.whatsapp
          ? `<a class="botao" target="_blank" rel="noopener" href="${waLink(w.whatsapp, `Olá ${w.name}! Vi seu perfil no Líder Varejo e quero conversar sobre uma vaga de ${w.role}.`)}">Chamar no WhatsApp</a>`
          : '<button class="botao secundario" disabled>Telefone liberado no teste/plano</button>'}
      </div>`).join('') + '</div>';
  };
  document.getElementById('fSetor').onchange = (e) => {
    document.getElementById('fFuncao').innerHTML = '<option value="">Todas as funções</option>'
      + (BOOT.sectors[e.target.value] || []).map((r) => `<option>${esc(r)}</option>`).join('');
    load();
  };
  ['fBusca', 'fFuncao', 'fExp', 'fCidade', 'fTurno'].forEach((id) =>
    document.getElementById(id).addEventListener('input', load));
  load();
}

async function viewVagas() {
  const r = await api('/api/vacancies');
  app.innerHTML = `${trialBanner()}<h2>Vagas abertas</h2>` + (!r.vacancies.length
    ? '<div class="cartao">Nenhuma vaga publicada ainda. Mercados cadastrados podem publicar vagas.</div>'
    : '<div class="grade">' + r.vacancies.map((v) => `
      <div class="cartao"><h3>${esc(v.title)}</h3>
        <p><strong>${esc(v.market_name)}</strong> · 📍 ${esc(v.city)}${v.uf ? '/' + esc(v.uf) : ''}</p>
        <span class="etiqueta">${esc(v.sector)}</span><span class="etiqueta">${esc(v.role)}</span>
        ${v.shift ? `<span class="etiqueta cinza">Turno: ${esc(v.shift)}</span>` : ''}
        ${v.experience_required ? `<span class="etiqueta cinza">Experiência: ${esc(v.experience_required)}</span>` : ''}
        ${v.description ? `<p>${esc(v.description)}</p>` : ''}
        <p><button class="botao pequeno" onclick="interesse(${v.id}, this)">Tenho interesse</button></p>
      </div>`).join('') + '</div>');
}
async function interesse(vacancyId, btn) {
  try {
    const r = await api('/api/interest', { method: 'POST', body: { vacancyId } });
    btn.textContent = r.already ? 'Interesse já registrado ✓' : 'Interesse registrado ✓';
    btn.disabled = true;
  } catch (err) {
    if (confirm(err.message + '\n\nQuer se cadastrar como trabalhador agora?')) go('trabalhador');
  }
}

function viewPublicar() {
  app.innerHTML = `${trialBanner()}<div class="cartao"><h2>Publicar vaga</h2><div id="msg"></div>
  <form id="formVaga">
    <label>Título da vaga *</label><input name="title" required placeholder="Ex.: Operador(a) de caixa — turno da tarde">
    <div class="linha"><div><label>Setor *</label><select name="sector" id="setor" required>${sectorOptions()}</select></div>
    <div><label>Função *</label><select name="role" id="funcao" required>${roleOptions('')}</select></div></div>
    <div class="linha"><div><label>Turno</label><select name="shift"><option value="">A combinar</option><option>Manhã</option><option>Tarde</option><option>Noite</option><option>Integral</option><option>Escala / fins de semana</option></select></div>
    <div><label>Experiência</label><select name="experienceRequired"><option value="">Não exige</option><option>Com experiência</option><option>Sem experiência (treinamos)</option></select></div></div>
    <label>Descrição</label><textarea name="description" rows="3"></textarea>
    <p style="margin-top:20px"><button class="botao" type="submit">Publicar vaga</button></p>
  </form></div>`;
  wireSectorRole('setor', 'funcao');
  document.getElementById('formVaga').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/vacancies', { method: 'POST', body: formData(e.target) }); go('vagas'); }
    catch (err) { showError(document.getElementById('msg'), err); }
  };
}

function viewPlanos() {
  app.innerHTML = `${trialBanner()}
  <section class="hero"><span class="selo">7 dias grátis para testar</span>
  <h1>Planos para mercados</h1>
  <p>Teste grátis por uma semana. Depois, continue com acesso completo: telefone dos trabalhadores liberado,
  busca por setor, função e experiência, e publicação de vagas.</p></section>
  <div class="grade">${BOOT.plans.map((pl) => `
    <div class="cartao centro"><h3>${pl.label}</h3>
      <p class="preco">${brl(pl.priceCents)} <small>/ ${pl.months === 1 ? 'mês' : pl.months + ' meses'}</small></p>
      <p class="mutado">Acesso completo por ${pl.months} ${pl.months === 1 ? 'mês' : 'meses'}</p>
      <button class="botao" onclick="assinar('${pl.id}')">Assinar e pagar ${brl(pl.priceCents)}</button>
    </div>`).join('')}</div>
  <p class="mutado centro" style="margin-top:16px">Pagamento por Pix dentro do app · Chave CNPJ ${esc(BOOT.pix.keyDisplay)} · ${esc(BOOT.pix.bank)}</p>
  <div id="pagamento"></div>`;
}
async function assinar(planId) {
  const box = document.getElementById('pagamento');
  if (!BOOT.me.market) {
    box.innerHTML = `<div class="aviso centro">Para assinar, primeiro cadastre seu mercado — você ainda ganha <strong>7 dias grátis</strong>.
      <p><button class="botao" onclick="go('mercado')">Cadastrar meu mercado</button></p></div>`;
    box.scrollIntoView({ behavior: 'smooth' });
    return;
  }
  box.innerHTML = '<p class="mutado centro">Gerando pagamento Pix...</p>';
  try {
    const r = await api('/api/checkout', { method: 'POST', body: { plan: planId } });
    box.innerHTML = `<div class="cartao pix"><h2>Pagar plano ${esc(r.planLabel)} — ${brl(r.amountCents)}</h2>
      <p>Escaneie o QR Code com o aplicativo do seu banco:</p>
      ${r.qrDataUrl ? `<img src="${r.qrDataUrl}" alt="QR Code Pix">` : '<p class="mutado">(QR Code indisponível — use o copia e cola abaixo)</p>'}
      <p>Ou use o <strong>Pix copia e cola</strong>:</p>
      <code id="pixCodigo">${esc(r.pixPayload)}</code>
      <p><button class="botao secundario" onclick="copiarPix(this)">Copiar código Pix</button></p>
      <p class="mutado">Chave Pix: CNPJ ${esc(r.pixKeyDisplay)} · ${esc(r.pixBank)}</p>
      <p>Depois de pagar, toque aqui para avisar:</p>
      <button class="botao" id="btnJaPaguei" onclick="jaPaguei(${r.subscriptionId}, this)">Já paguei</button>
      <div id="msgPago"></div></div>`;
    box.scrollIntoView({ behavior: 'smooth' });
  } catch (err) { showError(box, err); }
}
async function copiarPix(btn) {
  const code = document.getElementById('pixCodigo').textContent;
  try { await navigator.clipboard.writeText(code); btn.textContent = 'Código copiado ✓'; }
  catch { btn.textContent = 'Selecione e copie o código acima'; }
}
async function jaPaguei(subscriptionId, btn) {
  try {
    await api('/api/checkout/paid', { method: 'POST', body: { subscriptionId } });
    btn.disabled = true; btn.textContent = 'Pagamento avisado ✓';
    document.getElementById('msgPago').innerHTML =
      `<div class="aviso"><strong>Pagamento avisado!</strong> Ele está <strong>aguardando confirmação</strong>.
       Assim que conferirmos o recebimento, seu acesso completo é liberado.
       Se quiser agilizar, envie o comprovante: <a target="_blank" rel="noopener"
       href="${waLink(BOOT.adminWhatsapp, 'Olá! Acabei de pagar o plano do Líder Varejo e estou enviando o comprovante.')}">WhatsApp</a>.</div>`;
  } catch (err) { showError(document.getElementById('msgPago'), err); }
}

function viewConta() {
  const me = BOOT.me;
  if (me.market) {
    const m = me.market;
    app.innerHTML = `${trialBanner()}<div class="cartao"><h2>${esc(m.name)}</h2>
      <p>📍 ${esc(m.city)}${m.uf ? '/' + esc(m.uf) : ''} · WhatsApp ${fmtPhone(m.whatsapp)}</p>
      <p>${m.access.trial ? `Teste grátis ativo — faltam ${m.access.trialDaysLeft} dia(s), até ${fmtDate(m.access.trialEnd)}.`
        : m.access.planExpires ? `Plano ativo até ${fmtDate(m.access.planExpires)}.`
        : 'Sem teste/plano ativo no momento.'}</p>
      <p><button class="botao" onclick="go('funcionarios')">Buscar funcionários</button>
      <button class="botao secundario" onclick="go('publicar')">Publicar vaga</button>
      <button class="botao secundario" onclick="go('planos')">Planos</button></p></div>`;
  } else if (me.worker) {
    const w = me.worker;
    app.innerHTML = `<div class="cartao"><h2>${esc(w.name)}</h2>
      <span class="etiqueta">${esc(w.sector)}</span><span class="etiqueta">${esc(w.role)}</span>
      <span class="etiqueta ${w.hasExperience ? '' : 'cinza'}">${w.hasExperience ? 'Com experiência' : 'Sem experiência'}</span>
      <p>📍 ${esc(w.city)}${w.uf ? '/' + esc(w.uf) : ''} · WhatsApp ${fmtPhone(w.whatsapp)}</p>
      <p><button class="botao" onclick="go('vagas')">Ver vagas abertas</button>
      <button class="botao secundario" onclick="go('trabalhador')">Atualizar meu cadastro</button></p></div>`;
  } else go('entrar');
}

async function viewAdmin() {
  if (!BOOT.me.admin) {
    app.innerHTML = `<div class="cartao"><h2>Painel do administrador</h2><div id="msg"></div>
    <form id="formAdmin"><label>Senha do administrador</label>
    <input name="password" type="password" required>
    <p style="margin-top:16px"><button class="botao" type="submit">Entrar no painel</button></p></form></div>`;
    document.getElementById('formAdmin').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/login', { method: 'POST', body: formData(e.target) });
        await reloadBoot(); render();
      } catch (err) { showError(document.getElementById('msg'), err); }
    };
    return;
  }
  const r = await api('/api/admin/overview');
  const s = r.settings;
  const pendentes = r.subscriptions.filter((x) => x.status === 'pending');
  app.innerHTML = `<h2>Painel do administrador</h2>
  <div class="grade">
    <div class="cartao centro"><p class="preco">${r.markets.length}</p><p class="mutado">Mercados</p></div>
    <div class="cartao centro"><p class="preco">${r.workers.length}</p><p class="mutado">Trabalhadores</p></div>
    <div class="cartao centro"><p class="preco">${pendentes.length}</p><p class="mutado">Pagamentos aguardando</p></div>
  </div>

  <div class="cartao" style="margin-top:16px"><h3>Assinaturas e pagamentos</h3><div class="rolagem"><table>
    <tr><th>Mercado</th><th>Plano</th><th>Valor</th><th>Situação</th><th>Avisou pagamento</th><th>Vence</th><th>Ações</th></tr>
    ${r.subscriptions.map((x) => `<tr><td>${esc(x.market_name)}</td><td>${esc(x.plan)}</td><td>${brl(x.amount_cents)}</td>
      <td>${x.status === 'pending' ? '⏳ Aguardando confirmação' : x.status === 'confirmed' ? '✅ Confirmada' : 'Cancelada'}</td>
      <td>${x.paid_claimed_at ? fmtDate(x.paid_claimed_at) : '—'}</td><td>${fmtDate(x.expires_at)}</td>
      <td>${x.status === 'pending' ? `<button class="botao pequeno" onclick="adminAcao('/api/admin/subscription/confirm',{id:${x.id}})">Confirmar pagamento</button>
        <button class="botao pequeno secundario" onclick="adminAcao('/api/admin/subscription/cancel',{id:${x.id}})">Cancelar</button>` : ''}</td></tr>`).join('')
      || '<tr><td colspan="7">Nenhuma assinatura ainda.</td></tr>'}
  </table></div></div>

  <div class="cartao" style="margin-top:16px"><h3>Mercados</h3><div class="rolagem"><table>
    <tr><th>Mercado</th><th>Cidade</th><th>WhatsApp</th><th>Acesso</th><th>Teste grátis</th></tr>
    ${r.markets.map((m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.city)}${m.uf ? '/' + esc(m.uf) : ''}</td>
      <td>${fmtPhone(m.whatsapp)}</td>
      <td>${m.access.planExpires ? '✅ Plano até ' + fmtDate(m.access.planExpires)
        : m.access.trial ? `🧪 Teste — faltam ${m.access.trialDaysLeft} dia(s)` : '🔒 Limitado'}</td>
      <td><button class="botao pequeno" onclick="adminAcao('/api/admin/market/trial',{marketId:${m.id},action:'extend'})">+7 dias</button>
      <button class="botao pequeno secundario" onclick="adminAcao('/api/admin/market/trial',{marketId:${m.id},action:'end'})">Encerrar</button></td></tr>`).join('')
      || '<tr><td colspan="5">Nenhum mercado ainda.</td></tr>'}
  </table></div></div>

  <div class="cartao" style="margin-top:16px"><h3>Trabalhadores</h3><div class="rolagem"><table>
    <tr><th>Nome</th><th>Setor / Função</th><th>Experiência</th><th>Cidade</th><th>WhatsApp</th></tr>
    ${r.workers.map((w) => `<tr><td>${esc(w.name)}</td><td>${esc(w.sector)} / ${esc(w.role)}</td>
      <td>${w.hasExperience ? 'Sim' + (w.experienceTime ? ' · ' + esc(w.experienceTime) : '') : 'Não'}</td>
      <td>${esc(w.city)}${w.uf ? '/' + esc(w.uf) : ''}</td><td>${fmtPhone(w.whatsapp)}</td></tr>`).join('')
      || '<tr><td colspan="5">Nenhum trabalhador ainda.</td></tr>'}
  </table></div></div>

  <div class="cartao" style="margin-top:16px"><h3>Recebimento dos planos e preços</h3><div id="msgCfg"></div>
  <form id="formCfg">
    <div class="linha"><div><label>Chave Pix</label><input name="pix_key" value="${esc(s.pix_key_display)}"></div>
    <div><label>Banco</label><input name="pix_bank" value="${esc(s.pix_bank)}"></div></div>
    <div class="linha"><div><label>Nome do recebedor (no Pix)</label><input name="receiver_name" value="${esc(s.receiver_name)}"></div>
    <div><label>Cidade do recebedor</label><input name="receiver_city" value="${esc(s.receiver_city)}"></div></div>
    <label>Seu WhatsApp de avisos (com DDI e DDD)</label><input name="admin_whatsapp" value="${esc(s.admin_whatsapp)}">
    <div class="linha">
      <div><label>Mensal (centavos)</label><input name="price_monthly_cents" type="number" value="${esc(s.price_monthly_cents)}"></div>
      <div><label>Trimestral (centavos)</label><input name="price_quarterly_cents" type="number" value="${esc(s.price_quarterly_cents)}"></div>
      <div><label>Anual (centavos)</label><input name="price_yearly_cents" type="number" value="${esc(s.price_yearly_cents)}"></div>
    </div>
    <p class="mutado">Preços em centavos: R$ 49,90 = 4990.</p>
    <button class="botao" type="submit">Salvar configurações</button>
  </form></div>`;
  document.getElementById('formCfg').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', { method: 'POST', body: formData(e.target) });
      await reloadBoot();
      document.getElementById('msgCfg').innerHTML = '<div class="aviso">Configurações salvas ✓</div>';
    } catch (err) { showError(document.getElementById('msgCfg'), err); }
  };
}
async function adminAcao(path, body) {
  try { await api(path, { method: 'POST', body }); await reloadBoot(); render(); }
  catch (err) { alert(err.message); }
}

function render() {
  const views = {
    inicio: viewInicio, mercado: viewMercado, trabalhador: viewTrabalhador, entrar: viewEntrar,
    funcionarios: viewFuncionarios, vagas: viewVagas, publicar: viewPublicar, planos: viewPlanos,
    conta: viewConta, admin: viewAdmin,
  };
  (views[view] || viewInicio)();
}
reloadBoot().then(render).catch(() => {
  app.innerHTML = '<div class="cartao">Não foi possível carregar o aplicativo. Atualize a página.</div>';
});
