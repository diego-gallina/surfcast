import { gera, envia } from './push.js';
import { Recusa } from './livro.js';

export function rodada(p, agora) {
  const data = new Date(agora + 21*36e5).toISOString().slice(0,10);
  const d = p.dias.findIndex(x => x.data === data);
  if (d < 0 || !(Math.abs(agora - Date.parse(p.gerado_em)) < 24*36e5)) return null;
  return {data, praias:p.praias.map(x => ({id:x.id,nome:x.nome,j:x.dias[d],ondas:x.hb.slice(14*d,14*d+14)}))};
}
export function escolhe(r, ids, nota) {
  const opcoes = r.praias.filter(p => ids.includes(p.id) && p.j && p.j.nota >= nota)
    .sort((a,b) => b.j.nota-a.j.nota);
  if (!opcoes.length) return null;
  const {id,nome,j} = opcoes[0];
  return {id,data:r.data,titulo:nome+' amanhã · '+j.nota.toFixed(1).replace('.',',')+'/10',
    texto:(j.ini===j.fim ? j.ini+'h' : j.ini+'h às '+j.fim+'h')+' · '+j.hb.toFixed(1).replace('.',',')+' m · '+j.vento+
    (opcoes.length>1 ? ' · +'+(opcoes.length-1)+' no app' : '')};
}
export class Mare {
  constructor(l, storage) {
    this.l=l; this.storage=storage;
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
      l.sql.exec('DELETE FROM avisos WHERE destino=? AND pessoa=?',dest,id);
      return {ok:true};
    }
    if (acao==='teste') {
      if (!a) throw new Recusa('Ative os avisos primeiro.');
      if (Date.now()-a.teste<60000) throw new Recusa('Espere um minuto pra testar de novo.',429);
      l.sql.exec('UPDATE avisos SET teste=? WHERE destino=?',Date.now(),dest);
      const status=await envia(await this.chaves(),JSON.parse(a.inscricao),{teste:true,titulo:'Avisos ligados 🌊',texto:'Tudo certo por aqui. Até a próxima série!',id:JSON.parse(a.picos)[0]});
      if (status===410 || status===404) l.sql.exec('DELETE FROM avisos WHERE destino=? AND pessoa=?',dest,id);
      if (status<200 || status>=300) throw new Recusa('O navegador recusou o aviso. Desligue e ative de novo.',502);
      return {ok:true};
    }
    if (!a && l.um('SELECT COUNT(*) AS n FROM avisos WHERE pessoa=?',id).n>=5) throw new Recusa('Já tem cinco aparelhos com avisos.');
    if (!a && l.um('SELECT 1 AS existe FROM avisos WHERE destino=?',dest)) throw new Recusa('Desligue os avisos da outra conta neste navegador.');
    l.sql.exec(`INSERT INTO avisos(destino,pessoa,inscricao,picos,nota) VALUES(?,?,?,?,?)
      ON CONFLICT(destino) DO UPDATE SET picos=excluded.picos,nota=excluded.nota,inscricao=excluded.inscricao,fila=NULL`,
      dest,id,JSON.stringify(d.inscricao),JSON.stringify(d.picos),d.nota);
    return {ok:true};
  }
  async prepara(r) {
    const l=this.l;
    this.storage.transactionSync(()=>{
      for (const p of r.praias) p.ondas.forEach((h,i)=>{
        if (Number.isFinite(h)) l.sql.exec('INSERT OR IGNORE INTO vespera VALUES(?,?,?,?)',r.data,p.id,5+i,h);
      });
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
    if (!itens.length) return;
    await this.storage.setAlarm(Date.now()+60000);
    await Promise.all(itens.map(async a=>{
      const msg=JSON.parse(a.fila);
      if (Date.now()>=Date.parse(msg.data+'T03:00:00Z')) {
        l.sql.exec('UPDATE avisos SET fila=NULL WHERE destino=? AND fila=?',a.destino,a.fila); return;
      }
      const status=await envia(chaves,JSON.parse(a.inscricao),msg).catch(()=>0);
      if (status===404 || status===410) l.sql.exec('DELETE FROM avisos WHERE destino=? AND fila=?',a.destino,a.fila);
      else if (status>=200 && status<300) l.sql.exec('UPDATE avisos SET enviado=?,fila=NULL WHERE destino=? AND fila=?',msg.data,a.destino,a.fila);
      else l.sql.exec('UPDATE avisos SET tentativas=tentativas+1 WHERE destino=? AND fila=?',a.destino,a.fila);
    }));
    if (l.um('SELECT 1 FROM avisos WHERE fila IS NOT NULL AND tentativas=0')) await this.storage.setAlarm(Date.now()+1500);
  }
}
