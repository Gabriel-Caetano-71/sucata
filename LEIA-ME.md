# Gestão de Sucata

App web (PWA) para o negócio de compra e venda de sucata: compras, vendas, despesas, acerto de sociedade e lembretes, com os dados no Firebase e funcionamento sem internet.

- **Site:** https://gabriel-caetano-71.github.io/sucata/
- **Projeto Firebase:** `gestao-de-sucata-e765e` (Firestore em São Paulo, login por e-mail e senha)

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `index.html` | O app (telas e cálculos) |
| `nuvem.js` | Login e sincronização com o Firebase |
| `firebase-config.js` | Chaves do projeto Firebase (não são secretas) |
| `firestore.rules` | Cópia das regras de segurança publicadas no console |
| `sw.js`, `manifest.json`, `icons/` | Funcionamento sem internet e ícone na Tela de Início |

## Instalar no iPhone

1. Abra o site no **Safari**, faça o login e espere aparecer "✓ Tudo salvo na nuvem" (na aba Histórico).
2. Toque em Compartilhar → **Adicionar à Tela de Início**.
3. Abra pelo ícone e faça o login de novo, porque o ícone tem armazenamento separado do Safari. Daqui em diante, use sempre pelo ícone.

## Quando mudar algo no app

Aumente a `VERSAO` no `sw.js` (por exemplo, de `sucata-v2` para `sucata-v3`). Sem isso, os celulares continuam usando a cópia antiga.

## Liberar mais alguém (ex.: o sócio)

1. Console do Firebase → Authentication → Usuários → **Adicionar usuário**.
2. Firestore → Regras: acrescente o e-mail na lista e clique em **Publicar**. Atualize também o `firestore.rules` daqui, para manter a cópia em dia.

## Por que as chaves podem ficar públicas?

O `apiKey` do Firebase só identifica o projeto; ele não dá acesso aos dados. Quem protege são as **regras do Firestore**: sem login com um e-mail da lista, o banco recusa leitura e gravação.
