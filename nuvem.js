// nuvem.js — liga o app ao Firebase (login + banco Firestore com funcionamento sem internet)
//
// Como funciona, em resumo:
// - O app continua trabalhando com as listas `dados` (compras, vendas, despesas, acertos)
//   e `lem` (lembretes), exatamente como antes.
// - Quando o app chama salvar(), a função sync() abaixo compara essas listas com a última
//   versão que veio da nuvem ("espelho") e envia SÓ o que mudou: grava o novo/alterado e
//   apaga o que foi removido. Assim, nenhuma tela precisou ser reescrita.
// - onSnapshot() "escuta" o banco: quando qualquer aparelho muda algo, a lista é trocada
//   e a tela redesenhada.
// - persistentLocalCache() guarda uma cópia no aparelho. Sem internet, a gravação fica
//   numa fila e sobe sozinha quando a conexão volta.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail }
  from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, collection, doc, setDoc, deleteDoc, onSnapshot }
  from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { firebaseConfig, NEGOCIO } from './firebase-config.js';

const $ = id => document.getElementById(id);
const app = window.app;
const msg = (t, ok) => { $('lMsg').textContent = t; $('lMsg').style.color = ok ? 'var(--green)' : 'var(--red)'; };

if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('COLE')) {
  msg('Falta configurar o arquivo firebase-config.js.');
  throw new Error('firebase-config.js não configurado');
}

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = initializeFirestore(fb, {
  localCache: persistentLocalCache(),   // cópia no aparelho = funciona sem internet
  ignoreUndefinedProperties: true       // campos vazios não quebram a gravação
});

const COLS = ['registros', 'lembretes'];
const ref = nome => collection(db, 'negocios', NEGOCIO, nome);
const lista = nome => nome === 'registros' ? app.dados : app.lem;
let espelho = { registros: new Map(), lembretes: new Map() };
let estado = {}, carregado = {}, pararEscuta = [], motivoSaida = '', migrou = false;

// Texto "canônico" de um objeto (chaves em ordem alfabética).
// Necessário porque o Firestore devolve os campos em outra ordem; sem isso,
// todo registro pareceria "alterado" e seria regravado à toa.
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
  : v && typeof v === 'object'
    ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
    : JSON.stringify(v ?? null);

function erro(e) {
  console.error(e);
  app.toast(e.code === 'permission-denied' ? 'Sem permissão para salvar. Fale com quem configurou o app.' : 'Erro ao salvar na nuvem.');
}

// Envia para a nuvem só as diferenças entre as listas do app e o espelho
function sync() {
  if (!auth.currentUser) return;
  for (const nome of COLS) {
    const atual = new Set();
    for (const x of lista(nome)) {
      const id = String(x.id), j = canon(x);
      atual.add(id);
      if (espelho[nome].get(id) !== j) {
        espelho[nome].set(id, j);
        setDoc(doc(ref(nome), id), x).catch(erro);    // não usa await: offline, a promessa só resolve quando a internet voltar
      }
    }
    for (const id of [...espelho[nome].keys()]) {
      if (!atual.has(id)) { espelho[nome].delete(id); deleteDoc(doc(ref(nome), id)).catch(erro); }
    }
  }
  atualizaStatus();
}

function atualizaStatus() {
  if (!auth.currentUser) return;
  const pend = COLS.some(c => estado[c]?.pend), cache = COLS.some(c => estado[c]?.cache ?? true);
  const t = pend && !navigator.onLine ? '⏳ Salvo neste aparelho. Vai para a nuvem quando a internet voltar.'
    : pend ? '⏳ Enviando para a nuvem…'
    : cache ? 'Sem conexão com a nuvem. Mostrando a última cópia salva neste aparelho.'
    : '✓ Tudo salvo na nuvem.';
  window.statusNuvem = t + ' Conta: ' + auth.currentUser.email;
  $('saveNote').textContent = window.statusNuvem;
}
addEventListener('online', atualizaStatus);
addEventListener('offline', atualizaStatus);

