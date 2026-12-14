// Service worker do Gestão de Sucata
// Ao mudar qualquer arquivo do app, aumente a VERSAO: isso faz o celular baixar a nova versão.
const VERSAO = 'sucata-v2';
const FONTES = 'sucata-fontes';
const LIBS = 'sucata-libs-13.5.0'; // Firebase: o endereço já tem a versão, então a cópia nunca fica velha
const ARQUIVOS = [
  './',
  './index.html',
  './manifest.json',
  './nuvem.js',
  './firebase-config.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
];

// 1) Instalação: guarda o app inteiro no aparelho
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)));
});

// 2) Ativação: apaga caches de versões antigas
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== VERSAO && k !== FONTES && k !== LIBS).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// A página pede para ativar a versão nova na hora
self.addEventListener('message', e => {
  if (e.data === 'atualizar') self.skipWaiting();
});

// 3) Requisições
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fontes do Google: usa a cópia salva; só baixa se ainda não tiver
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open(FONTES).then(c =>
        c.match(req).then(salvo => salvo || fetch(req).then(r => { c.put(req, r.clone()); return r; }))
      ).catch(() => new Response('', { status: 503 }))
    );
    return;
  }

  // Biblioteca do Firebase: guarda na 1ª vez, depois abre sem internet
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(
      caches.open(LIBS).then(c =>
        c.match(req).then(salvo => salvo || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }))
      )
    );
    return;
  }

  // Outros endereços (banco e login do Firebase, WhatsApp): não mexe, vão direto para a internet
  if (url.origin !== location.origin) return;

  // Arquivos do app: abre na hora pelo cache, sem esperar a internet
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(salvo =>
      salvo || fetch(req).catch(() => req.mode === 'navigate' ? caches.match('./index.html') : Response.error())
    )
  );
});
