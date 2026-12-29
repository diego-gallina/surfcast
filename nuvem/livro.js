// O livro: pessoas, entradas (sessões), praias guardadas, relatos do mar, valeus e denúncias.
// Recebe um SQL com exec(comando, ...valores).toArray(), que na nuvem é o SQLite do Durable Object.
const DIA = 864e5;
export const PRAZO = 90 * DIA; // quanto dura uma entrada
export const POR_DIA = 12;     // relatos por pessoa em 24 horas
const SOME = 3;                // denúncias que escondem um relato até a dona ou o dono do site rever
export const MODELOS = ['mfwam', 'gfs', 'gwam', 'media', 'mediana', 'mix'];
// A comparação do ES tem amostra própria. O MFWAM pode ter mais pares aqui que no grupo de seis.
const COLUNAS = [...MODELOS, 'base_es', 'mix_es'];
// A previsão publicada, os seis candidatos e a dupla do ES passam pela mesma régua.
const limites = [0.3, 0.5, 0.75, 1.1, 1.45, 1.65, 2];
const faixa = coluna => `CASE ${limites.map((v,i) => `WHEN ${coluna}<${v} THEN ${i}`).join(' ')} ELSE 7 END`;

export class Recusa extends Error { constructor(mensagem, codigo = 400) { super(mensagem); this.codigo = codigo; } }

export class Livro {
  constructor(sql) {
    this.sql = sql;
    for (const c of [
      'CREATE TABLE IF NOT EXISTS testes_push (destino TEXT PRIMARY KEY, quando INTEGER)',
      'CREATE TABLE IF NOT EXISTS privados (relato INTEGER PRIMARY KEY)',
      'CREATE TABLE IF NOT EXISTS vespera (data TEXT, praia TEXT, hora INTEGER, hb REAL, PRIMARY KEY(data,praia,hora))',
      'CREATE TABLE IF NOT EXISTS modelos_vespera (data TEXT, praia TEXT, hora INTEGER, mfwam REAL NOT NULL, gfs REAL NOT NULL, gwam REAL NOT NULL, media REAL NOT NULL, mediana REAL NOT NULL, mix REAL NOT NULL, PRIMARY KEY(data,praia,hora))',
      'CREATE TABLE IF NOT EXISTS mix_es_vespera (data TEXT, praia TEXT, hora INTEGER, mfwam REAL NOT NULL, mix_es REAL NOT NULL, PRIMARY KEY(data,praia,hora))',
      'CREATE TABLE IF NOT EXISTS avisos (destino TEXT PRIMARY KEY, pessoa TEXT, inscricao TEXT, picos TEXT, nota REAL, teste INTEGER DEFAULT 0, enviado TEXT, fila TEXT, tentativas INTEGER DEFAULT 0)',
      'CREATE TABLE IF NOT EXISTS pessoas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, dono INTEGER NOT NULL DEFAULT 0, favoritas TEXT NOT NULL DEFAULT \'[]\', desde INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS entradas (chave TEXT PRIMARY KEY, pessoa TEXT NOT NULL, ate INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS relatos (id INTEGER PRIMARY KEY AUTOINCREMENT, pessoa TEXT NOT NULL, praia TEXT NOT NULL, data TEXT NOT NULL, hora INTEGER NOT NULL, tamanho TEXT NOT NULL, agua TEXT NOT NULL, nota REAL NOT NULL, texto TEXT NOT NULL, previsto TEXT, criado INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS valeus (relato INTEGER NOT NULL, pessoa TEXT NOT NULL, PRIMARY KEY (relato, pessoa))',
      'CREATE TABLE IF NOT EXISTS denuncias (relato INTEGER NOT NULL, pessoa TEXT NOT NULL, PRIMARY KEY (relato, pessoa))',
      'CREATE TABLE IF NOT EXISTS avatares (pessoa TEXT PRIMARY KEY, chave TEXT NOT NULL, foto TEXT)',
      'CREATE INDEX IF NOT EXISTS por_avatar ON avatares (chave)',
      'CREATE INDEX IF NOT EXISTS por_pessoa ON relatos (pessoa, criado)',
      'CREATE INDEX IF NOT EXISTS por_mes ON relatos (pessoa, data, hora)',
      'CREATE INDEX IF NOT EXISTS por_data ON relatos (data, praia, hora)',
    ]) sql.exec(c);
  }
  todos(q, ...v) { return this.sql.exec(q, ...v).toArray(); }
  um(q, ...v) { return this.todos(q, ...v)[0]; }

