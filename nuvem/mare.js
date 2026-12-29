import { gera, envia } from './push.js';
import { MODELOS, Recusa } from './livro.js';

const cmValido = v => Number.isInteger(v) && v >= 0 && v < 900;
const semana = v => Array.isArray(v) && v.length === 98;

export function rodada(p, agora) {
  const data = new Date(agora + 21*36e5).toISOString().slice(0,10);
  const d = p.dias.findIndex(x => x.data === data);
  const gerado = Date.parse(p.gerado_em);
  if (d < 0 || !(Math.abs(agora - gerado) < 24*36e5)) return null;
  const naVespera = gerado <= agora && new Date(gerado + 21*36e5).toISOString().slice(0,10) === data;
  const confere = naVespera && !p.ondas?.velho && !p.vento?.velho;
  const es = new Set(Array.isArray(p.regioes) ? p.regioes.filter(g => g.uf === 'ES').map(g => g.id) : []);
  return {data, praias:p.praias.map(x => {
    const ondas = confere ? x.hb.slice(14*d,14*d+14) : [];
    const praia = {id:x.id,nome:x.nome,j:x.dias[d],ondas};
    // A dupla depende só do que foi publicado no ES e do MFWAM original daquela hora.
    // Uma reserva em outro pico não invalida este. Sem o mix, não entra nem como empate.
    const base = x.modelos_cm?.mfwam;
    if (confere && d === 1 && es.has(x.regiao) && !x.fonte_ondas && semana(base) && semana(x.mix_es_cm)) {
      praia.mix_es = ondas.flatMap((h,i) => {
        const j = 14*d+i, mix = x.mix_es_cm[j];
        return cmValido(base[j]) && cmValido(mix) && h === mix/100 ? [[5+i,base[j]/100,h]] : [];
      });
    }
    const series = p.comparacao?.data === data && p.comparacao.praias?.[x.id];
    if (confere && series && MODELOS.every(m => Array.isArray(series[m]) && series[m].length === 14)) {
      praia.modelos = ondas.flatMap((h,i) => {
        const alturas = MODELOS.map(m => series[m][i]);
        return Number.isFinite(h) && alturas.every(a => Number.isFinite(a) && a >= 0 && a < 9)
          ? [[5+i,...alturas]] : [];
      });
    }
    return praia;
  })};
}
export function escolhe(r, ids, nota) {
  const opcoes = r.praias.filter(p => ids.includes(p.id) && p.j && p.j.nota >= nota)
    .sort((a,b) => b.j.nota-a.j.nota);
  if (!opcoes.length) return null;
  const {id,nome,j} = opcoes[0];
  const dia = r.data.slice(8)+'/'+r.data.slice(5,7);
  return {id,data:r.data,titulo:nome+' · '+dia+' · '+j.nota.toFixed(1).replace('.',',')+'/10',
    texto:(j.ini===j.fim ? j.ini+'h' : j.ini+'h às '+j.fim+'h')+' · '+j.hb.toFixed(1).replace('.',',')+' m · '+j.vento+
    (opcoes.length>1 ? ' · +'+(opcoes.length-1)+' no app' : '')};
}
export class Mare {
  constructor(l, storage) {
    this.l=l; this.storage=storage;
    // Uma única previsão compartilhada permite refazer o aviso após editar os picos.
    l.sql.exec('CREATE TABLE IF NOT EXISTS rodada_avisos (id INTEGER PRIMARY KEY, dados TEXT NOT NULL)');
  }
  async chaves() {
    const l=this.l;
    l.sql.exec('CREATE TABLE IF NOT EXISTS assinatura (id INTEGER PRIMARY KEY, par TEXT NOT NULL)');
    const ler=()=>l.um('SELECT par FROM assinatura WHERE id=1')?.par;
    const salva=ler();
    if (salva) return JSON.parse(salva);
    const k=await gera();
    l.sql.exec('INSERT OR IGNORE INTO assinatura VALUES(1,?)',JSON.stringify(k));
    return JSON.parse(ler());
  }
  async ajuste(id,acao,d) {
    const l=this.l, dest=d.destino, a=l.um('SELECT * FROM avisos WHERE destino=? AND pessoa=?',dest,id);
    if (acao==='ler') return a ? {picos:JSON.parse(a.picos),nota:a.nota} : {};
    if (acao==='tirar') {
      if (a) l.sql.exec('DELETE FROM testes_push WHERE destino=?',dest);
      l.sql.exec('DELETE FROM avisos WHERE destino=? AND pessoa=?',dest,id);
      return {ok:true};
    }
    if (acao==='teste') {
      if (!a) throw new Recusa('Ative os avisos primeiro.');
      if (Date.now()-a.teste<60000) throw new Recusa('Espere um minuto pra testar de novo.',429);
      l.sql.exec('UPDATE avisos SET teste=? WHERE destino=?',Date.now(),dest);
      const quando=Date.now()+30000;
      l.sql.exec('INSERT OR REPLACE INTO testes_push VALUES(?,?)',dest,quando);
      const alarme=await this.storage.getAlarm();
      if (!alarme || alarme>quando) await this.storage.setAlarm(quando);
      return {ok:true};
    }
    if (!a && l.um('SELECT COUNT(*) AS n FROM avisos WHERE pessoa=?',id).n>=5) throw new Recusa('Já tem cinco aparelhos com avisos.');
    if (!a && l.um('SELECT 1 AS existe FROM avisos WHERE destino=?',dest)) throw new Recusa('Desligue os avisos da outra conta neste navegador.');
    let fila=a?.fila ?? null;
    const mesmosPicos=a && JSON.stringify(JSON.parse(a.picos).sort())===JSON.stringify([...d.picos].sort());
    if (a && (!mesmosPicos || a.nota!==d.nota)) {
      const r=JSON.parse(l.um('SELECT dados FROM rodada_avisos WHERE id=1')?.dados ?? 'null');
      const vigente=r && r.data!==a.enviado && Date.now()<Date.parse(r.data+'T03:00:00Z');
      const msg=vigente && escolhe(r,d.picos,d.nota);
      fila=msg ? JSON.stringify(msg) : null;
    }
    l.sql.exec(`INSERT INTO avisos(destino,pessoa,inscricao,picos,nota) VALUES(?,?,?,?,?)
      ON CONFLICT(destino) DO UPDATE SET picos=excluded.picos,nota=excluded.nota,inscricao=excluded.inscricao,
        fila=?,tentativas=?`,
      dest,id,JSON.stringify(d.inscricao),JSON.stringify(d.picos),d.nota,fila,fila===a?.fila ? a.tentativas : 0);
    if (fila && fila!==a.fila) {
      const quando=Date.now()+1000, alarme=await this.storage.getAlarm();
      if (!alarme || alarme>quando) await this.storage.setAlarm(quando);
    }
    return {ok:true};
  }
  async prepara(r) {
    const l=this.l;
    this.storage.transactionSync(()=>{
      const dados={data:r.data,praias:r.praias.map(({id,nome,j})=>({id,nome,j}))};
      l.sql.exec('INSERT OR REPLACE INTO rodada_avisos VALUES(1,?)',JSON.stringify(dados));
      // Hoje e os 89 dias anteriores, mais os palpites de amanhã. Uma gravação por
      // praia. Nunca completa ou muda uma hora já registrada numa execução anterior.
      l.sql.exec("DELETE FROM modelos_vespera WHERE data < date(?, '-90 days')", r.data);
      l.sql.exec("DELETE FROM mix_es_vespera WHERE data < date(?, '-90 days')", r.data);
      for (const p of r.praias) {
        if (p.mix_es?.length) l.sql.exec(`INSERT OR IGNORE INTO mix_es_vespera
          SELECT ?,?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]')
          FROM json_each(?) WHERE NOT EXISTS (
            SELECT 1 FROM vespera WHERE data=? AND praia=? AND hora=json_extract(value,'$[0]'))`,
          r.data,p.id,JSON.stringify(p.mix_es),r.data,p.id);
        if (p.modelos?.length) l.sql.exec(`INSERT OR IGNORE INTO modelos_vespera
          SELECT ?,?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),
            json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]')
          FROM json_each(?) WHERE NOT EXISTS (
            SELECT 1 FROM vespera WHERE data=? AND praia=? AND hora=json_extract(value,'$[0]'))`,
          r.data,p.id,JSON.stringify(p.modelos),r.data,p.id);
        p.ondas.forEach((h,i)=>{
          if (Number.isFinite(h)) l.sql.exec('INSERT OR IGNORE INTO vespera VALUES(?,?,?,?)',r.data,p.id,5+i,h);
        });
      }
      for (const a of l.todos('SELECT destino,picos,nota FROM avisos WHERE enviado IS NULL OR enviado<>?',r.data)) {
        const msg=escolhe(r,JSON.parse(a.picos),a.nota);
        l.sql.exec('UPDATE avisos SET fila=?,tentativas=0 WHERE destino=?',msg?JSON.stringify(msg):null,a.destino);
      }
    });
    if (l.um('SELECT 1 FROM avisos WHERE fila IS NOT NULL')) await this.storage.setAlarm(Date.now()+1000);
  }
  async dispara() {
    const l=this.l, chaves=await this.chaves();
    const itens=l.todos('SELECT * FROM avisos WHERE fila IS NOT NULL AND tentativas<3 ORDER BY tentativas LIMIT 5');
    const testes=l.todos('SELECT * FROM testes_push JOIN avisos USING(destino) WHERE quando<=? LIMIT 5',Date.now());
    for (const a of testes) {
      const status=await envia(chaves,JSON.parse(a.inscricao),{teste:true,titulo:'Avisos ligados 🌊',texto:'Tudo certo por aqui. Até a próxima série!',id:JSON.parse(a.picos)[0]}).catch(()=>0);
      l.sql.exec('DELETE FROM testes_push WHERE destino=? AND quando=?',a.destino,a.quando);
      if (status===410 || status===404) l.sql.exec('DELETE FROM avisos WHERE destino=?',a.destino);
      if (status<200 || status>=300) console.warn('Falha no teste push',status);
    }
    l.sql.exec('DELETE FROM testes_push WHERE destino NOT IN (SELECT destino FROM avisos)');
    const proximo=l.um('SELECT MIN(quando) AS hora FROM testes_push').hora;
    if (proximo) await this.storage.setAlarm(proximo);
    if (!itens.length) return;
    await this.storage.setAlarm(Math.min(proximo || Infinity,Date.now()+60000));
    await Promise.all(itens.map(async a=>{
      if (!l.um('SELECT 1 FROM avisos WHERE destino=? AND fila=?',a.destino,a.fila)) return;
      const msg=JSON.parse(a.fila);
      if (Date.now()>=Date.parse(msg.data+'T03:00:00Z')) {
        l.sql.exec('UPDATE avisos SET fila=NULL WHERE destino=? AND fila=?',a.destino,a.fila); return;
      }
      const status=await envia(chaves,JSON.parse(a.inscricao),msg).catch(()=>0);
      if (status===404 || status===410) l.sql.exec('DELETE FROM avisos WHERE destino=? AND fila=?',a.destino,a.fila);
      // Se a regra mudou durante o envio, ainda conta como o único aviso dessa data.
      else if (status>=200 && status<300) l.sql.exec(
        "UPDATE avisos SET enviado=?,fila=NULL WHERE destino=? AND pessoa=? AND (fila IS NULL OR json_extract(fila,'$.data')=?)",
        msg.data,a.destino,a.pessoa,msg.data);
      else l.sql.exec('UPDATE avisos SET tentativas=tentativas+1 WHERE destino=? AND fila=?',a.destino,a.fila);
    }));
    if (l.um('SELECT 1 FROM avisos WHERE fila IS NOT NULL AND tentativas=0')) await this.storage.setAlarm(Date.now()+1500);
  }
}
