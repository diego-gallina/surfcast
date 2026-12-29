// Conta com Google, praias guardadas e relatos de quem caiu no mar.
// Sem o servidor (no GitHub Pages, por exemplo), as praias ficam só neste aparelho e o relato vai pelo GitHub.
import { avisos } from './avisos.js?v=mar11';
import { criaLocal } from './aviso-local.js?v=mar11';
import { balanco, retrospectiva } from './diario.js?v=mar11';
import { placarES, placarModelos } from './modelos.js?v=mar15';
import { $, botao, classe, el, guarda, icone, lembra, n1, poe, rotulo, rumo, tamanho } from './pecas.js';

const TAMANHOS = ['Lisa', 'Canela', 'Joelho', 'Cintura', 'Peito', 'Ombro', 'Cabeça', 'Acima da cabeça'];
const AGUAS = ['Lisinha', 'Boa', 'Meio mexida', 'Toda mexida'];

export function ligaConta({ praias, uf, agora, previsto, previsao, repo, aoMudar }) {
  let servidor = false, google = '', eu = null, relatos = [], praia = null, locais = [];
  const aberto=criaLocal(api,previsao);
  try { locais = JSON.parse(lembra('praias') || '[]').filter(id => praias.some(p => p.id === id)); } catch { /* lista estragada: começa vazia */ }
  const nome = id => praias.find(p => p.id === id)?.nome || id;

  async function api(metodo, caminho, corpo) {
    const r = await fetch(`api/${caminho}`, { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined, credentials: 'same-origin' });
    if (!(r.headers.get('content-type') || '').includes('json')) throw Error('sem servidor');
    const d = await r.json(); if (!r.ok) throw Object.assign(Error(d.erro || 'Não deu certo. Tente de novo.'), { dito: true }); return d;
  }

  // ---- praias guardadas
  const favoritas = () => locais;
  function guardaFavoritas(l, manda = true) { locais = l; guarda('praias', JSON.stringify(l)); if (manda && eu) api('PUT', 'favoritas', { favoritas: l }).catch(console.error); aoMudar(); }
  const favorita = id => guardaFavoritas(locais.includes(id) ? locais.filter(x => x !== id) : [...locais, id].slice(-40));

  // ---- janelas
  const caixa = $('caixa');
  function abre(titulo, ...filhos) { poe(caixa, botao({ class: 'fecha', 'aria-label': 'Fechar' }, () => caixa.close(), '×'), el('h2', {}, titulo), ...filhos); if (!caixa.open) caixa.showModal(); }
  caixa.onclick = e => { if (e.target === caixa) caixa.close(); };
  const falha = e => { const a = caixa.querySelector('.erro') || el('p', { class: 'erro', role: 'alert' }); a.textContent = e.dito ? e.message : 'Não deu certo. Confira a conexão e tente de novo.'; caixa.append(a); if (!e.dito) console.error(e); };

  const carregaGoogle = () => carregaGoogle.feito ||= new Promise((ok, erro) => { const s = el('script', { src: 'https://accounts.google.com/gsi/client', async: '' }); s.onload = ok; s.onerror = () => { carregaGoogle.feito = null; erro(Error('google')); }; document.head.append(s); });
  async function entra(depois) {
    const lugar = el('div', {}, el('p', {}, 'Abrindo o Google…'));
    abre('Entrar', el('p', {}, 'Pra contar como tava o mar, dar um valeu e levar suas praias pra qualquer aparelho. É de graça.'), el('p', {}, el('a', { href: 'privacidade.html' }, 'Privacidade')), el('div', { class: 'linha-botoes' }, lugar));
    try {
      await carregaGoogle();
      window.google.accounts.id.initialize({ client_id: google, callback: async r => { try {
        const entrada=await api('POST', 'entrar', { credencial: r.credential, favoritas: locais });
        aberto.desligar(true);
        recebe(entrada); caixa.close(); await atualiza(); depois?.();
      } catch (e) { falha(e); } } });
      lugar.replaceChildren(); window.google.accounts.id.renderButton(lugar, { theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'pt-BR', width: 280 });
    } catch (e) { lugar.replaceChildren(); falha(Object.assign(e, { dito: true, message: 'O Google não abriu. Pode ser um bloqueador do navegador.' })); }
  }
  const desenhos = ['Tubarão', 'Polvo', 'Tartaruga', 'Pelicano', 'Sol', 'Marola', 'Caranguejo', 'Água-viva', 'Orca', 'Abacaxi'];
  function rosto(avatar, nome) {
    const base = el('i', { class: 'rosto', 'aria-hidden': 'true' }, nome.trim()[0]?.toUpperCase() || '?');
    if (/^mar-[0-9]$/.test(avatar)) {
      base.classList.add('desenho');
      base.style.backgroundPosition = `${Number(avatar[4]) % 5 * 25}% ${Number(avatar[4]) < 5 ? 0 : 100}%`;
      base.textContent = '';
    } else if (avatar?.startsWith('data:image/jpeg;base64,') || /^[a-f0-9-]{36}$/.test(avatar)) {
      const img = el('img', { alt: '', loading: 'lazy', src: avatar.startsWith('data:') ? avatar : `api/foto/${avatar}` });
      img.onerror = () => base.replaceChildren(nome.trim()[0]?.toUpperCase() || '?');
      base.replaceChildren(img);
    }
    return base;
  }

  // A foto original fica no aparelho. O canvas exporta só o centro, sem GPS.
  async function reduz(arquivo) {
    if (!['image/jpeg','image/png','image/webp'].includes(arquivo.type) || arquivo.size > 8 * 1024 * 1024)
      throw Error('Use JPG, PNG ou WebP de até 8 MB.');
    const img = new Image(), url = URL.createObjectURL(arquivo);
    try {
      img.src = url;
      await img.decode();
      const w = img.naturalWidth, h = img.naturalHeight, lado = Math.min(w,h);
      if (!lado || w*h > 40000000) throw Error('Escolha uma foto menor.');
      const canvas = el('canvas', { width:192, height:192 }), ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0,0,192,192);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img,(w-lado)/2,(h-lado)/2,lado,lado,0,0,192,192);
      for (const q of [.86,.72,.56,.4]) {
        const foto = canvas.toDataURL('image/jpeg', q);
        if (foto.startsWith('data:image/jpeg;base64,') && foto.length <= 32768+23) return foto;
      }
      throw Error('Tente uma foto mais leve.');
    } finally { URL.revokeObjectURL(url); }
  }

  function minhaConta() {
    let escolha = eu.avatar || null, vez = 0;
    const campo = el('input', { value: eu.nome, maxlength: 24, minlength: 2, required: '', autocomplete: 'nickname' });
    const previa = el('div', { class:'previa' });
    const aviso = el('small', { role:'status', class:'aviso-foto' });
    const salvar = el('button', { class:'botao', type:'submit' }, 'Salvar');
    const arquivo = el('input', { type:'file', hidden:'', accept:'image/jpeg,image/png,image/webp' });
    const tirar = botao({ class:'tirar' }, () => seleciona(null), 'Tirar foto');
    const opcoes = desenhos.map((nome, i) => botao({ 'aria-label': nome, title: nome },
      () => seleciona('mar-'+i), rosto('mar-'+i, nome)));
    function seleciona(valor) {
      vez++; escolha = valor; salvar.disabled = false;
      tirar.hidden = !valor;
      previa.replaceChildren(rosto(valor, campo.value));
      opcoes.forEach((b,i) => b.setAttribute('aria-pressed', valor === 'mar-'+i));
      aviso.textContent = 'Seu nome e sua foto aparecem nos relatos.';
    }
    seleciona(escolha);
    campo.oninput = () => { if (!escolha) previa.replaceChildren(rosto(null, campo.value)); };
    arquivo.onchange = async () => {
      const f = arquivo.files[0]; if (!f) return;
      arquivo.value = '';
      const id = ++vez;
      salvar.disabled = true; aviso.textContent = 'Preparando foto…';
      try {
        const foto = await reduz(f);
        if (id === vez) seleciona(foto);
      } catch (e) {
        if (id !== vez) return;
        salvar.disabled = false;
        aviso.textContent = e instanceof DOMException ? 'Não deu pra abrir a foto. Escolha outra.' : e.message;
      }
    };
    const sair = botao({ class:'simples' }, async () => {
      try { await api('POST', 'sair'); aberto.desligar(true); eu = null; caixa.close(); topo(); atualiza(); } catch (e) { falha(e); }
    }, 'Sair');
    const ficha = el('form', { class:'ficha perfil' },
      el('div', { class:'perfil-foto' }, previa, el('div', {},
        el('div', { class:'envio' }, arquivo, botao({ class:'simples' }, () => arquivo.click(), 'Usar minha foto'), tirar),
        el('small', {}, 'JPG, PNG ou WebP · até 8 MB'))),
      el('div', { class:'desenhos', role:'group', 'aria-label':'Escolha um avatar' }, ...opcoes),
      el('label', {}, 'Nome no mar', campo, aviso),
      el('div', { class:'linha-botoes' }, salvar, sair));
    ficha.onsubmit = async e => {
      e.preventDefault(); if (salvar.disabled) return;
      const dados = { nome: campo.value };
      if (escolha !== (eu.avatar || null)) dados.avatar = escolha;
      salvar.disabled = true; salvar.textContent = 'Salvando…';
      try { recebe(await api('PUT','eu',dados)); caixa.close(); atualiza(); }
      catch (x) { falha(x); salvar.disabled = false; salvar.textContent = 'Salvar'; }
    };
    const excluir = botao({ class:'excluir' }, () => {
      abre('Apagar sua conta?', el('p', {}, 'Sua foto, praias e relatos somem de vez.'),
        el('div', { class:'linha-botoes' }, botao({ class:'simples' }, minhaConta, 'Voltar'),
          botao({ class:'excluir' }, async () => {
            try { await api('DELETE','eu'); aberto.desligar(true); eu = null; caixa.close(); topo(); atualiza(); }
            catch (e) { falha(e); }
          }, 'Apagar de vez')));
    }, 'Apagar minha conta');
    abre(`Fala, ${eu.nome}`, el('p', {class:'contagem'}, `${locais.length} ${locais.length === 1 ? 'praia guardada' : 'praias guardadas'} · ${eu.relatos} ${eu.relatos === 1 ? 'relato' : 'relatos'}`),
      ficha, el('div', {class:'rodape-conta'}, excluir));
  }
  function recebe(d) {
    google = d.google || ''; eu = d.eu || null;
    if (eu) {
      aberto.iniciar();
      const l = [...new Set([...eu.favoritas, ...locais])].filter(id => praias.some(p => p.id === id));
      guardaFavoritas(l, l.length !== eu.favoritas.length);
    } else aberto.desligar(true);
    topo();
  }
  function topo() { $('avisar').hidden = $('diario').hidden = !(servidor && google); const b = $('conta'); b.hidden = !(servidor && google); b.setAttribute('aria-label', eu ? 'Perfil de ' + eu.nome : 'Entrar'); poe(b, ...(eu ? [rosto(eu.avatar, eu.nome), el('span',{},eu.nome)] : ['Entrar'])); b.onclick = () => eu ? minhaConta() : entra(); }

  // ---- relatos
  const quando = r => { const h = agora(), d = Math.round((Date.parse(h.data) - Date.parse(r.data)) / 864e5); return `${d === 0 ? 'hoje' : d === 1 ? 'ontem' : r.data.slice(8) + '/' + r.data.slice(5, 7)}, ${r.hora}h`; };
  let placar = null;
  function mostra() {
    const p = placar?.[praia];
    const metodo = () => abre('Placar dos modelos',
      el('h3', {}, nome(praia)),
      uf(praia) === 'ES' ? placarES(p?.mix_es) : null,
      placarModelos(p?.modelos),
      p?.n >= 10 ? el('p', {}, balanco(nome(praia), p)) : null,
      p?.n >= 10 ? el('p', {}, `Acima do previsto · ${p.acima} de ${p.n}. Abaixo · ${p.abaixo} de ${p.n}.`) : null,
      el('p', {}, 'A gente compara a faixa de tamanho que a turma viu com a previsão salva na véspera pra mesma praia e hora.'),
      el('p', {}, 'Vale um relato público por pessoa, pico e dia. É a percepção da turma, sem medição por boia.'));
    poe($('acerto'), ...(!praia || !servidor ? [] : !placar ? ['Sem conferência por enquanto.'] :
      [balanco(nome(praia), p)+' ', botao({ class:'tirar' }, metodo, 'Placar dos modelos')]));
    const l = relatos.filter(r => praia && uf(r.praia) === uf(praia)).sort((a, b) => (b.praia === praia) - (a.praia === praia) || b.id - a.id).slice(0, 12);
    $('ajuda-comunidade').textContent = servidor ? `Quem caiu ${uf(praia) === 'SP' ? 'na Baixada' : 'no ES'} conta como tá. Bateu com a previsão?` : 'Caiu no mar? Conte como tava. É o que mais ajuda a acertar a previsão da sua praia.';
    const acao = f => async function faz() { if (!eu) return entra(faz); try { await f(); await atualiza(); } catch (e) { abre('Opa'); falha(e); } };
    poe($('relatos'), ...l.map(r => el('article', { class: 'relato' }, rosto(r.avatar, r.nome), el('b', {}, `${r.nome} em ${nome(r.praia)} `, el('small', {}, quando(r))), el('em', { class: `n${classe(r.nota)}`, title: `nota de ${r.nome}: ${rotulo(r.nota).toLowerCase()}` }, n1(r.nota).replace(',0', '')),
      el('p', {}, `Série: ${r.tamanho.toLowerCase()}. Água: ${r.agua.toLowerCase()}.${r.texto ? ` ${r.texto}` : ''}`), r.previsto ? el('p', {}, `A previsão dava ${n1(r.previsto.nota)}: ${tamanho(r.previsto.hb)}, ${rumo(r.previsto.dir)} ${Math.round(r.previsto.tp)} s, vento ${rumo(r.previsto.vdir)} ${r.previsto.kmh} km/h.`) : null,
      el('div', {}, botao({ class: 'simples', 'aria-pressed': r.dei }, acao(() => api('POST', `relatos/${r.id}/valeu`)), icone('valeu', r.dei), r.valeu ? `Valeu ${r.valeu}` : 'Valeu'),
        r.meu || eu?.dono ? botao({ class: 'simples' }, acao(() => api('DELETE', `relatos/${r.id}`)), 'Apagar') : botao({ class: 'simples' }, acao(async () => { await api('POST', `relatos/${r.id}/denuncia`); abre('Valeu pelo toque', el('p', {}, 'O relato vai ser revisto.')); }), 'Denunciar')))),
      servidor && !l.length ? el('p', { class: 'ajuda' }, 'Ninguém contou nada ainda. Caiu hoje? Abre a fila.') : null);
  }
  async function atualiza() { if (!servidor) return mostra(); try { relatos = (await api('GET', 'relatos')).relatos; placar = await api('GET','acerto'); } catch (e) { placar = null; console.error(e); } mostra(); }

  function conta(soMeu = false) {
    const a = agora(), semLogin = !(servidor && google);
    if (semLogin) { const p = praias.find(x => x.id === praia), v = previsto(praia, a.data, a.hora); window.open(`${repo}?${new URLSearchParams({ template: 'sessao.yml', title: `${p.nome}, ${a.data}`, praia: `${p.nome}, ${p.cidade}`, quando: `${a.data}, ${a.hora}h`, previsto: v ? `nota ${n1(v.nota)}, ${tamanho(v.hb)}, ${rumo(v.dir)} ${n1(v.tp)} s, vento ${rumo(v.vdir)} ${v.kmh} km/h` : '' })}`, '_blank', 'noopener'); return; }
    if (!eu) return entra(() => conta(soMeu));
    const op = (l, v) => l.map(x => { const [k, t] = Array.isArray(x) ? x : [x, x]; const o = el('option', { value: k }, t); if (String(k) === String(v)) o.selected = true; return o; });
    const onde = el('select', {}, ...op(praias.map(p => [p.id, `${p.nome}, ${p.cidade.split(', ').at(-1)}`]), praia)), limite = new Date(Date.parse(a.data) - 6 * 864e5).toISOString().slice(0, 10);
    const dia = el('input', { type: 'date', value: a.data, max: a.data, min: limite, required: '' }), hora = el('select', {}, ...op(Array.from({ length: 14 }, (_, k) => [k + 5, `${k + 5}h`]), Math.min(18, Math.max(5, a.hora - 1))));
    if (a.hora < 5) dia.value = new Date(Date.parse(a.data)-864e5).toISOString().slice(0,10);
    const tam = el('select', {}, ...op(TAMANHOS, 'Joelho')), agua = el('select', {}, ...op(AGUAS, 'Boa')), nota = el('input', { type: 'range', min: 0, max: 10, step: .5, value: 5 }), diz = el('small', {}), texto = el('textarea', { rows: 3, maxlength: 280, placeholder: 'Banco, corrente, crowd, onde tava quebrando…' });
    const pinta = () => { diz.textContent = `${n1(+nota.value).replace(',0', '')}, ${rotulo(+nota.value).toLowerCase()}`; }; nota.oninput = pinta; pinta();
    const privado=el('input',{type:'checkbox'}), ajuda=el('small',{}), enviar=el('button',{class:'botao'});
    privado.checked=soMeu;
    privado.onchange=()=>{
      ajuda.textContent=privado.checked?'Fica no seu diário, fora do feed e da conferência.':'Vai pro diário e pro feed com seu nome. Ajuda a conferir a previsão.';
      enviar.textContent=privado.checked?'Guardar no diário':'Compartilhar relato';
    };
    privado.onchange();
    const ficha = el('form', { class: 'ficha' }, el('label', {}, 'Praia', onde), el('div', { class: 'lado' }, el('label', {}, 'Dia', dia), el('label', {}, 'Hora', hora)), el('div', { class: 'lado' }, el('label', {}, 'Tamanho das séries', tam), el('label', {}, 'Água', agua)), el('label', {}, 'Sua nota ', diz, nota), el('label', {}, 'Conta mais, se quiser', texto),
      el('label',{class:'privado'},privado,'Só pra mim'), ajuda, enviar);
    ficha.onsubmit = async e => { e.preventDefault(); const b = ficha.querySelector('.botao'); b.disabled = true; try { await api('POST', 'relatos', { privado:privado.checked, praia: onde.value, data: dia.value, hora: +hora.value, tamanho: tam.value, agua: agua.value, nota: +nota.value, texto: texto.value, previsto: previsto(onde.value, dia.value, +hora.value) }); eu.relatos++; caixa.close(); if (privado.checked) return diario(dia.value.slice(0,7)); await atualiza(); $('comunidade').scrollIntoView(); } catch (x) { falha(x); b.disabled = false; } };
    abre('Como tava o mar?', ficha);
  }
  async function diario(mes = agora().data.slice(0,7)) {
    if (!eu) return entra(() => diario(mes));
    const aviso = el('p', {role:'status'}, 'Abrindo suas sessões…');
    abre('Meu diário', aviso);
    try {
      const { sessoes, meses } = await api('GET','diario?mes='+mes);
      if (!caixa.open || !aviso.isConnected) return;
      const opcoes = [...new Set([agora().data.slice(0,7), mes, ...meses])].sort().reverse();
      const formato = new Intl.DateTimeFormat('pt-BR', {month:'long', year:'numeric', timeZone:'UTC'});
      const escolha = el('select', {}, ...opcoes.map(m =>
        el('option', {value:m}, formato.format(new Date(m+'-01T00:00:00Z')))));
      escolha.value = mes;
      escolha.onchange = () => diario(escolha.value);
      const resumo = retrospectiva(sessoes);
      const ficha = el('div', {class:'ficha'},
        el('label', {}, 'Meu mês no mar', escolha),
        resumo ? el('div', {role:'status'}, el('strong', {}, resumo.titulo),
          el('p', {}, resumo.picos.map(nome).join(' · ')),
          resumo.lembranca ? el('small', {}, resumo.lembranca) : null)
          : el('p', {}, 'Sem sessão nesse mês. Que tal guardar uma lembrança?'),
        botao({class:'botao'}, () => conta(true), 'Registrar sessão'));
      const lista=el('div',{class:'sessoes'});
      for (const r of sessoes) {
        const excluir=botao({class:'excluir'},()=>{
          abre('Apagar essa sessão?',el('p',{},nome(r.praia)+' · '+quando(r)),
            el('div',{class:'linha-botoes'},botao({class:'simples'},()=>diario(mes),'Voltar'),
            botao({class:'excluir'},async()=>{
              try { await api('DELETE','relatos/'+r.id); eu.relatos--; await atualiza(); diario(mes); } catch(e) { falha(e); }
            },'Apagar de vez')));
        },'Apagar');
        lista.append(el('article',{},el('strong',{},nome(r.praia)+' · '+quando(r)),
          el('p',{},r.tamanho+' · Água '+r.agua.toLowerCase()),r.texto?el('p',{},r.texto):null,
          el('small',{},r.privado?'Só pra mim':'Compartilhado'),excluir));
      }
      abre('Meu diário', ficha, lista);
      caixa.scrollTop = 0;
    } catch(e) {
      if (caixa.open && aviso.isConnected) { aviso.remove(); falha(e); }
    }
  }
  const configura=()=>eu?avisos({api,praias,uf,praia,favoritas:favoritas(),abre,caixa,aberto}).catch(falha):entra(configura);
  $('avisar').onclick=configura;
  $('diario').onclick=()=>diario();
  $('contar').onclick=()=>conta(false);

  (async () => { try { const d = await api('GET', 'eu'); servidor = true; recebe(d);
  } catch { servidor = false; } atualiza(); })();
  return { favoritas, favorita, praia: id => { praia = id; mostra(); } };
}