  // `chave` é o resumo SHA-256 da chave que fica no navegador: o livro nunca vê a chave em si.
  // A primeira conta do site vira a dona dele e pode apagar relato dos outros.
  entra({ sub, nome, favoritas, dono }, chave, agora) {
    this.sql.exec('DELETE FROM entradas WHERE ate < ?', agora);
    const anterior = this.um('SELECT nome FROM pessoas WHERE id = ?', sub);
    if (/^(x|facebook):/.test(sub)) {
      const visivel = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
      if (!visivel.test(nome)) nome = 'Surfista';
      if (anterior && !visivel.test(anterior.nome)) this.sql.exec('UPDATE pessoas SET nome = ? WHERE id = ?', nome, sub);
    }
    if (!anterior) this.sql.exec('INSERT INTO pessoas (id, nome, dono, favoritas, desde) VALUES (?, ?, ?, ?, ?)', sub, nome, dono === undefined ? (this.um('SELECT COUNT(*) AS n FROM pessoas').n ? 0 : 1) : Number(dono), JSON.stringify(favoritas), agora);
    if (dono !== undefined) this.sql.exec('UPDATE pessoas SET dono = ? WHERE id = ?', Number(dono), sub);
    this.sql.exec('INSERT INTO entradas (chave, pessoa, ate) VALUES (?, ?, ?)', chave, sub, agora + PRAZO);
    return this.quem(chave, agora);
  }
  quem(chave, agora) {
    const p = chave && this.um('SELECT p.*, a.chave AS avatar FROM entradas e JOIN pessoas p ON p.id = e.pessoa LEFT JOIN avatares a ON a.pessoa = p.id WHERE e.chave = ? AND e.ate > ?', chave, agora);
    return p ? { id: p.id, nome: p.nome, avatar: p.avatar, dono: !!p.dono, favoritas: JSON.parse(p.favoritas), relatos: this.um('SELECT COUNT(*) AS n FROM relatos WHERE pessoa = ?', p.id).n } : null;
  }
  sai(chave) { this.sql.exec('DELETE FROM entradas WHERE chave = ?', chave); }
  nomeia(id, nome, avatar) {
    this.sql.exec('UPDATE pessoas SET nome = ? WHERE id = ?', nome, id);
    if (avatar === null) this.sql.exec('DELETE FROM avatares WHERE pessoa = ?', id);
    else if (avatar) this.sql.exec('INSERT OR REPLACE INTO avatares (pessoa, chave, foto) VALUES (?, ?, ?)', id, avatar.chave, avatar.foto || null);
  }
  foto(chave) { return this.um('SELECT foto FROM avatares WHERE chave = ?', chave)?.foto || null; }
  guarda(id, favoritas) { this.sql.exec('UPDATE pessoas SET favoritas = ? WHERE id = ?', JSON.stringify(favoritas), id); }
  apagaPessoa(id) {
    this.sql.exec('DELETE FROM testes_push WHERE destino IN (SELECT destino FROM avisos WHERE pessoa=?)',id);
    for (const r of this.todos('SELECT id FROM relatos WHERE pessoa = ?', id)) this.limpa(r.id);
    for (const t of ['valeus', 'denuncias', 'entradas', 'avatares', 'avisos']) this.sql.exec(`DELETE FROM ${t} WHERE pessoa = ?`, id);
    this.sql.exec('DELETE FROM pessoas WHERE id = ?', id);
  }