function escutar() {
  pararEscuta = COLS.map(nome => onSnapshot(ref(nome), { includeMetadataChanges: true }, snap => {
    estado[nome] = { pend: snap.metadata.hasPendingWrites, cache: snap.metadata.fromCache };
    // só troca a lista quando os dados mudaram (não em mudanças de status)
    if (snap.docChanges().length || !carregado[nome]) {
      const arr = snap.docs.map(d => d.data());
      espelho[nome] = new Map(arr.map(x => [String(x.id), canon(x)]));
      if (nome === 'registros') app.dados = arr; else app.lem = arr;
      carregado[nome] = true;
      app.render();
    }
    if (nome === 'registros' && !snap.metadata.fromCache) migrar();
    atualizaStatus();
  }, e => {
    console.error(e);
    if (e.code === 'permission-denied') {
      motivoSaida = 'A conta ' + (auth.currentUser?.email || '') + ' não tem acesso a estes dados. Peça para liberar o e-mail.';
      signOut(auth);
    } else app.toast('Erro ao ler da nuvem.');
  }));
}

// Dados da versão antiga (salvos só no navegador): oferece enviar para a nuvem uma vez
function migrar() {
  if (migrou) return; migrou = true;
  let velhos = [], velhosL = [];
  try {
    velhos = JSON.parse(localStorage.getItem('sucata_v1') || '[]');
    velhosL = JSON.parse(localStorage.getItem('sucata_lem_v1') || '[]');
  } catch (e) { return; }
  if (!velhos.length && !velhosL.length) return;
  app.ask(`Este aparelho tem ${velhos.length} registro(s) e ${velhosL.length} lembrete(s) da versão antiga. Enviar para a nuvem?`, () => {
    const junta = (atual, novos) => { const ids = new Set(atual.map(x => String(x.id))); return [...atual, ...novos.filter(x => !ids.has(String(x.id)))]; };
    app.dados = junta(app.dados, velhos);
    app.lem = junta(app.lem, velhosL);
    sync();
    try { // guarda com outro nome, por segurança, em vez de apagar
      localStorage.setItem('sucata_v1_migrado', localStorage.getItem('sucata_v1') || '[]');
      localStorage.setItem('sucata_lem_v1_migrado', localStorage.getItem('sucata_lem_v1') || '[]');
      localStorage.removeItem('sucata_v1'); localStorage.removeItem('sucata_lem_v1');
    } catch (e) {}
    app.render(); app.toast('Dados enviados para a nuvem.');
  });
}

onAuthStateChanged(auth, u => {
  pararEscuta.forEach(f => f()); pararEscuta = [];
  estado = {}; carregado = {};
  if (u) {
    document.body.classList.add('logado');
    escutar();
    atualizaStatus();
  } else {
    document.body.classList.remove('logado');
    app.limpaEdicoes();
    app.dados = []; app.lem = [];
    espelho = { registros: new Map(), lembretes: new Map() };
    window.statusNuvem = '';
    app.render();
    msg(motivoSaida); motivoSaida = '';
  }
});

// ---- tela de login ----
const traduz = e => ({
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/user-disabled': 'Esta conta foi desativada.',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
  'auth/network-request-failed': 'Sem internet. O primeiro login precisa de conexão.'
}[e.code] || 'Não foi possível entrar (' + (e.code || e.message) + ').');

$('lForm').onsubmit = async e => {
  e.preventDefault();
  msg('Entrando…', true); $('lBtn').disabled = true;
  try {
    await signInWithEmailAndPassword(auth, $('lEmail').value.trim(), $('lSenha').value);
    $('lSenha').value = ''; msg('');
  } catch (err) { msg(traduz(err)); }
  finally { $('lBtn').disabled = false; }
};
$('lEsqueci').onclick = async () => {
  const em = $('lEmail').value.trim();
  if (!em) { msg('Digite seu e-mail acima e toque de novo.'); return; }
  try { await sendPasswordResetEmail(auth, em); msg('Enviamos um link para criar nova senha em ' + em + '.', true); }
  catch (err) { msg(traduz(err)); }
};
$('sair').onclick = () => app.ask('Sair da conta neste aparelho?', () => signOut(auth));

window.nuvem = { sync };