  conta(id, r, agora) {
    if (this.um('SELECT COUNT(*) AS n FROM relatos WHERE pessoa = ? AND criado > ?', id, agora - DIA).n >= POR_DIA) throw new Recusa('Por hoje já deu: são 12 relatos por dia.', 429);
    if (this.um('SELECT id FROM relatos WHERE pessoa = ? AND praia = ? AND data = ? AND hora = ?', id, r.praia, r.data, r.hora)) throw new Recusa('Você já contou essa praia nesse horário.', 409);
    this.sql.exec('INSERT INTO relatos (pessoa, praia, data, hora, tamanho, agua, nota, texto, previsto, criado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, r.praia, r.data, r.hora, r.tamanho, r.agua, r.nota, r.texto, r.previsto ? JSON.stringify(r.previsto) : null, agora);
    if (r.privado) this.sql.exec('INSERT INTO privados SELECT id FROM relatos WHERE pessoa=? AND praia=? AND data=? AND hora=?',id,r.praia,r.data,r.hora);
  }
  diario(id, mes) {
    // A retrospectiva lê o mês inteiro, mesmo pra quem já passou de 100 sessões.
    const consulta = `SELECT r.id,praia,data,hora,tamanho,agua,texto,privados.relato IS NOT NULL AS privado
      FROM relatos r LEFT JOIN privados ON privados.relato=r.id WHERE pessoa=?`;
    const ordem = ' ORDER BY data DESC,hora DESC,r.id DESC';
    if (!mes) return this.todos(consulta + ordem + ' LIMIT 100', id);
    const meses = this.todos('SELECT DISTINCT substr(data,1,7) AS mes FROM relatos WHERE pessoa=? ORDER BY mes DESC', id).map(r => r.mes);
    const primeiro = mes+'-01';
    const sessoes = this.todos(consulta + " AND data>=? AND data<date(?,'+1 month')" + ordem, id, primeiro, primeiro);
    return { meses, sessoes };
  }
  acerto(agora = Date.now()) {
    // Hoje e os 89 dias anteriores em Brasília. Uma observação por pessoa, praia e dia.
    // Compara a categoria declarada com a série guardada no servidor, sem usar o previsto do cliente.
    const hoje = new Date(agora - 3*36e5).toISOString().slice(0,10);
    const inicio = new Date(agora - 3*36e5 - 89*DIA).toISOString().slice(0,10);
    // Primeiro seleciona o relato. Uma hora incompleta não pode fazer os modelos
    // escolherem outro relato do mesmo dia. A ausência de candidatos não muda o placar geral.
    const linhas = this.todos(`WITH observacoes AS (
        SELECT r.praia,r.data,r.hora,
          CASE r.tamanho WHEN 'Lisa' THEN 0 WHEN 'Canela' THEN 1 WHEN 'Joelho' THEN 2 WHEN 'Cintura' THEN 3
            WHEN 'Peito' THEN 4 WHEN 'Ombro' THEN 5 WHEN 'Cabeça' THEN 6 WHEN 'Acima da cabeça' THEN 7 END AS observada,
          ${faixa('v.hb')} AS prevista,
          ROW_NUMBER() OVER(PARTITION BY r.pessoa,r.praia,r.data ORDER BY r.id DESC) AS pos
        FROM relatos r JOIN vespera v USING(praia,data,hora)
        WHERE r.data BETWEEN ? AND ? AND v.hb IS NOT NULL AND r.id NOT IN (SELECT relato FROM privados)
        AND (SELECT COUNT(*) FROM denuncias WHERE relato=r.id)<?),
      erros AS (
        SELECT praia,data,observada,prevista, ${MODELOS.map(m =>
          `CASE WHEN v.hora IS NOT NULL THEN ABS(observada - ${faixa('v.' + m)}) END AS ${m}`).join(',')},
          CASE WHEN e.hora IS NOT NULL THEN ABS(observada - ${faixa('e.mfwam')}) END AS base_es,
          CASE WHEN e.hora IS NOT NULL THEN ABS(observada - ${faixa('e.mix_es')}) END AS mix_es
        FROM observacoes LEFT JOIN modelos_vespera v USING(praia,data,hora)
        LEFT JOIN mix_es_vespera e USING(praia,data,hora)
        WHERE pos=1 AND observada IS NOT NULL),
      por_dia AS (
        SELECT praia,data,COUNT(*) AS n,COUNT(mfwam) AS pares,COUNT(base_es) AS pares_es,
          SUM(observada=prevista) AS iguais, SUM(observada>prevista) AS acima, SUM(observada<prevista) AS abaixo,
          ${COLUNAS.map(m => `SUM(${m}=0) AS certos_${m}, AVG(${m}) AS erro_${m}`).join(',')}
        FROM erros GROUP BY praia,data)
      SELECT praia,SUM(n) AS n,COUNT(*) AS dias,SUM(iguais) AS iguais,SUM(acima) AS acima,SUM(abaixo) AS abaixo,
        SUM(pares) AS pares,SUM(pares>0) AS datas,SUM(pares_es) AS pares_es,SUM(pares_es>0) AS datas_es,
        ${COLUNAS.map(m => `SUM(certos_${m}) AS certos_${m}, AVG(erro_${m}) AS erro_${m}`).join(',')}
      FROM por_dia GROUP BY praia`, inicio, hoje, SOME);
    return Object.fromEntries(linhas.map(({ praia,n,dias,iguais,acima,abaixo,pares,datas,...r }) => {
      const medidas = { n,dias,iguais,acima,abaixo };
      // Cada dia pesa igual no erro, mesmo quando muita gente surfa no mesmo sábado.
      const resultado = m => ({ iguais:r['certos_'+m], erro:r['erro_'+m] });
      if (pares) medidas.modelos = { n:pares, dias:datas };
      if (datas >= 10) medidas.modelos.resultados = Object.fromEntries(MODELOS.map(m => [m, resultado(m)]));
      if (r.pares_es) medidas.mix_es = { n:r.pares_es, dias:r.datas_es };
      if (r.datas_es >= 10) medidas.mix_es.resultados = { mfwam:resultado('base_es'), mix_es:resultado('mix_es') };
      return [praia, medidas];
    }));
  }
  // o que todo mundo vê: sem id de ninguém. `eu` só diz o que é da própria pessoa.
  relatos(eu, limite = 60) {
    return this.todos(`SELECT r.*, p.nome, a.chave AS avatar, (SELECT COUNT(*) FROM valeus v WHERE v.relato = r.id) AS valeu, (SELECT COUNT(*) FROM denuncias d WHERE d.relato = r.id) AS denuncias, EXISTS(SELECT 1 FROM valeus v WHERE v.relato = r.id AND v.pessoa = ?) AS dei
      FROM relatos r JOIN pessoas p ON p.id = r.pessoa LEFT JOIN avatares a ON a.pessoa = p.id WHERE r.id NOT IN (SELECT relato FROM privados) ORDER BY r.id DESC LIMIT ?`, eu?.id || '', limite)
      .filter(r => r.denuncias < SOME || eu?.dono || r.pessoa === eu?.id)
      .map(r => ({ id: r.id, nome: r.nome, ...(r.avatar ? { avatar: r.avatar } : {}), praia: r.praia, data: r.data, hora: r.hora, tamanho: r.tamanho, agua: r.agua, nota: r.nota, texto: r.texto, previsto: r.previsto ? JSON.parse(r.previsto) : null, valeu: r.valeu, dei: !!r.dei, meu: r.pessoa === eu?.id, ...(eu?.dono && r.denuncias ? { denuncias: r.denuncias } : {}) }));
  }
  limpa(relato) { for (const t of ['valeus', 'denuncias', 'privados']) this.sql.exec(`DELETE FROM ${t} WHERE relato = ?`, relato); this.sql.exec('DELETE FROM relatos WHERE id = ?', relato); }
  apaga(eu, relato) {
    const r = this.um('SELECT pessoa FROM relatos WHERE id = ?', relato);
    if (!r) throw new Recusa('Esse relato já não existe.', 404);
    if (r.pessoa !== eu.id && (!eu.dono || this.um('SELECT relato FROM privados WHERE relato=?',relato))) throw new Recusa('Esse relato é de outra pessoa.', 403);
    this.limpa(relato);
  }
  marca(tabela, eu, relato) {
    if (!this.um('SELECT id FROM relatos WHERE id = ? AND id NOT IN (SELECT relato FROM privados)', relato)) throw new Recusa('Esse relato já não existe.', 404);
    if (tabela === 'valeus' && this.um('SELECT 1 AS s FROM valeus WHERE relato = ? AND pessoa = ?', relato, eu.id)) this.sql.exec('DELETE FROM valeus WHERE relato = ? AND pessoa = ?', relato, eu.id);
    else this.sql.exec(`INSERT OR IGNORE INTO ${tabela === 'valeus' ? 'valeus' : 'denuncias'} (relato, pessoa) VALUES (?, ?)`, relato, eu.id);
  }
}
